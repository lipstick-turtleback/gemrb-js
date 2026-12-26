// SPDX-License-Identifier: GPL-2.0-or-later
// Three upstream `error()` sites (a FATAL Log followed by a [[noreturn]] exit(1),
// Logging.h:39–43) were ported as bare `throw new Error(...)`, so the refusal never
// reached the dev console (rule 12). Each now goes through Logging.error(), the
// port's model of that exact pair.
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { ScriptableType } from "../src/core/Core.js";
import { Inventory } from "../src/core/Inventory.js";
import { PCStatsStruct } from "../src/core/Scriptable/PCStatStruct.js";
import { Scriptable } from "../src/core/Scriptable/Scriptable.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(m);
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

const fatal = (lines, owner, message) =>
	lines.some((m) => m.level === LogLevel.FATAL && m.owner === owner && m.message === message);

test("GetSlotAndIndex: an unknown quickslot is FATAL-logged then thrown (PCStatStruct.cpp:164)", () => {
	const stats = new PCStatsStruct();
	const captured = captureLogs(() =>
		assert.throws(() => stats.getSlotAndIndex(9999), /Unknown Quickslot accessed '9999'/),
	);
	assert.ok(
		fatal(captured.lines, "Core", "Unknown Quickslot accessed '9999'."),
		"the FATAL line names the owner and the slot",
	);
});

test("InvalidSlot (Inventory.cpp:46–49) is FATAL, not a plain ERROR", () => {
	const inv = new Inventory();
	const captured = captureLogs(() =>
		assert.throws(() => inv.getSlotItem(9999), /Invalid slot: 9999!/),
	);
	assert.ok(fatal(captured.lines, "Inventory", "Invalid slot: 9999!"), "upstream error() level");
});

test("ExecuteScript's no-action guard is FATAL-logged then thrown (Scriptable.cpp:296)", () => {
	const s = new Scriptable(ScriptableType.ST_ACTOR);
	// CurrentActionInterruptible=false with neither a current nor a queued action is the
	// upstream abort path; i.e. a script passed a non-interruptible action with none set.
	s.CurrentActionInterruptible = false;
	const captured = captureLogs(() =>
		assert.throws(() => s.executeScript(0), /No current action and no next action/),
	);
	assert.ok(fatal(captured.lines, "Scriptable", "No current action and no next action."));
});
