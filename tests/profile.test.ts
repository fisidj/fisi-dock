import assert from "node:assert/strict";
import test from "node:test";
import { PROFILE_BINDINGS, PROFILE_FOLLOW_ENV, PROFILE_FREEZE, PROFILE_OBSERVERS, PROFILE_STARTUP_NONE, observeProfileBindings, profileConfigHome, readControlledEngineering, readSessionProfile, readSessionProfileName } from "../lib/profile.ts";

// These tests set follow mode explicitly where they need it; an inherited
// GENTLE_PI_PROFILE_FOLLOW must not change the others.
delete process.env.GENTLE_PI_PROFILE_FOLLOW;

// Gentle Shell's in-process profile registries (S99), keyed by session id, as
// lib/session-profile-binding.ts and lib/session-profile-freeze.ts keep them.
function holder(parts: { bindings?: [string, unknown][]; startupNone?: string[]; frozen?: [string, unknown][] } = {}): Record<symbol, unknown> {
	const store: Record<symbol, unknown> = {};
	if (parts.bindings) store[PROFILE_BINDINGS] = new Map(parts.bindings);
	if (parts.startupNone) store[PROFILE_STARTUP_NONE] = new Set(parts.startupNone);
	if (parts.frozen) store[PROFILE_FREEZE] = { frozen: new Map(parts.frozen) };
	return store;
}

test("the keys are Gentle Shell's own registry symbols (S99)", () => {
	assert.equal(PROFILE_BINDINGS, Symbol.for("gentle-pi:session-profile-bindings"));
	assert.equal(PROFILE_STARTUP_NONE, Symbol.for("gentle-pi:session-profile-startup-none"));
	assert.equal(PROFILE_FREEZE, Symbol.for("gentle-pi:session-profile-freeze"));
});

test("a profile chosen with Use in this session reads `name (session)` (S99)", () => {
	assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", { name: "claude", origin: "user", modelProfiles: {} }]] })), "claude (session)");
});

test("a recorded startup profile reads with its layer, the global one bare (S99)", () => {
	assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", { name: "team", origin: "local", modelProfiles: {} }]] })), "team (local)");
	assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", { name: "team", origin: "repo", modelProfiles: {} }]] })), "team (repo)");
	assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", { name: "claude", origin: "global", modelProfiles: {} }]] })), "claude");
});

test("the profile frozen at startup reads with its layer when nothing is bound (S99)", () => {
	assert.equal(readSessionProfile("s1", holder({ frozen: [["s1", { profile: { name: "claude", origin: "global", modelProfiles: {} } }]] })), "claude");
	assert.equal(readSessionProfile("s1", holder({ frozen: [["s1", { profile: { name: "team", origin: "repo", modelProfiles: {} } }]] })), "team (repo)");
});

test("a binding wins over the frozen profile (S99)", () => {
	const store = holder({
		bindings: [["s1", { name: "fast", origin: "user", modelProfiles: {} }]],
		frozen: [["s1", { profile: { name: "claude", origin: "global", modelProfiles: {} } }]],
	});
	assert.equal(readSessionProfile("s1", store), "fast (session)");
});

// Gentle Shell resolves a recorded binding first and stops there, so a binding of
// a shape this version does not know reads as no profile instead of falling
// through to the frozen one (S8).
test("a recorded binding of an unknown shape reads as no profile, even with a valid frozen profile (S8)", () => {
	const frozen: [string, unknown][] = [["s1", { profile: { name: "claude", origin: "global", modelProfiles: {} } }]];
	for (const binding of [{ name: "fast", origin: "elsewhere", modelProfiles: {} }, { name: "", origin: "user" }, null, "fast"]) {
		assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", binding]], frozen })), undefined, JSON.stringify(binding));
	}
	assert.equal(readSessionProfile("s1", holder({ frozen })), "claude", "without the binding the frozen profile reads");
});

test("no profile: started without one, frozen without one, nothing recorded, another session's (S99)", () => {
	const frozen: [string, unknown][] = [["s1", { profile: { name: "claude", origin: "global", modelProfiles: {} } }]];
	assert.equal(readSessionProfile("s1", holder({ startupNone: ["s1"], frozen })), undefined);
	assert.equal(readSessionProfile("s1", holder({ frozen: [["s1", { profile: undefined }]] })), undefined);
	assert.equal(readSessionProfile("s1", holder()), undefined);
	assert.equal(readSessionProfile("s1", holder({ bindings: [["s2", { name: "claude", origin: "user", modelProfiles: {} }]] })), undefined);
	assert.equal(readSessionProfile("", holder({ bindings: [["", { name: "claude", origin: "user", modelProfiles: {} }]] })), undefined);
});

test("a shape this version does not know reads as no profile, never throws (S99)", () => {
	const odd: Record<symbol, unknown>[] = [
		{ [PROFILE_BINDINGS]: "not a map" },
		{ [PROFILE_BINDINGS]: new Map([["s1", { name: "", origin: "user" }]]) },
		{ [PROFILE_BINDINGS]: new Map([["s1", { name: "claude", origin: "elsewhere" }]]) },
		{ [PROFILE_BINDINGS]: new Map([["s1", null]]) },
		{ [PROFILE_FREEZE]: { frozen: "not a map" } },
		{ [PROFILE_FREEZE]: { frozen: new Map([["s1", { profile: { name: 7, origin: "global" } }]]) } },
	];
	for (const store of odd) assert.equal(readSessionProfile("s1", store), undefined);
});

// Gentle Shell 5.1 follow mode (gentle-shell-5-1 S1): a startup record is ignored
// and the live defaults are resolved from pins Fisi Dock cannot read, so only a
// profile chosen with Use in this session shows.
test("follow mode: only a Use-in-this-session profile shows; recorded and frozen ones read as no profile (S1)", () => {
	const follow = { [PROFILE_FOLLOW_ENV]: "1" };
	assert.equal(PROFILE_FOLLOW_ENV, "GENTLE_PI_PROFILE_FOLLOW");
	const frozen: [string, unknown][] = [["s1", { profile: { name: "claude", origin: "global", modelProfiles: {} } }]];
	assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", { name: "fast", origin: "user", modelProfiles: {} }]] }), follow), "fast (session)");
	for (const origin of ["local", "repo", "global"]) {
		assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", { name: "team", origin, modelProfiles: {} }]], frozen }), follow), undefined, origin);
	}
	assert.equal(readSessionProfile("s1", holder({ frozen }), follow), undefined);
	assert.equal(readSessionProfile("s1", holder({ frozen }), { [PROFILE_FOLLOW_ENV]: "0" }), "claude", "only 1 turns it on");
	assert.equal(readSessionProfile("s1", holder({ bindings: [["s1", { name: "team", origin: "local", modelProfiles: {} }]] }), {}), "team (local)", "freeze mode as before");
});

test("the profile name, for its Controlled Engineering flag, follows the same resolution (S3)", () => {
	assert.equal(readSessionProfileName("s1", holder({ bindings: [["s1", { name: "team", origin: "local", modelProfiles: {} }]] }), {}), "team");
	assert.equal(readSessionProfileName("s1", holder({ frozen: [["s1", { profile: { name: "claude", origin: "global", modelProfiles: {} } }]] }), {}), "claude");
	assert.equal(readSessionProfileName("s1", holder({ bindings: [["s1", { name: "team", origin: "local", modelProfiles: {} }]] }), { [PROFILE_FOLLOW_ENV]: "1" }), undefined);
	assert.equal(readSessionProfileName("s1", holder()), undefined);
});

test("profile observers: Gentle Shell 5.1's shared set, created when absent; only this session's id calls back; removed on unsubscribe (S2)", () => {
	assert.equal(PROFILE_OBSERVERS, Symbol.for("gentle-pi:session-profile-binding-observers"));
	const store: Record<symbol, unknown> = {};
	const calls: number[] = [];
	const stop = observeProfileBindings("s1", () => calls.push(1), store);
	const observers = store[PROFILE_OBSERVERS] as Set<(sessionId: string) => void>;
	assert.ok(observers instanceof Set && observers.size === 1);
	for (const observer of observers) {
		observer("s2");
		observer("s1");
	}
	assert.deepEqual(calls, [1]);
	stop();
	assert.equal(observers.size, 0);
	const shared = new Set<(sessionId: string) => void>();
	const other = () => {};
	shared.add(other);
	const stop2 = observeProfileBindings("s1", () => {}, { [PROFILE_OBSERVERS]: shared });
	assert.equal(shared.size, 2, "joins the set Gentle Shell already made");
	stop2();
	assert.deepEqual([...shared], [other]);
	assert.doesNotThrow(() => observeProfileBindings("s1", () => {}, { [PROFILE_OBSERVERS]: "not a set" })(), "an unknown shape is left alone");
});

test("profiles.json lives in Gentle Shell's config home (S3)", () => {
	const home = "/home/u";
	const none = () => false;
	assert.equal(profileConfigHome({}, home, none).replaceAll(String.fromCharCode(92), "/"), "/home/u/.pi/gentle-ai");
	assert.equal(profileConfigHome({ GENTLE_PI_CONFIG_HOME: "/cfg" }, home, none), "/cfg");
	assert.equal(profileConfigHome({ GENTLE_SHELL_CONFIG_HOME: "/shell" }, home, none).replaceAll(String.fromCharCode(92), "/"), "/shell");
	assert.equal(profileConfigHome({ GENTLE_SHELL_CONFIG_HOME: "relative" }, home, none).replaceAll(String.fromCharCode(92), "/"), "/home/u/.pi/gentle-ai", "a relative marker is ignored");
	assert.equal(profileConfigHome({ GENTLE_PI_CONFIG_HOME: "/cfg", GENTLE_SHELL_CONFIG_HOME: "/shell" }, home, none), "/cfg");
	const bundled = (path: string) => path.replaceAll(String.fromCharCode(92), "/") === "/opt/gs/config/gentle-ai";
	assert.equal(profileConfigHome({ GENTLE_SHELL_PREFIX: "/opt/gs", GENTLE_PI_CONFIG_HOME: "/cfg" }, home, bundled).replaceAll(String.fromCharCode(92), "/"), "/opt/gs/config/gentle-ai", "a bundled shell keeps its config in its prefix");
	assert.equal(profileConfigHome({ GENTLE_SHELL_PREFIX: "/opt/gs", GENTLE_PI_CONFIG_HOME: "/cfg" }, home, none), "/cfg");
});

test("Controlled Engineering: workflow[name].controlledEngineering === true in profiles.json; anything else is off (S3)", () => {
	const file = (text: string) => () => text;
	const on = JSON.stringify({ active: "claude", profiles: { claude: {} }, workflow: { claude: { orchestratorMode: "organic", controlledEngineering: true }, other: {} } });
	assert.equal(readControlledEngineering("/cfg", "claude", file(on)), true);
	assert.equal(readControlledEngineering("/cfg", "other", file(on)), false);
	assert.equal(readControlledEngineering("/cfg", "missing", file(on)), false);
	assert.equal(readControlledEngineering("/cfg", "claude", file(JSON.stringify({ workflow: { claude: { controlledEngineering: "yes" } } }))), false);
	assert.equal(readControlledEngineering("/cfg", "claude", file("{not json")), false);
	assert.equal(readControlledEngineering("/cfg", "__proto__", file(on)), false);
	assert.equal(readControlledEngineering("/cfg", "claude", () => { throw Object.assign(new Error("gone"), { code: "ENOENT" }); }), false);
	let asked = "";
	readControlledEngineering("/cfg", "claude", (path) => { asked = path; return on; });
	assert.equal(asked.replaceAll(String.fromCharCode(92), "/"), "/cfg/profiles.json");
});
