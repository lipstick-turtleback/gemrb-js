// Round 1783: the two debug traces `Movable.cpp` builds every LogDebugPathfinder
// line from, plus the TRIGGERS line `Scriptable::SetLastTrigger` had dropped.
//   · MoveTag (Movable.cpp:21–24) — the `[t=<ticks>] <script name>` prefix.
//   · SetLastTrigger's `ScriptDebugLog(DebugMode::TRIGGERS, …)` (Scriptable.cpp:654).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { ScriptableType } from "../src/core/Core.js";
import { MAX_TRIGGERS } from "../src/core/GameScript/ScriptFlags.js";
import { moveTag } from "../src/core/Scriptable/Movable.js";
import { Scriptable } from "../src/core/Scriptable/Scriptable.js";

/** Keep the main log level, turn logging on, capture lines while `fn` runs. */
function captureLogs(fn) {
	const saved = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.DEBUG);
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(m);
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
		setMainLogLevel(saved);
	}
	return lines;
}

test("moveTag is upstream's `[t=ticks] scriptName` prefix (Movable.cpp:21–24)", () => {
	const who = {
		svc: () => ({ game: { Ticks: 42 } }),
		getScriptName: () => "IMOEN",
	};
	assert.equal(moveTag(who), "[t=42] IMOEN");
	// core->GetGame() may be null before a game exists
	assert.equal(moveTag({ svc: () => ({}), getScriptName: () => "JAHEIRA" }), "[t=0] JAHEIRA");
});

test("setLastTrigger records TF_SAVED triggers and traces them (Scriptable.cpp:645–656)", () => {
	const saved = new Set([7]);
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		scriptRuntime: { isSavedTrigger: (id) => saved.has(id) },
	});
	s.scriptName = "TESTER";
	s.area = { getScriptableByGlobalID: () => ({ getScriptName: () => "MINSC" }) };

	setDebugMode(DebugMode.TRIGGERS, BitOp.OR);
	const lines = captureLogs(() => s.setLastTrigger(7, 1234));
	assert.equal(s.objects.LastTrigger, 1234, "a TF_SAVED trigger stores the id");
	const trace = lines.find((m) => String(m.message ?? m).includes("Added LastTrigger"));
	assert.ok(trace, "the TRIGGERS line is emitted");
	assert.match(
		String(trace.message ?? trace),
		/TESTER: Added LastTrigger: 1234 \(MINSC\) for trigger 7/,
	);

	// a trigger that is not TF_SAVED changes nothing
	s.setLastTrigger(8, 99);
	assert.equal(s.objects.LastTrigger, 1234);
	setDebugMode(DebugMode.TRIGGERS, BitOp.NAND);
});

test("setLastTrigger's TRIGGERS line is gated by the debug bit", () => {
	const saved = new Set([7]);
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		scriptRuntime: { isSavedTrigger: (id) => saved.has(id) },
	});
	s.scriptName = "TESTER";
	const before = captureLogs(() => s.setLastTrigger(7, 5));
	assert.equal(
		before.filter((m) => String(m.message ?? m).includes("Added LastTrigger")).length,
		0,
	);
	setDebugMode(DebugMode.TRIGGERS, BitOp.OR);
	const after = captureLogs(() => s.setLastTrigger(7, 6));
	assert.equal(after.filter((m) => String(m.message ?? m).includes("Added LastTrigger")).length, 1);
	setDebugMode(DebugMode.TRIGGERS, BitOp.NAND);
});

test("setLastTrigger refuses an out-of-range trigger id instead of asserting (rule 12)", () => {
	// upstream `assert(triggerID < MAX_TRIGGERS)` (Scriptable.cpp:644); the port logs
	// an ERROR through `log` and refuses, so a caller bug cannot crash a running game
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		scriptRuntime: { isSavedTrigger: () => true },
	});
	s.setLastTrigger(MAX_TRIGGERS, 1);
	assert.equal(s.objects.LastTrigger, 0, "nothing is stored");
	s.setLastTrigger(MAX_TRIGGERS - 1, 2);
	assert.equal(s.objects.LastTrigger, 2, "the highest valid id still works");
});
