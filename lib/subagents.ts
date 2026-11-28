import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { printable } from "./odd-detail.ts";
import type { AgentInfo, AgentProgress } from "./panel-model.ts";

// Gentle Shell 4.6.0's subagent tasks (its `subagent_*` tools, extensions/
// gentle-agents.ts) as agent rows (S87). The task store is private to that
// extension, so Fisi Dock reads what reaches it: the status events it
// publishes on pi.events, the arguments and results of the tool calls, and
// the presence activity file it writes for the session: once at session start,
// and a few times for a live task with no model yet. Its shapes are restated
// here, never imported.

/** `gentle-pi:notification:source` (lib/notification-events.ts): `{ source: "subagent", sessionId, parentSessionId, taskId, status, sequence, … }`. */
export const NOTIFICATION_SOURCE_EVENT = "gentle-pi:notification:source";
/** Finished tasks stay this long, the tail of Gentle Shell's finished jobs (lib/jobs-widget.ts JOBS_FINISHED_TTL_MS). */
export const SUBAGENT_FINISHED_TTL_MS = 60_000;
/**
 * A queued, running or waiting task with no model yet is looked up in the presence
 * activity file this long after its status event, and again this long after each read
 * that left it without one; no timer runs while no task waits for its model.
 */
export const SUBAGENT_DETAILS_DELAY_MS = 1_000;
/** Reads of the presence activity file a task gets for its model at most: one whose entry never names a model is then left alone. */
export const SUBAGENT_DETAILS_ATTEMPTS = 3;

const RUN_TOOL = "subagent_run";
const CONTINUE_TOOL = "subagent_continue";
/** Unmatched calls kept at most; the oldest gives way. */
const PENDING_CAP = 32;
const NAME_CAP = 32;
const TASK_CAP = 120;
const MODEL_CAP = 64;
/** A presence activity file past this size is not read: Gentle Shell 4.9's ACTIVITY_LIMIT; past it, Gentle Shell writes no activity file and marks the header `activity-too-large`. */
export const ACTIVITY_SIZE_CAP = 16 * 1024 * 1024;
/** The header beside an activity file is small (Gentle Shell reads it bounded too); past this it is ignored. */
export const HEADER_SIZE_CAP = 64 * 1024;

const TASK_STATUSES = ["queued", "running", "waiting", "completed", "failed", "cancelled", "timed_out"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
const FINISHED = new Set<TaskStatus>(["completed", "failed", "cancelled", "timed_out"]);
const AGENT_STATE: Record<TaskStatus, AgentInfo["state"]> = {
	queued: "queued",
	running: "running",
	waiting: "waiting",
	completed: "done",
	failed: "failed",
	cancelled: "failed",
	timed_out: "failed",
};

export const record = (value: unknown): Record<string, unknown> | undefined =>
	value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

const isStatus = (value: unknown): value is TaskStatus => typeof value === "string" && (TASK_STATUSES as readonly string[]).includes(value);

/** Model-provided text as one printable, bounded line (S61 rule): escapes, controls and bidi overrides go, whitespace collapses. */
export function clean(value: unknown, cap: number): string | undefined {
	if (typeof value !== "string") return undefined;
	const text = printable(value).replace(/\s+/g, " ").trim().slice(0, cap);
	return text || undefined;
}

const identity = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 512;

// --- sources ---------------------------------------------------------------

// Gentle Shell 5.0's agents service (gentle-shell-5-1 S5): the owner adapter Gentle Shell
// Desktop discovers (lib/desktop-rpc-agents.ts), asked on `pi.events` with `{ context, respond }`.
// Fisi Dock only reads it: never cancel, thread or any write.
export const AGENTS_SERVICE_CHANNEL = "gentle:desktop:agents-service";
export const AGENTS_SERVICE_SCHEMA = "gentle-pi.desktop-agents-service/v1";

export interface AgentsService {
	schema: string;
	read(): unknown;
	observe(onChange: (sessionId: string) => void): () => void;
	dispose?(): void;
}

/** An adapter of the schema Fisi Dock knows, with the read and observe it uses. */
export function isAgentsService(value: unknown): value is AgentsService {
	const service = record(value);
	return service?.schema === AGENTS_SERVICE_SCHEMA && typeof service.read === "function" && typeof service.observe === "function";
}

const progressCount = (value: unknown): number | undefined => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined);
const progressCost = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);

/**
 * Per task id, the live progress the service reports for `sessionId`'s agents:
 * the running tool (model text, cleaned and bounded), turns, tool calls, tokens
 * and cost; absent, zero or malformed parts are left out. Another session's read,
 * or one of an unknown shape, gives nothing.
 */
export function agentsProgress(read: unknown, sessionId: string): Map<string, AgentProgress> {
	const progress = new Map<string, AgentProgress>();
	const value = record(read);
	if (!value || value.sessionId !== sessionId || !Array.isArray(value.agents)) return progress;
	for (const entry of value.agents) {
		const agent = record(entry);
		if (!agent || !identity(agent.id)) continue;
		const usage = record(agent.usage);
		const parts: AgentProgress = {
			tool: clean(agent.activeTool, NAME_CAP),
			turns: progressCount(agent.turns),
			toolCalls: progressCount(agent.toolCalls),
			tokens: progressCount(usage?.total),
			cost: progressCost(usage?.cost),
		};
		progress.set(agent.id, Object.fromEntries(Object.entries(parts).filter(([, part]) => part !== undefined)) as AgentProgress);
	}
	return progress;
}

export interface SubagentStatus {
	taskId: string;
	status: TaskStatus;
	sequence: number;
}

/** A subagent status event of this session; undefined for anything else. */
export function subagentStatus(event: unknown, sessionId: string): SubagentStatus | undefined {
	const value = record(event);
	if (!value || value.source !== "subagent" || value.sessionId !== sessionId || value.parentSessionId !== sessionId) return undefined;
	if (!identity(value.taskId) || !isStatus(value.status) || !Number.isSafeInteger(value.sequence) || (value.sequence as number) < 1) return undefined;
	return { taskId: value.taskId, status: value.status, sequence: value.sequence as number };
}

export interface SubagentCall {
	/** subagent_continue only: the task it continues. */
	taskId?: string;
	/** subagent_run only: the agent name. */
	agent?: string;
	/** The task text (run) or the prompt (continue). */
	text?: string;
	label?: string;
	mode?: string;
}

/** The arguments of a `subagent_run` or `subagent_continue` call; undefined for other tools or malformed args. */
export function subagentCall(toolName: unknown, args: unknown): SubagentCall | undefined {
	const value = record(args);
	if (!value) return undefined;
	const optional = (key: string): Record<string, string> => (typeof value[key] === "string" ? { [key]: value[key] as string } : {});
	if (toolName === RUN_TOOL) {
		if (typeof value.agent !== "string" || typeof value.task !== "string") return undefined;
		return { agent: value.agent, text: value.task, ...optional("label"), ...optional("mode") };
	}
	if (toolName === CONTINUE_TOOL) {
		if (typeof value.task_id !== "string") return undefined;
		return { taskId: value.task_id, ...(typeof value.prompt === "string" ? { text: value.prompt } : {}), ...optional("label"), ...optional("mode") };
	}
	return undefined;
}

export interface SubagentDetails {
	taskId: string;
	agent?: string;
	label?: string;
	status?: TaskStatus;
	mode?: string;
	model?: string;
	effort?: string;
	lastStep?: string;
}

/** `details.gentleAgents` of a `subagent_run` / `subagent_continue` result (gentle-agents.ts taskDetails); undefined without a task id. */
export function subagentResult(toolName: unknown, result: unknown): SubagentDetails | undefined {
	if (toolName !== RUN_TOOL && toolName !== CONTINUE_TOOL) return undefined;
	const details = record(record(record(result)?.details)?.gentleAgents);
	if (!details || !identity(details.taskId)) return undefined;
	const text = (key: string, as = key): Record<string, string> => (typeof details[key] === "string" ? { [as]: details[key] as string } : {});
	return {
		taskId: details.taskId,
		...text("agent"),
		...(isStatus(details.status) ? { status: details.status } : {}),
		...text("mode"),
		...text("label"),
		...text("model"),
		...text("thinking", "effort"),
		...text("lastStep"),
	};
}

// --- presence seed (after a reload) --------------------------------------------

/** An unfinished task from the presence activity file (lib/orchestrator-presence.ts RemoteSummary). */
export interface SeedTask {
	id: string;
	agent: string;
	label: string;
	status: TaskStatus;
	model?: string;
	/** Epoch ms, when the file has it. */
	startedAt?: number;
}

/** Gentle Shell's agent home (lib/agent-home.ts): `GENTLE_PI_AGENT_HOME`, else Pi's `PI_CODING_AGENT_DIR`, else `~/.pi/agent`. */
export function agentHomeDir(env: Record<string, string | undefined>, home: string): string {
	return env.GENTLE_PI_AGENT_HOME || env.PI_CODING_AGENT_DIR || join(home, ".pi", "agent");
}

const ACTIVITY_FILE = /^([a-f0-9]{64})\.([0-9a-f-]{36})\.activity\.json$/;

export function seedTask(row: unknown): SeedTask | undefined {
	const summary = record(record(row)?.summary);
	if (!summary || !identity(summary.id) || typeof summary.agent !== "string" || typeof summary.label !== "string" || !isStatus(summary.status) || FINISHED.has(summary.status)) return undefined;
	const startedAt = summary.startedAt;
	return {
		id: summary.id,
		agent: summary.agent,
		label: summary.label,
		status: summary.status,
		...(typeof summary.model === "string" && summary.model ? { model: summary.model } : {}),
		...(typeof startedAt === "number" && Number.isFinite(startedAt) && startedAt > 0 ? { startedAt } : {}),
	};
}

/**
 * The unfinished tasks of `sessionId` in its newest presence activity file,
 * `<agentHome>/gentle-agents/presence/<sha256(sessionId)>.<incarnation>.activity.json`,
 * written by Gentle Shell while tasks run: `{ schema: 1, …, activity: { tasks } }`,
 * or a bare `{ tasks }`. One bounded read; a missing directory or file, an
 * oversized file or unreadable JSON give []. When the incarnation's header
 * (`….header.json`) says `activity-too-large`, Gentle Shell stopped rewriting the
 * activity file, so the one left on disk is stale and gives [] too; a missing or
 * unreadable header changes nothing.
 */
export async function readPresenceTasks(agentHome: string, sessionId: string): Promise<SeedTask[]> {
	try {
		const dir = join(agentHome, "gentle-agents", "presence");
		const hash = createHash("sha256").update(sessionId).digest("hex");
		const names = (await fs.readdir(dir)).filter((name) => ACTIVITY_FILE.exec(name)?.[1] === hash);
		let newest: { path: string; mtime: number } | undefined;
		for (const name of names) {
			const path = join(dir, name);
			const stat = await fs.stat(path);
			if (!stat.isFile() || stat.size > ACTIVITY_SIZE_CAP) continue;
			if (!newest || stat.mtimeMs > newest.mtime) newest = { path, mtime: stat.mtimeMs };
		}
		if (!newest) return [];
		if (await activityTooLarge(newest.path.replace(/\.activity\.json$/, ".header.json"))) return [];
		const file = record(JSON.parse(await fs.readFile(newest.path, "utf8")));
		const tasks = record(file?.activity)?.tasks ?? file?.tasks;
		return Array.isArray(tasks) ? tasks.map(seedTask).filter((task): task is SeedTask => task !== undefined) : [];
	} catch {
		return [];
	}
}

/** Whether the presence header at `path` says its activity is too large to publish; false when it is missing, oversized or unreadable. */
async function activityTooLarge(path: string): Promise<boolean> {
	try {
		const stat = await fs.stat(path);
		if (!stat.isFile() || stat.size > HEADER_SIZE_CAP) return false;
		return record(JSON.parse(await fs.readFile(path, "utf8")))?.unavailable === "activity-too-large";
	} catch {
		return false;
	}
}

// --- tracker ---------------------------------------------------------------

interface Task {
	id: string;
	/** The row's identity for entrances: the launch call's (`call:<tool call id>`) when one named it, else `task:<id>`. */
	rowId: string;
	/** Creation order across tasks and in-flight calls. */
	order: number;
	status: TaskStatus;
	/** The last event sequence applied; 0 until an event arrives. */
	sequence: number;
	/** The state came from a tool call, not from an event or a result: the next result may set it. */
	provisional: boolean;
	agent?: string;
	text?: string;
	label?: string;
	model?: string;
	effort?: string;
	lastStep?: string;
	/** When the call that launched or continued it started: the time shown until the first running event. */
	calledAt?: number;
	/** Continue calls in flight, oldest first: how the row was before each (status, times, label and text), for when that call makes no run. */
	resumed?: Array<{ callId?: string; provisional: boolean; status: TaskStatus; endedAt?: number; startedAt?: number; calledAt?: number; label?: string; text?: string }>;
	startedAt?: number;
	endedAt?: number;
	/** Presence file reads that looked for its model: at most SUBAGENT_DETAILS_ATTEMPTS. */
	lookups: number;
	/** Live progress from Gentle Shell 5.0's agents service (gentle-shell-5-1 S5). */
	progress?: AgentProgress;
}

/** A subagent_run or subagent_continue call in flight, not yet matched to a task: a running row of its own. */
interface Pending {
	call: SubagentCall;
	callId?: string;
	order: number;
	at: number;
}

export interface SubagentTracker {
	/** A status event; true when a task of this session changed. */
	status(event: unknown): boolean;
	/** A tool call started: a running row until its task is known; true when a row appeared or changed. */
	call(toolName: unknown, args: unknown, callId?: string): boolean;
	/** A tool call ended; true when a task or an in-flight call's row changed. */
	result(toolName: unknown, result: unknown, isError?: boolean, callId?: string): boolean;
	/** Tasks from the presence file, added only when unknown; true when any was. */
	seed(tasks: SeedTask[]): boolean;
	/** A queued, running or waiting task has no model and reads of the presence file left for it. */
	needsDetails(): boolean;
	/**
	 * One read of the presence file for those tasks: each counts it; one the file
	 * lists takes its model, and its label when it has none. Finished
	 * tasks and tasks with a model are left alone; true when a row changed.
	 */
	details(tasks: SeedTask[]): boolean;
	/** The run settled: no call is in flight, so calls still unmatched go; true when any went. */
	settle(): boolean;
	/** The agents service's progress by task id (gentle-shell-5-1 S5): known tasks take theirs, the others lose any, and a task created later starts with the latest; true when a row changed. */
	progress(byTask: Map<string, AgentProgress>): boolean;
	/** Drops finished tasks older than the tail at `at`; true when any went. */
	prune(at: number): boolean;
	/** The tasks and in-flight calls as agent rows in creation order, finished ones only within the tail at `at`. */
	agents(at: number): AgentInfo[];
}

const LIVE = new Set<TaskStatus>(["running", "waiting"]);

/**
 * Tracks this session's subagent tasks (S87). A tool call is a running row
 * from its start (Pi emits tool_execution_start before the tool runs, and a
 * task-mode call lasts as long as its task), named by its args; the task
 * Gentle Shell then reports takes it over (the call that continues it, else
 * the oldest unmatched run call, else the end carrying the call's id) and
 * keeps its row. Events carry the state and are ordered by sequence per task;
 * the result reconciles by task id with agent, label, model and effort and
 * sets the state while no event has, so a running subagent shows even when its
 * events never arrive. Until the result comes, a live task with no model takes
 * the one the presence file lists for it, a bounded number of reads; the result's
 * then replaces it (and a label from the file, when the call named none). A call whose end names no task (a refused or unknown
 * launch) goes with that end, a refused continue puts its task's row back, and
 * whatever is left goes when the run settles. The running time counts from the
 * first running event, until then from the call.
 */
export function createSubagentTracker(sessionId: string, now: () => number): SubagentTracker {
	const tasks = new Map<string, Task>();
	const pending: Pending[] = [];
	/** The agents service's latest progress by task id, for tasks created after it reported them (S5). */
	let latest = new Map<string, AgentProgress>();
	let order = 0;
	const describe = (known: Task, call: SubagentCall | undefined) => {
		if (!call) return;
		if (call.agent !== undefined) known.agent = call.agent;
		if (call.text !== undefined) known.text = call.text;
		known.label = call.label;
	};
	const move = (known: Task, status: TaskStatus) => {
		known.status = status;
		if (status === "running" && known.startedAt === undefined) known.startedAt = now();
		if (FINISHED.has(status)) known.endedAt ??= now();
		else known.endedAt = undefined;
	};
	/** The pending call for task `id`: the end's own call, else the call that continues `id`, else the oldest run call. */
	const pendingFor = (id: string, callId: string | undefined): number => {
		let at = callId === undefined ? -1 : pending.findIndex((entry) => entry.callId === callId);
		if (at < 0) at = pending.findIndex((entry) => entry.call.taskId === id);
		if (at < 0) at = pending.findIndex((entry) => entry.call.taskId === undefined);
		return at;
	};
	/** The task `id`, created when unknown from the pending call that launched it (row, order, time and args carry over), or from nothing. */
	const adopt = (id: string, callId?: string, fromCall = true): Task => {
		const known = tasks.get(id);
		if (known) return known;
		const reported = latest.get(id);
		const at = fromCall ? pendingFor(id, callId) : -1;
		const taken = at >= 0 ? pending.splice(at, 1)[0] : undefined;
		const created: Task = {
			id,
			rowId: taken ? `call:${taken.callId ?? `#${taken.order}`}` : `task:${id}`,
			order: taken?.order ?? ++order,
			status: taken ? "running" : "queued",
			sequence: 0,
			lookups: 0,
			provisional: taken !== undefined,
			...(taken ? { calledAt: taken.at } : {}),
		};
		// The service may report a task before an event, the presence seed or a call creates it (S5).
		if (reported) created.progress = { ...reported };
		describe(created, taken?.call);
		tasks.set(id, created);
		return created;
	};
	/** Drops the pending call `callId`, else the oldest of `toolName`'s kind; true when one went. */
	/** Removes the pending call `callId` names; without a match, the oldest of its kind, unless `exact` (an id must name its own call). */
	const drop = (toolName: unknown, callId: string | undefined, exact = false): boolean => {
		let at = callId === undefined ? -1 : pending.findIndex((entry) => entry.callId === callId);
		if (at < 0 && exact && callId !== undefined) return false;
		if (at < 0) at = pending.findIndex((entry) => (entry.call.taskId === undefined) === (toolName === RUN_TOOL));
		if (at < 0) return false;
		pending.splice(at, 1);
		return true;
	};
	/**
	 * Puts back the row of the task a continue call made run, when that call made no run, as it was
	 * before that call. Without `callId`: any such task's latest call. An older call refused while a
	 * newer one is in flight leaves the row to the newer one, which then rolls back to before both.
	 */
	const restore = (callId: string | undefined): boolean => {
		for (const known of tasks.values()) {
			const stack = known.resumed ?? [];
			const at = callId === undefined ? stack.length - 1 : stack.findIndex((entry) => entry.callId === callId);
			if (at < 0) continue;
			const before = stack[at];
			if (at < stack.length - 1) {
				// The merged entry is the newer call's: its id, or none; never the refused older call's.
				const { callId: _older, ...rollback } = before;
				stack[at + 1] = { ...rollback, ...(stack[at + 1].callId !== undefined ? { callId: stack[at + 1].callId } : {}) };
				stack.splice(at, 1);
				return true;
			}
			known.resumed = at > 0 ? stack.slice(0, at) : undefined;
			known.provisional = before.provisional;
			known.status = before.status;
			known.endedAt = before.endedAt;
			known.startedAt = before.startedAt;
			known.calledAt = before.calledAt;
			known.label = before.label;
			known.text = before.text;
			return true;
		}
		return false;
	};
	const row = (known: Task): AgentInfo => {
		const startedAt = known.startedAt ?? (LIVE.has(known.status) ? known.calledAt : undefined);
		return {
			id: known.rowId,
			name: clean(known.agent, NAME_CAP) ?? "subagent",
			task: clean(known.label, TASK_CAP) ?? clean(known.text, TASK_CAP) ?? clean(known.lastStep, TASK_CAP) ?? clean(`task ${known.id}`, TASK_CAP) ?? "",
			state: AGENT_STATE[known.status],
			...(startedAt !== undefined ? { startedAt } : {}),
			...(clean(known.model, MODEL_CAP) !== undefined ? { model: clean(known.model, MODEL_CAP) } : {}),
			...(clean(known.effort, NAME_CAP) !== undefined ? { effort: clean(known.effort, NAME_CAP) } : {}),
			...(known.progress && LIVE.has(known.status) && Object.keys(known.progress).length > 0 ? { progress: { ...known.progress } } : {}),
		};
	};
	/** Live (queued, running or waiting), no model yet, and reads of the presence file left for it. */
	const wantsModel = (known: Task): boolean => !FINISHED.has(known.status) && known.model === undefined && known.lookups < SUBAGENT_DETAILS_ATTEMPTS;
	const pendingRow = (entry: Pending): AgentInfo => ({
		id: `call:${entry.callId ?? `#${entry.order}`}`,
		name: clean(entry.call.agent, NAME_CAP) ?? "subagent",
		task: clean(entry.call.label, TASK_CAP) ?? clean(entry.call.text, TASK_CAP) ?? (entry.call.taskId !== undefined ? clean(`task ${entry.call.taskId}`, TASK_CAP) : undefined) ?? "",
		state: "running",
		startedAt: entry.at,
	});
	return {
		status(event) {
			const change = subagentStatus(event, sessionId);
			if (!change) return false;
			const known = tasks.get(change.taskId);
			if (known && change.sequence <= known.sequence) return false;
			const current = known ?? adopt(change.taskId);
			current.sequence = change.sequence;
			current.provisional = false;
			current.resumed = undefined;
			move(current, change.status);
			return true;
		},
		call(toolName, args, callId) {
			const call = subagentCall(toolName, args);
			if (!call) return false;
			const known = call.taskId !== undefined ? tasks.get(call.taskId) : undefined;
			if (known) {
				const before = { ...(callId !== undefined ? { callId } : {}), provisional: known.provisional, status: known.status, endedAt: known.endedAt, startedAt: known.startedAt, calledAt: known.calledAt, label: known.label, text: known.text };
				// Live or not, a continue that makes no run must give the row back as it was before that call.
				(known.resumed ??= []).push(before);
				describe(known, call);
				// A continuation runs the task again: running until an event or its result says otherwise.
				if (!LIVE.has(known.status)) {
					known.status = "running";
					known.endedAt = undefined;
					// Its time counts from this call, then from the new running event, not from the previous run.
					known.startedAt = undefined;
					known.calledAt = now();
					known.provisional = true;
					// The previous run's tool no longer runs; the service reports the new run's (S5).
					if (known.progress?.tool !== undefined) {
						const { tool: _done, ...rest } = known.progress;
						known.progress = rest;
					}
				}
				return true;
			}
			if (pending.length >= PENDING_CAP) pending.shift();
			pending.push({ call, ...(callId !== undefined ? { callId } : {}), order: ++order, at: now() });
			return true;
		},
		result(toolName, result, _isError = false, callId) {
			const details = subagentResult(toolName, result);
			// A launch or continuation that made no task (refused, unknown agent or task): its call must not name the next one.
			if (!details) {
				if (toolName === RUN_TOOL) return drop(toolName, callId);
				if (toolName !== CONTINUE_TOOL) return false;
				// An id that names no recorded call (a late duplicate, or one an older call already merged away) must not roll back the newest call: only an id-less result does.
				return (callId !== undefined && restore(callId)) || drop(toolName, callId, true) || (callId === undefined && restore(undefined));
			}
			const known = tasks.get(details.taskId);
			const current = known ?? adopt(details.taskId, callId);
			// A known task already took its call; one still pending under this end's id is its own (a continue, or a launch another task's event took first).
			if (known) {
				const at = pendingFor(details.taskId, callId);
				if (at >= 0 && (pending[at].callId === callId || pending[at].call.taskId === details.taskId)) describe(current, pending.splice(at, 1)[0].call);
			}
			if (details.agent !== undefined) current.agent = details.agent;
			if (details.label !== undefined) current.label = details.label;
			if (details.model !== undefined) current.model = details.model;
			if (details.effort !== undefined) current.effort = details.effort;
			if (details.lastStep !== undefined) current.lastStep = details.lastStep;
			// The events own the state once they flow; until then the result's status
			// is the task's: a new task's first state, or the end of a run whose events never came.
			if (details.status !== undefined && (current.sequence === 0 || current.provisional)) move(current, details.status);
			current.provisional = false;
			current.resumed = undefined;
			return true;
		},
		seed(seeds) {
			let added = false;
			for (const seed of seeds) {
				if (tasks.has(seed.id)) continue;
				// Started before Fisi Dock loaded: no call of this session is its.
				const current = adopt(seed.id, undefined, false);
				current.agent = seed.agent;
				current.label = seed.label;
				current.model = seed.model;
				current.startedAt = seed.startedAt;
				current.provisional = false;
				move(current, seed.status);
				added = true;
			}
			return added;
		},
		needsDetails() {
			for (const known of tasks.values()) if (wantsModel(known)) return true;
			return false;
		},
		details(seeds) {
			let changed = false;
			for (const known of tasks.values()) {
				if (!wantsModel(known)) continue;
				known.lookups++;
				const seed = seeds.find((entry) => entry.id === known.id);
				if (!seed) continue;
				if (seed.model) {
					known.model = seed.model;
					changed = true;
				}
				if (known.label === undefined && seed.label) {
					known.label = seed.label;
					changed = true;
				}
			}
			return changed;
		},
		settle() {
			let any = pending.length > 0;
			pending.length = 0;
			while (restore(undefined)) any = true;
			return any;
		},
		prune(at) {
			let dropped = false;
			for (const [id, known] of tasks) {
				if (known.endedAt !== undefined && at - known.endedAt >= SUBAGENT_FINISHED_TTL_MS) {
					tasks.delete(id);
					dropped = true;
				}
			}
			return dropped;
		},
		progress(byTask) {
			latest = byTask;
			let changed = false;
			for (const known of tasks.values()) {
				const next = byTask.get(known.id);
				if (JSON.stringify(next) === JSON.stringify(known.progress)) continue;
				known.progress = next;
				changed = true;
			}
			return changed;
		},
		agents(at) {
			const rows: { order: number; row: AgentInfo }[] = [];
			for (const known of tasks.values()) {
				if (known.endedAt !== undefined && at - known.endedAt >= SUBAGENT_FINISHED_TTL_MS) continue;
				rows.push({ order: known.order, row: row(known) });
			}
			for (const entry of pending) rows.push({ order: entry.order, row: pendingRow(entry) });
			return rows.sort((a, b) => a.order - b.order).map((entry) => entry.row);
		},
	};
}
