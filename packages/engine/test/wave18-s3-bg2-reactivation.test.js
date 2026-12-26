// W18-S3-02 (Wave-18 S3-02) — `ReactivateBaseClass` asks `GameCheck.IsBG2OrEE()` unconditionally upstream
// (LevelUp.py:532–533 for the weapprof offset, :545–548 for ApplyEffect vs SetPlayerStat), and
// `IsBG2OrEE` is bg2|bg2ee (GameCheck.py:39–40) while `IsBG1` is exactly bg1 (:30–31), so the
// two families are disjoint. The port used to read `opts.isBG2OrEE === true`, which turned an
// absent flag into "this is BG1": a BG2 dual-class reactivation walked the eight bg1-only
// weapprof rows and wrote the restored ranks with `setBase` instead of `ApplyEffect`.
//
// The law pinned here: a boolean flag wins; a caller that reports BG1 has answered the question
// too; anything else is NOT BG1 — the proficiency limb is refused with an ERROR and the
// game-independent limbs (THAC0, saves, spell slots) still run.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	removeLogWriter,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { reactivateBaseClass } from "../src/core/LevelUp.js";

// Logging.cpp:28–36 — a main Logger must exist before a writer receives anything.
toggleLogging(true);
const lines = [];
const writer = {
	writeLogMessage(msg) {
		if (msg.owner === "LevelUp") lines.push([msg.level, msg.message]);
	},
	flush() {},
};
addLogWriter(writer);
const taken = () => lines.splice(0, lines.length);

/** A 2DA stand-in over plain arrays (both index and name lookups answer). */
function twoDa(rows) {
	return {
		getRowCount: () => rows.length,
		getRowIndex: (name) => Number(name) - 1 || 0,
		getColumnIndex: (name) => Number(name) - 1,
		queryField: (row, col) => rows[row]?.[col] ?? 0,
		queryFieldSigned: (row, col) => rows[row]?.[col] ?? 0,
		getRowName: (row) => String(row),
	};
}

/**
 * Ten weapprof rows with stat ids 100..109, an actor whose every proficiency carries a former
 * rank of 3 over a current rank of 0 (`0x18`), and a THAC0/save table that beats the actor so
 * the game-independent limbs are observable.
 */
function harness() {
	const weapprofRows = Array.from({ length: 10 }, (_, i) => [100 + i]);
	const seen = [];
	const setBase = [];
	const applied = [];
	const toHit = [];
	const actor = {
		getStat: (stat) => {
			seen.push(stat);
			return 0x18; // (3 << 3) | 0 — restore to (3 << 3) | 3
		},
		getBase: () => 20,
		setBase: (stat, value) => setBase.push([stat, value]),
		setBaseNoPCF: () => {},
		spellbook: {},
		ToHit: { SetBase: (value) => toHit.push(value) },
	};
	const gameData = {
		loadTable: (name) => {
			if (name === "weapprof") return twoDa(weapprofRows);
			// The THAC0 row is `Classes[1]-1` (the old class's CLASSID minus one, LevelUp.py:552),
			// the saves are looked up by column.
			if (name === "thac0") return { getRowCount: () => 20, queryFieldSigned: () => 15 };
			if (name === "classes") return { queryField: (_row, col) => (col === "SAVE" ? "save" : "*") };
			if (name === "save") return { queryFieldSigned: () => 18 };
			if (name === "clskills") return { queryField: () => "*" };
			return null;
		},
	};
	const profIds = new Set([
		...weapprofRows.map(([id]) => id),
		...weapprofRows.map(([id]) => id + IE.IE_PROFICIENCYBASTARDSWORD),
	]);
	return {
		actor,
		gameData,
		// FIGHTER is CLASSID 2 in clastext.2da, so ReactivateBaseClass's THAC0 read is row 1
		// (LevelUp.py:552 — `Classes[1]-1`, LVL34-1).
		tables: { className2ID: { FIGHTER: 2 } },
		applied,
		toHit,
		profSeen: () => seen.filter((stat) => profIds.has(stat)),
		profWrites: () => setBase.filter(([stat]) => profIds.has(stat)),
		saveWrites: () =>
			setBase.filter(([stat]) => stat >= IE.IE_SAVEVSDEATH && stat <= IE.IE_SAVEVSDEATH + 4),
	};
}

const BASE = { name: "FIGHTER", level: 9 };
const refusal = () => lines.find(([level]) => level === LogLevel.ERROR);

test("BG2 restores through ApplyEffect from row 8 and never writes the base stat", () => {
	taken();
	const h = harness();
	reactivateBaseClass(h.actor, h.gameData, h.tables, BASE, {
		isBG2OrEE: true, // GameCheck.IsBG2OrEE() (GameCheck.py:39–40)
		applyNamedEffect: (...args) => h.applied.push(args),
	});
	assert.deepEqual(h.profSeen(), [108, 109], "LevelUp.py:532–533 skips the 8 bg1 rows");
	assert.deepEqual(
		h.applied,
		[
			[h.actor, "Proficiency", (3 << 3) | 3, 108],
			[h.actor, "Proficiency", (3 << 3) | 3, 109],
		],
		"LevelUp.py:545–548 applies a Proficiency effect",
	);
	assert.deepEqual(h.profWrites(), [], "no SetPlayerStat on the effect arm");
	assert.equal(refusal(), undefined, "a supplied answer is no refusal");
});

test("a caller that reports BG1 has answered it: rows from 0, setBase, the BG1 shift", () => {
	taken();
	const h = harness();
	reactivateBaseClass(h.actor, h.gameData, h.tables, BASE, {
		isBG1: true, // GameCheck.IsBG1() (GameCheck.py:30–31); disjoint from IsBG2OrEE
	});
	assert.deepEqual(
		h.profSeen(),
		Array.from({ length: 10 }, (_, i) => 100 + i + IE.IE_PROFICIENCYBASTARDSWORD),
		"LevelUp.py:535–538 walks every row and shifts the BG1 stat id",
	);
	assert.equal(h.profWrites().length, 10, "the BG1 arm writes the base stat (:547–548)");
	assert.deepEqual(h.applied, [], "no ApplyEffect on the BG1 arm");
	assert.equal(refusal(), undefined, "BG1 is a real answer, not a refusal");
});

test("an absent flag is not BG1: the proficiency limb refuses and logs, the rest still runs", () => {
	taken();
	const h = harness();
	const result = reactivateBaseClass(h.actor, h.gameData, h.tables, BASE, {
		applyNamedEffect: () => assert.fail("no mechanism may run on a guess"),
	});
	assert.deepEqual(result, BASE, "the reactivation itself still reports the restored class");
	assert.deepEqual(h.profSeen(), [], "no weapprof row is visited");
	assert.deepEqual(h.profWrites(), [], "neither setBase nor ApplyEffect writes a rank");
	assert.deepEqual(h.applied, []);
	const logged = refusal();
	assert.ok(logged, "the refusal is logged (rule 12), not silent");
	assert.match(logged[1], /IsBG2OrEE/, "the line names the answer it is missing");
	// LevelUp.py:552–567 are game-independent and still run.
	assert.deepEqual(h.toHit, [15], "the better THAC0 is still applied (:552–557)");
	assert.deepEqual(
		h.saveWrites(),
		[0, 1, 2, 3, 4].map((i) => [IE.IE_SAVEVSDEATH + i, 18]),
		"each better save is still applied (:559–567)",
	);
});

test("an explicit false stays the BG1 proficiency arm", () => {
	taken();
	const h = harness();
	reactivateBaseClass(h.actor, h.gameData, h.tables, BASE, { isBG2OrEE: false });
	assert.equal(h.profSeen()[0], 100, "row 0 without the BG1 shift");
	assert.equal(h.profWrites().length, 10);
	assert.equal(refusal(), undefined);
});

test.after(() => removeLogWriter(writer));
