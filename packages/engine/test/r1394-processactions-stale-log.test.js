// r1394 — fidelity/rule-12: ProcessActions stale-state handling (Scriptable.cpp:517–521).
// Upstream logs ERROR "Last action: {}" when CurrentAction is null but the tick/state
// counters are non-zero (its assert is debug-only) and CONTINUES with PopNextAction.
// The port threw, aborting the whole tick. Now it logs and recovers like upstream.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("r1394 processActions: stale tick state logs 'Last action' and recovers (Scriptable.cpp:517–521)", () => {
	const a = new Actor({});
	a.CurrentAction = null;
	a.CurrentActionTicks = 7; // stale: no current action but ticks non-zero
	a.CurrentActionState = 0;
	const runtime = {
		executeAction() {},
		isFading: () => false,
	};
	let threw = null;
	const { lines } = capture(() => {
		try {
			a.processActions(runtime);
		} catch (e) {
			threw = e;
		}
	});
	assert.equal(threw, null, "must not throw — upstream logs and continues");
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [Scriptable]") && l.includes("Last action: -1")),
		`expected 'Last action: -1', got: ${JSON.stringify(lines)}`,
	);
	assert.equal(a.CurrentAction, null, "empty queue: no action popped, loop breaks");
});

test("r1394 processActions: clean state stays silent", () => {
	const a = new Actor({});
	a.CurrentAction = null;
	a.CurrentActionTicks = 0;
	const { lines } = capture(() => a.processActions({ executeAction() {}, isFading: () => false }));
	assert.ok(
		!lines.some((l) => l.includes("Last action")),
		`clean pop must not log, got: ${JSON.stringify(lines)}`,
	);
});
