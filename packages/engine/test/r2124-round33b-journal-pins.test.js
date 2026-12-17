// SPDX-License-Identifier: GPL-2.0-or-later
// r2124 — round-33 journal pins (JRN30-1, JRN30-2), from
// `audit-round33-journal-2026-12-16.md` (4 967 probe points, 6 mismatches, two defects).
//
// JRN30-1: `GUIJRNL.py:107–116` is Python, so `//` floors and `%` is non-negative for a positive
// divisor, while `int(hours / 24)` and `int(days / 365)` truncate. The port wrote `Math.trunc` and
// JS `%` for all of them, so a `GameTime` whose signed projection is negative
// (`GUIScript.cpp:5055–5057`) printed a negative HOUR and day-and-month.
//
// JRN30-2: `GUIScript.cpp:5090` declares `ieDword chapter = -1`, so the "use the current chapter"
// sentinel is all-ones and `chapter == ieDword(-1)` fires for both spellings. The port compared a
// JS number, so `SetJournalEntry(ref, section, 0xffffffff)` stored `(ieByte) 0xffffffff` = 255.
import assert from "node:assert/strict";
import test from "node:test";
import { getGameTime } from "../src/GUIScripts/GUIJRNL.js";
import { setJournalEntry } from "../src/plugins/GUIScript/GUIScript.js";

/** Python's `//` and `%` for an integer divisor, the oracle's own arithmetic. */
const pyFloorDiv = (a, b) => Math.floor(a / b);
const pyMod = (a, b) => ((a % b) + b) % b;

/**
 * A token-recording service. `getGameTime` reads the module's date seeds, which
 * `initJournalWindow` fills from `years.2da` (`GUIJRNL.py:30–31`); they stay 0 in this file, so
 * the reference below uses 0/0 — the seed law is pinned by the real-data `gui-journal` tests.
 */
function mkSvc() {
	const tokens = {};
	const svc = {
		SetToken: (name, value) => {
			tokens[name] = value;
		},
		setVar: (name, value) => {
			tokens[name] = value;
		},
		getString: () => "",
	};
	return { svc, tokens };
}

test("JRN30-1: the journal date floors and takes a non-negative modulo, as Python does", () => {
	const { svc, tokens } = mkSvc();
	const startYear = 0;
	const startTime = 0;
	const oracle = (time) => {
		const hours = pyFloorDiv(time, 4500);
		const days = Math.trunc(hours / 24);
		return {
			GAMEDAYS: String(days),
			HOUR: String(pyMod(hours, 24)),
			DAYANDMONTH: Math.trunc(startTime + pyMod(days, 365)),
			YEAR: String(startYear + Math.trunc(days / 365)),
		};
	};

	// `GetJournalEntry` hands the window `GameTime` as a C int (`GUIScript.cpp:5055–5057`, the
	// port's `je.gameTime | 0`), so a save past 2^31 ticks arrives negative.
	for (const time of [
		0,
		4500 * 5, // five hours in: HOUR 5
		4500 * 24 * 40, // forty days: the ordinary case
		0x7fffffff,
		-2147483648, // 0x80000000: the pre-fix port printed a negative hour
		-1412567295, // 0xABCDEF01
		-1, // 0xffffffff
	]) {
		getGameTime(time, svc);
		const want = oracle(time);
		assert.deepEqual(tokens, want, `GameTime ${time} (0x${(time >>> 0).toString(16)})`);
	}
	// The divergence the audit measured: 0xABCDEF01 prints hour 16, not "-7".
	getGameTime(-1412567295, svc);
	assert.equal(tokens.HOUR, "16");
	assert.equal(tokens.DAYANDMONTH, 61); // with the seeds at 0/0; 256 on a real 15980 date
	assert.notEqual(tokens.HOUR, "-7");
	// 0xffffffff is a whole day of ticks minus one: hour 23 of day 0, not hour 0.
	getGameTime(-1, svc);
	assert.equal(tokens.HOUR, "23");
	assert.equal(tokens.GAMEDAYS, "0");
});

test("JRN30-2: the chapter sentinel is all-ones, so both spellings ask for the current chapter", () => {
	const stored = [];
	const game = {
		journal: {
			addJournalEntry: (strRef, section, group) => stored.push({ strRef, section, group }),
			deleteJournalEntry: () => {},
		},
		getGlobal: (name, fallback) => (name === "CHAPTER" ? 3 : fallback),
	};
	// Both spellings of ieDword(-1) are the sentinel (GUIScript.cpp:5090).
	for (const chapter of [-1, 0xffffffff]) {
		setJournalEntry(game, 4242, 1, chapter);
	}
	assert.deepEqual(
		stored.map((s) => s.group),
		[3, 3],
		"both -1 and 0xffffffff substitute the CHAPTER global",
	);
	// An explicit chapter is passed through for the ieByte narrowing `addJournalEntry` owns.
	stored.length = 0;
	setJournalEntry(game, 4243, 1, 7);
	assert.equal(stored[0].group, 7);
	// A chapter above the byte range still narrows where upstream narrows, not before the sentinel test.
	stored.length = 0;
	setJournalEntry(game, 4244, 1, 0x1_0000_0007);
	assert.equal(stored[0].group, 0x1_0000_0007);
});
