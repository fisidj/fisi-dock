// The session's agent-model profile (S99), the label Gentle Shell's own Status
// section (`Agent profile:`) and top row show, which Fisi Dock takes over.
// Gentle Shell keeps it in process-wide registries keyed by session id
// (lib/session-profile-binding.ts and lib/session-profile-freeze.ts in
// gentle-pi); they are read here by key, never imported, and the label is
// spelled as its sessionProfileLabel does: `name (session)` for a profile chosen
// with Use in this session, `name (local)` or `name (repo)` for a pinned one,
// the bare name for the global one. A shape this version does not know reads as
// no profile, so the row goes away instead of showing a wrong one.
//
// Gentle Shell 5.1 (gentle-shell-5-1): in follow mode (GENTLE_PI_PROFILE_FOLLOW=1)
// a startup record is ignored and the live defaults are resolved from worktree
// pins Fisi Dock does not read, so only a Use-in-this-session profile shows
// (S1); its binding observers report every bind, clear or startup write (S2);
// and a profile may enable Controlled Engineering in profiles.json (S3).
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export const PROFILE_BINDINGS = Symbol.for("gentle-pi:session-profile-bindings");
export const PROFILE_STARTUP_NONE = Symbol.for("gentle-pi:session-profile-startup-none");
export const PROFILE_FREEZE = Symbol.for("gentle-pi:session-profile-freeze");
export const PROFILE_OBSERVERS = Symbol.for("gentle-pi:session-profile-binding-observers");
/** Gentle Shell 5.1's PROFILE_FOLLOW_ENV: "1" keeps the live resolution instead of the startup one. */
export const PROFILE_FOLLOW_ENV = "GENTLE_PI_PROFILE_FOLLOW";

type Env = Record<string, string | undefined>;

const ORIGINS = new Set(["user", "local", "repo", "global"]);

interface Profile {
	name: string;
	label: string;
}

function profileOf(profile: unknown): Profile | undefined {
	if (profile === null || typeof profile !== "object") return undefined;
	const { name, origin } = profile as { name?: unknown; origin?: unknown };
	if (typeof name !== "string" || name === "" || typeof origin !== "string" || !ORIGINS.has(origin)) return undefined;
	if (origin === "user") return { name, label: `${name} (session)` };
	return { name, label: origin === "global" ? name : `${name} (${origin})` };
}

/**
 * The session's profile by Gentle Shell's resolution order: the recorded
 * binding, then no profile when it started without one, then the profile
 * frozen at its start. In follow mode only an explicit (`user`) binding counts.
 */
function resolveProfile(sessionId: string, holder: Record<symbol, unknown>, env: Env): Profile | undefined {
	if (!sessionId) return undefined;
	const follow = env[PROFILE_FOLLOW_ENV] === "1";
	const bindings = holder[PROFILE_BINDINGS];
	if (bindings instanceof Map && bindings.has(sessionId)) {
		const bound = bindings.get(sessionId) as { origin?: unknown } | undefined;
		if (!follow || bound?.origin === "user") return profileOf(bound);
	}
	if (follow) return undefined;
	const startupNone = holder[PROFILE_STARTUP_NONE];
	if (startupNone instanceof Set && startupNone.has(sessionId)) return undefined;
	const frozen = (holder[PROFILE_FREEZE] as { frozen?: unknown } | undefined)?.frozen;
	if (!(frozen instanceof Map)) return undefined;
	return profileOf((frozen.get(sessionId) as { profile?: unknown } | undefined)?.profile);
}

/** The profile label for `sessionId` (`name (session)`, `name (local)`, `name (repo)`, `name`); undefined when none applies. */
export function readSessionProfile(sessionId: string, holder: Record<symbol, unknown> = globalThis as Record<symbol, unknown>, env: Env = process.env): string | undefined {
	return resolveProfile(sessionId, holder, env)?.label;
}

/** The bare profile name for `sessionId`, the key of its profiles.json entries; undefined when none applies. */
export function readSessionProfileName(sessionId: string, holder: Record<symbol, unknown> = globalThis as Record<symbol, unknown>, env: Env = process.env): string | undefined {
	return resolveProfile(sessionId, holder, env)?.name;
}

/**
 * Calls `onChange` when Gentle Shell 5.1 reports a binding write for
 * `sessionId`, through its shared observer set (created when absent, as Gentle
 * Shell does). Returns the unsubscribe; a no-op when the slot holds something else.
 */
export function observeProfileBindings(sessionId: string, onChange: () => void, holder: Record<symbol, unknown> = globalThis as Record<symbol, unknown>): () => void {
	holder[PROFILE_OBSERVERS] ??= new Set();
	const observers = holder[PROFILE_OBSERVERS];
	if (!(observers instanceof Set)) return () => {};
	const observer = (id: string) => {
		if (id === sessionId) onChange();
	};
	observers.add(observer);
	return () => {
		observers.delete(observer);
	};
}

/**
 * Gentle Shell's config home, where profiles.json lives: a bundled shell's
 * `<GENTLE_SHELL_PREFIX>/config/gentle-ai` when it exists, else
 * GENTLE_PI_CONFIG_HOME, else an absolute GENTLE_SHELL_CONFIG_HOME, else ~/.pi/gentle-ai.
 */
export function profileConfigHome(env: Env, home: string, exists: (path: string) => boolean = existsSync): string {
	const prefix = env.GENTLE_SHELL_PREFIX;
	if (prefix && isAbsolute(prefix)) {
		const bundled = join(prefix, "config", "gentle-ai");
		if (exists(bundled)) return bundled;
	}
	if (env.GENTLE_PI_CONFIG_HOME) return env.GENTLE_PI_CONFIG_HOME;
	const marker = env.GENTLE_SHELL_CONFIG_HOME;
	if (marker && isAbsolute(marker)) return marker;
	return join(home, ".pi", "gentle-ai");
}

/** Whether profiles.json enables Controlled Engineering for `name` (Gentle Shell 5.1); any read or shape problem is off. */
export function readControlledEngineering(configHome: string, name: string, read: (path: string) => string = (path) => readFileSync(path, "utf8")): boolean {
	try {
		const workflow = (JSON.parse(read(join(configHome, "profiles.json"))) as { workflow?: unknown })?.workflow;
		if (workflow === null || typeof workflow !== "object" || !Object.hasOwn(workflow, name)) return false;
		return (workflow as Record<string, { controlledEngineering?: unknown } | undefined>)[name]?.controlledEngineering === true;
	} catch {
		return false;
	}
}
