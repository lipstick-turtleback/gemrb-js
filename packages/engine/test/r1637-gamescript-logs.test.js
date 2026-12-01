// r1637 — w9-GAMESCRIPT-3: the script link modules' failure reports can no longer vanish.
//
// Upstream's Actions.cpp/Triggers.cpp report through the global
// `Log(WARNING, "GameScript", …)`. The port routes those lines through a `runtime.log`
// seam (so a caller can attribute them to its own script), but every call site used
// `runtime.log?.(…)` and `ScriptRuntime` itself defaulted `log` to `() => {}` — so 83
// diagnostics disappeared silently whenever a caller supplied no logger (rule 12).
// `defaultRuntimeLog` is now the seam's default and every call site falls back to it.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";
import { addLogWriter, defaultRuntimeLog, toggleLogging } from "../src/index.js";

function captureLogs(fn) {
	const messages = [];
	toggleLogging(true);
	addLogWriter({ writeLogMessage: (msg) => messages.push(String(msg.message ?? msg)), flush() {} });
	try {
		return { value: fn(), messages };
	} finally {
		toggleLogging(false, true);
	}
}

const has = (messages, needle) => messages.some((m) => m.includes(needle));

test("r1637 w9-GAMESCRIPT-3: defaultRuntimeLog writes through the engine Log at the right level", () => {
	const { messages } = captureLogs(() => {
		defaultRuntimeLog("error", "boom");
		defaultRuntimeLog("warning", "careful");
		defaultRuntimeLog("message", "fyi");
		defaultRuntimeLog("debug", "detail");
	});
	assert.ok(has(messages, "boom"));
	assert.ok(has(messages, "careful"));
	assert.ok(has(messages, "fyi"));
	assert.ok(has(messages, "detail"));
});

test("r1637 w9-GAMESCRIPT-3: a ScriptRuntime with no logger still reports through the engine", () => {
	const runtime = new ScriptRuntime({});
	assert.equal(typeof runtime.log, "function", "the default is a writer, not a no-op");
	const { messages } = captureLogs(() => runtime.log("warning", "FromRuntime"));
	assert.ok(has(messages, "FromRuntime"), "the line reached the engine log");
});

test("r1637 w9-GAMESCRIPT-3: an action handler with a logger-less runtime still reports", () => {
	// MoveToCampaign is upstream's own not-implemented ERROR (Actions.cpp:7877–7881).
	const link = actionLinksBatch.find(([name]) => name === "movetocampaign")?.[1];
	assert.equal(typeof link, "function");
	const action = { introNumObjects: 0, resref0Parameter: "BG2" };
	const sender = { releaseCurrentAction() {} };
	const { messages } = captureLogs(() => link(sender, action, { updateWorldMap: () => {} }));
	assert.ok(
		has(messages, "MoveToCampaign is not implemented yet!"),
		"the failure report is not dropped",
	);
});

test("r1637 w9-GAMESCRIPT-3: a caller-supplied logger still wins", () => {
	const seen = [];
	const runtime = new ScriptRuntime({ log: (level, message) => seen.push([level, message]) });
	const { messages } = captureLogs(() => runtime.log("error", "attributed"));
	assert.deepEqual(seen, [["error", "attributed"]]);
	assert.ok(!has(messages, "attributed"), "the caller's sink takes it, not the engine log");
});
