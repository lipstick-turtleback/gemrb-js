// SPDX-License-Identifier: GPL-2.0-or-later
// r2184 — three CharGen.js laws read against the oracle:
//   PRG-4 starting gold rolls through Interface::Roll's guards (Interface.cpp:2250–2265);
//   PRG-2 GetNextLevelFromExp bounds by GetColumnCount() — row 0 (LUCommon.py:255);
//   PRG-1 classcount is clskills.2da's row count (Actor.cpp:1683).
import assert from "node:assert/strict";
import test from "node:test";
import { getLevelFromExp, initActorTables, startingGold } from "../src/core/CharGen.js";

function table(rows) {
	const names = Object.keys(rows);
	return {
		getRowCount: () => names.length,
		getRowName: (i) => names[i] ?? "",
		getRowIndex: (name) => names.indexOf(name),
		getColumnCount: (row = 0) => rows[names[row]]?.length ?? 0,
		queryFieldSigned: (row, col) => {
			const r = rows[typeof row === "number" ? names[row] : row];
			if (!r) return 0;
			return typeof col === "number" ? (r[col] ?? 0) : (r[col] ?? 0);
		},
		queryField: (row, col) => {
			const r = rows[typeof row === "number" ? names[row] : row];
			return String(r?.[col] ?? "*");
		},
		queryFieldUnsigned: (row, col) => {
			const r = rows[typeof row === "number" ? names[row] : row];
			return r?.[col] ?? 0;
		},
	};
}

test("PRG-4: starting gold rolls through Interface::Roll, so >100 dice take the average", () => {
	const strtgold = table({ FIGHTER: { MULTIPLIER: 2, ROLLS: 101, SIDES: 6, MODIFIER: 5 } });
	const gameData = { loadTable: (ref) => (ref === "strtgold" ? strtgold : null) };
	const actor = { getBase: () => 2 };
	// Interface.cpp:2259 — 5 + 101*6/2 = 308, ×2.
	assert.equal(startingGold(actor, gameData, { id2ClassName: { 2: "FIGHTER" } }), 616);
});

test("PRG-4: zero sides return the bonus untouched (Interface.cpp:2253–2256)", () => {
	const strtgold = table({ FIGHTER: { MULTIPLIER: 3, ROLLS: 2, SIDES: 0, MODIFIER: 7 } });
	const gameData = { loadTable: (ref) => (ref === "strtgold" ? strtgold : null) };
	assert.equal(
		startingGold({ getBase: () => 2 }, gameData, { id2ClassName: { 2: "FIGHTER" } }),
		21,
	);
});

test("PRG-2: a ragged xplevel row is bounded by row 0's width (LUCommon.py:255–260)", () => {
	// Row 0 has 4 columns (levels 1–3 thresholds); the MAGE row carries an extra column.
	const xplevel = table({ FIGHTER: [0, 0, 2000, 4000], MAGE: [0, 0, 2500, 5000, 10000] });
	const gameData = { loadTable: (ref) => (ref === "xplevel" ? xplevel : null) };
	assert.equal(getLevelFromExp(gameData, "MAGE", 20000), 4, "the cap is row 0's 4, not MAGE's 5");
	assert.equal(getLevelFromExp(gameData, "MAGE", 3000), 3);
});

test("PRG-1: classcount follows clskills.2da's rows, not classes.2da's (Actor.cpp:1683)", () => {
	const clskills = table({ A: {}, B: {}, C: {}, D: {} });
	const classes = table({ MAGE: { ID: 1 }, FIGHTER: { ID: 2 } });
	const clastext = table({ MAGE: { CLASSID: 1 }, FIGHTER: { CLASSID: 2 } });
	const tables = { clskills, classes, clastext };
	const gameData = {
		loadTable: (ref) => tables[ref] ?? null,
		hasFeature: () => false,
		svc: () => ({ hasFeature: () => false }),
	};
	const out = initActorTables(gameData);
	assert.equal(out.classcount, 4);
	assert.equal(out.className2ID.MAGE, 1);
	assert.equal(out.className2ID.FIGHTER, 2);
});
