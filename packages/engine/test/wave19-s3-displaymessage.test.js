// W19-S3-02 + W19-S3-04 — DisplayMessage: the roll-feedback dictionary seam and the PST
// personalized-strref wrap.
//
// S3-02: `EnableRollFeedback()` (DisplayMessage.cpp:32–35) reads `core->GetDictionary()` — the
// process-wide GUI dictionary (Interface.cpp:2012–2015) that IWDOpcodes flips to 1 around its
// forced `DisplayRollStringName` (IWDOpcodes.cpp:2954–2957, the IWD2 Cleave line). The `
// DisplayMessage` bag is its only route in, and it did not carry the key, so the read was a
// silent 0 forever.
// S3-04: `return ieStrRef(int(table[idx]) + pcOffset)` (DisplayMessage.cpp:107–109) truncates
// to int and wraps to ieStrRef width; the port returned a raw JS number.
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
import { StrRefs } from "../src/core/DisplayMessage.js";
import { Table } from "../src/core/Table.js";
import { Color, DisplayMessage, GUIColors, IE, ScriptableType } from "../src/index.js";

/** A minimal real strings.2da: no rows, so every HCStrings slot keeps the "0" default. */
const stringsTable = () => new Table("2DA V1.0\n0\nSTR FLAGS\n");

/**
 * A DisplayMessage over a real Map-backed dictionary. `getDictionary` is the value-form seam
 * (`(name, def) => …`) a host installs once, and `setDictionaryValue` is the writer the opcode
 * handlers already use — the same two faces of Interface's `vars` map in boot.
 */
function harness({ dictionary = new Map() } = {}) {
	const lines = [];
	const dm = new DisplayMessage({
		loadTable: (name) => (name === "strings" ? stringsTable() : null),
		getDictionary: (name, def) => dictionary.get(name) ?? def,
		getString: () => "Cleave feat adds another level {} attack.",
		getColor: () => new Color(255, 255, 255, 255),
		displayMessage: (text) => lines.push(text),
	});
	const setDictionaryValue = (key, value) => dictionary.set(key, value);
	return { dm, lines, dictionary, setDictionaryValue };
}

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`);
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

// ── W19-S3-02: the dictionary seam ─────────────────────────────────────────

test("EnableRollFeedback reads the dictionary the opcode writes (DisplayMessage.cpp:32–35)", () => {
	const d = new Map();
	const { dm, lines, setDictionaryValue } = harness({ dictionary: d });
	// IWDOpcodes.cpp:2954–2957: save, force 1, display, restore.
	const oldFeedBack = d.get("EnableRollFeedback") ?? 0;
	setDictionaryValue("EnableRollFeedback", 1);
	assert.equal(dm.enableRollFeedback(), 1, "the seam answers the forced value");
	dm.displayRollStringName(99, GUIColors.WHITE, null, 7);
	setDictionaryValue("EnableRollFeedback", oldFeedBack);
	assert.equal(dm.enableRollFeedback(), 0, "and the restore takes effect");
	assert.deepEqual(lines, ["Cleave feat adds another level 7 attack."], "the Cleave line prints");
});

test("the ini-filled setting still gates every roll readout (defaults.ini:10 EnableRollFeedback=0)", () => {
	const { dm, lines } = harness();
	assert.equal(dm.enableRollFeedback(), 0, "absent means the default 0");
	dm.displayRollStringName(99, GUIColors.WHITE, null, 7);
	assert.deepEqual(lines, [], "nothing prints while the setting is off");
});

test("a bag without the seam logs once and answers 0 instead of pretending (rule 12)", () => {
	const dm = new DisplayMessage({ loadTable: () => null });
	const { lines, result } = captureLogs(() => {
		const first = dm.enableRollFeedback();
		const second = dm.enableRollFeedback(); // the report is once per instance
		return [first, second];
	});
	assert.deepEqual(result, [0, 0], "the default still answers, as upstream's Get(name, 0)");
	const reported = lines.filter((l) => l.includes("getDictionary"));
	assert.equal(reported.length, 1, `one report, not one per roll; got ${JSON.stringify(lines)}`);
	assert.ok(reported[0].includes("DisplayMessage.cpp:34"), "the report names the oracle line");
});

// ── W19-S3-04: the PST personalized-strref wrap ────────────────────────────

/** A PST `strings.2da` slot: `table[ref]`, `flags[ref]` and an actor with IE_SPECIFIC = 3. */
function strrefs(ref, value, flag = 1) {
	const srefs = new StrRefs();
	srefs.table[ref] = value;
	srefs.flags[ref] = flag;
	return srefs;
}

const pstSpeaker = (specific) => ({
	Type: ScriptableType.ST_ACTOR,
	getStat: (stat) => (stat === IE.IE_SPECIFIC ? specific : 0),
});

test("PST personalized strrefs wrap to ieStrRef width (DisplayMessage.cpp:107–109)", () => {
	// specific 3 → spec2offset[1] = 7; an INVALID (0xffffffff) row: `0xffffffff + 7 → 6`.
	const srefs = strrefs(5, 0xffffffff);
	assert.equal(srefs.get(5, pstSpeaker(3)), 6, "ieStrRef(int(-1) + 7)");
	// TNO (specific 2) is offset 0, so the INVALID row stays INVALID.
	assert.equal(srefs.get(5, pstSpeaker(2)), 0xffffffff);
});

test("the offset is added to the int reading of the row, not to its unsigned value (:108)", () => {
	// 0xfffffffa is int(-6); + 7 = 1. A raw JS number would answer 4294967301.
	const srefs = strrefs(9, 0xfffffffa);
	assert.equal(srefs.get(9, pstSpeaker(3)), 1);
});

test("flags mode 2 past the table uses the array length as the offset (:101–103)", () => {
	// specific 1 is outside 2..9 and flags == 2 → pcOffset = spec2offset.size() = 8.
	const srefs = strrefs(4, 0xfffffff8, 2); // int(-8) + 8 = 0
	assert.equal(srefs.get(4, pstSpeaker(1)), 0);
});

test("a non-personalized slot keeps its raw strref (:85–87)", () => {
	const srefs = strrefs(6, 0xffffffff, 0);
	assert.equal(srefs.get(6, pstSpeaker(3)), 0xffffffff, "flags 0 short-circuits");
});
