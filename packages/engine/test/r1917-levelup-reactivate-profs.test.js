// r1917 — `ReactivateBaseClass`'s proficiency restore (LevelUp.py:529–550), the half r1895 left
// out because its harness had an empty weapprof. Three family branches live in six lines:
//   :531–534  ProfsTableOffset = 8 on IsBG2OrEE, 0 otherwise
//   :537–538  IsBG1 shifts the stat id by IE_PROFICIENCYBASTARDSWORD
//   :545–548  IsBG2OrEE applies a "Proficiency" effect; everyone else writes the base stat
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { reactivateBaseClass } from "../src/core/LevelUp.js";

/** A 2DA stand-in over plain arrays. */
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
 * 10 weapprof rows with stat ids 100..109, and an actor whose stats carry a "former" rank of 3
 * with a current rank of 0 (`(3 << 3) | 0`), so every visited row wants restoring.
 */
function harness({ statValue = 0x18, rows = 10 } = {}) {
	const weapprofRows = Array.from({ length: rows }, (_, i) => [100 + i]);
	const seen = [];
	const setBase = [];
	const applied = [];
	const actor = {
		getStat: (stat) => {
			seen.push(stat);
			return statValue;
		},
		getBase: () => 20,
		setBase: (stat, value) => setBase.push([stat, value]),
		setBaseNoPCF: () => {},
		spellbook: { getMemorizableSpellsCount: () => 0, setMemorizableSpellsCount: () => {} },
		ToHit: { SetBase: () => {} },
	};
	const gameData = {
		loadTable: (name) => {
			if (name === "weapprof") return twoDa(weapprofRows);
			if (name === "thac0") return twoDa(Array.from({ length: 20 }, () => [20]));
			if (name === "classes") return { queryField: (_r, col) => (col === "SAVE" ? "save" : "*") };
			if (name === "save") return twoDa(Array.from({ length: 20 }, () => [20]));
			if (name === "clskills") return { queryField: () => "*" };
			return null;
		},
	};
	// The engine also reads IE_CLASS and the five saves through the same actor; the prof rows are
	// the ids at or above the fixture's first stat (100), BG1-shifted or not.
	// IE_CLASS (232) and the saves go through the same actor; keep only the ids the weapprof
	// fixture can produce, shifted or not.
	const profIds = new Set([
		...weapprofRows.map(([id]) => id),
		...weapprofRows.map(([id]) => id + IE.IE_PROFICIENCYBASTARDSWORD),
	]);
	const profSeen = () => seen.filter((stat) => profIds.has(stat));
	const profWrites = () => setBase.filter(([stat]) => profIds.has(stat));
	return { actor, gameData, profSeen, profWrites, applied };
}

const BASE = { name: "FIGHTER", level: 9 };

test("IsBG2OrEE starts at row 8; everyone else starts at row 0 (:531–534)", () => {
	const ee = harness();
	reactivateBaseClass(ee.actor, ee.gameData, null, BASE, {
		isBG2OrEE: true,
		applyNamedEffect: () => {},
	});
	assert.deepEqual(ee.profSeen(), [108, 109], "only the last two of ten rows are visited");

	const other = harness();
	reactivateBaseClass(other.actor, other.gameData, null, BASE, { isBG2OrEE: false });
	assert.equal(other.profSeen().length, 10, "all ten rows are visited");
	assert.equal(other.profSeen()[0], 100, "starting at row 0");
});

test("IsBG1 shifts the stat id by IE_PROFICIENCYBASTARDSWORD (:537–538)", () => {
	const h = harness();
	reactivateBaseClass(h.actor, h.gameData, null, BASE, {
		isBG2OrEE: true,
		isBG1: true,
		applyNamedEffect: () => {},
	});
	assert.deepEqual(
		h.profSeen(),
		[108 + IE.IE_PROFICIENCYBASTARDSWORD, 109 + IE.IE_PROFICIENCYBASTARDSWORD],
		"the BG1 shift applies to every visited row",
	);
});

test("IsBG2OrEE applies a Proficiency effect; the rest write the base stat (:545–548)", () => {
	const ee = harness();
	const applied = [];
	reactivateBaseClass(ee.actor, ee.gameData, null, BASE, {
		isBG2OrEE: true,
		applyNamedEffect: (...args) => applied.push(args),
	});
	assert.deepEqual(
		applied,
		[
			[ee.actor, "Proficiency", (3 << 3) | 3, 108],
			[ee.actor, "Proficiency", (3 << 3) | 3, 109],
		],
		"the restored value is (former << 3) | former",
	);
	assert.deepEqual(ee.profWrites(), [], "no base write on the effect path");

	const other = harness();
	reactivateBaseClass(other.actor, other.gameData, null, BASE, { isBG2OrEE: false });
	assert.deepEqual(other.profWrites(), [
		[100, (3 << 3) | 3],
		[101, (3 << 3) | 3],
		[102, (3 << 3) | 3],
		[103, (3 << 3) | 3],
		[104, (3 << 3) | 3],
		[105, (3 << 3) | 3],
		[106, (3 << 3) | 3],
		[107, (3 << 3) | 3],
		[108, (3 << 3) | 3],
		[109, (3 << 3) | 3],
	]);
});

test("no restore when the current rank already matches the former one (:539–542)", () => {
	const h = harness({ statValue: (3 << 3) | 3 });
	reactivateBaseClass(h.actor, h.gameData, null, BASE, {
		isBG2OrEE: true,
		applyNamedEffect: () => {
			throw new Error("nothing to restore");
		},
	});
	assert.deepEqual(h.profWrites(), []);
});
