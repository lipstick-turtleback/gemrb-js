// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/stat-modifiers.md, the fatigue-to-luck limb. `RefreshPCStats` writes
// `Modified[IE_LUCK] += ResolveStatBonus(this, "luck")` (`Actor.cpp:3209`), i.e. the luck a
// tired party member loses comes out of `fatigmod.2da` through a three-column protocol:
// column 0 is the stat name, column 1 the sub-table's check column (−1 = look the actor's
// stat up by row name), column 2 the column to read from the matched sub-table row
// (`Interface.cpp:4177–4212`). The same routine reads `dstable` at `FXOpcodes.cpp:4864`.
// Every expectation below is computed from that protocol, not from the port.
import assert from "node:assert/strict";
import test from "node:test";
import { GameData } from "../../../packages/engine/src/core/GameData.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** A 2DA stand-in: rows keep their row NAME apart from column 0 (as a real 2DA does). */
const table = (rows) => {
	const cells = (i) => rows[i].cells;
	return {
		getRowCount: () => rows.length,
		getRowName: (i) => rows[i].name,
		queryField: (i, c) => cells(i)[c],
		queryFieldSigned: (i, c) => cells(i)[c] | 0,
		queryFieldUnsigned: (i, c) => cells(i)[c] >>> 0,
		getRowIndex: (name) => rows.findIndex((row) => row.name === name),
		findTableValue: (col, value) =>
			rows.findIndex((row) => cells(rows.indexOf(row))[col] === value),
	};
};

const actor = (luck) => ({ getSafeStat: (stat) => (stat === IE.IE_LUCK ? luck : 0) });

/** Call the real method with `loadTable` replaced by a name→table map. */
const resolve = (tables, flags = 0, value = 0) =>
	GameData.prototype.resolveStatBonus.call(
		{ services: {}, loadTable: (name, _silent) => tables[name] ?? null },
		actor(100),
		"luck",
		flags,
		value,
	);

test("a fatigmod-shaped master table sums its sub-table bonuses (:4177–4212)", () => {
	const tables = {
		luck: table([
			{ name: "LuckModExhausted", cells: ["LUCK", -1, 0] },
			{ name: "LuckModTired", cells: ["LUCK", -1, 1] },
		]),
		// keyed by the actor's LUCK value, which is 100 in this fixture
		LuckModExhausted: table([{ name: "100", cells: [-2] }]),
		LuckModTired: table([{ name: "100", cells: [-3, -1] }]),
	};
	// row 0 reads column 0 of its sub-table (−2); row 1 reads column 1 (−1)
	assert.equal(resolve(tables), -3);
});

test("the actor's stat is re-read for every row unless flags & 1 (:4194–4196)", () => {
	const tables = {
		luck: table([{ name: "ByLuck", cells: ["LUCK", -1, 0] }]),
		ByLuck: table([
			{ name: "100", cells: [-2] },
			{ name: "50", cells: [7] },
		]),
	};
	assert.equal(resolve(tables, 0, 50), -2, "flags 0: the actor's 100 wins over the passed 50");
	// flags 1 keeps the caller's value, so the 50 row is the one matched
	assert.equal(resolve(tables, 1, 50), 7);
});

test("a check column of 0 or more matches by value, not by row name (:4201–4206)", () => {
	const tables = {
		luck: table([{ name: "ByColumn", cells: ["LUCK", 0, 1] }]),
		// findTableValue(0, 100, 0) finds the row whose column 0 is 100
		ByColumn: table([
			{ name: "first", cells: [1, 11] },
			{ name: "second", cells: [100, 4] },
		]),
	};
	assert.equal(resolve(tables), 4, "reads column 1 of the matched row");
});

test("a missing master table answers 0, a missing sub-table is skipped (:4180–4198)", () => {
	assert.equal(resolve({}), 0);
	const tables = {
		luck: table([
			{ name: "Gone", cells: ["LUCK", -1, 0] },
			{ name: "Here", cells: ["LUCK", -1, 0] },
		]),
		Here: table([{ name: "100", cells: [5] }]),
	};
	assert.equal(resolve(tables), 5, "the absent sub-table contributes nothing");
});
