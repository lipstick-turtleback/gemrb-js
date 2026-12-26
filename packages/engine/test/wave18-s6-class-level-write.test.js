// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-09 — FinishLevelUp's class-level write (W18-S6-09).
//
// iwd2/GUIREC.py:1475–1484 computes the base attack bonus inside `BABTable.GetValue(...)`, then
// writes the class level at :1484 — **outside** the BAB block. Upstream's failure mode for a
// TOHIT cell naming no shipped table is an uncaught AttributeError at :1477, which aborts the
// chain before :1487–1489 resets LevelDiff/LUClass; the port logs that (rule 12) and must still
// perform the class-level write, or a missing 2DA silently swallows the gained level while the
// level-up state is cleared.

import assert from "node:assert/strict";
import { test } from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { finishLevelUp } from "../src/GUIScripts/iwd2/GUIREC.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";

/** A 2DA stand-in: rows keyed by name, columns by name or index (the r1979 shape). */
function table(rows) {
	const names = Object.keys(rows);
	const cols = Object.keys(rows[names[0]] ?? {});
	return {
		getRowCount: () => names.length,
		getColumnCount: () => cols.length,
		getRowName: (i) => names[i] ?? null,
		getRowIndex: (name) => {
			const i = names.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		getColumnIndex: (name) => {
			const i = cols.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		queryField: (row, col) => {
			const key = typeof row === "number" ? (names[row] ?? row) : row;
			const cell = rows[key];
			if (cell === undefined) return "";
			const name = typeof col === "number" ? cols[col] : col;
			const value = (name !== undefined ? cell[name] : undefined) ?? cell[col];
			return value === undefined ? "" : value;
		},
		findTableValue: (col, value) => names.findIndex((n) => rows[n][col] === value),
	};
}

function installTables(classes) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) =>
			name === "classes"
				? classes
				: name === "clastext"
					? table({ FIGHTER: { CLASSID: 2 } })
					: table({}),
	});
	return getCommonTables();
}

/** The record sheet's level-up chain needs a selected PC, the LU dictionary and the two stat
 * accessors; every table it asks for comes back missing, which is exactly the arm under test. */
function fakeSvc({ baseLevel = 2, diff = 1 } = {}) {
	const writes = [];
	const varMap = new Map([
		["LUKit", 0],
		["LUClass", 0],
		["LevelDiff", diff],
	]);
	// SetupHP (LUCommon.py:430–447) writes through GemRB.SetPlayerStat's own law
	// (CharGenCommon.setPlayerStat → setCreatureStat), so the actor has to carry the two
	// stat sinks; `pcWrites` keeps them apart from the chain's own SetPlayerStat calls.
	const pcStats = new Map();
	const pcWrites = [];
	const pc = {
		name: "PC",
		getStat: (id) => pcStats.get(id) ?? 0,
		getBase: (id) => pcStats.get(id) ?? 0,
		setBase: (id, value) => pcWrites.push([id, value]),
		setBaseNoPCF: (id, value) => pcWrites.push([id, value]),
		createDerivedStats() {},
		getName: () => "PC",
	};
	const svc = {
		writes,
		pcWrites,
		pc,
		GameGetSelectedPCSingle: () => pc,
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		getVar: (name) => varMap.get(name) ?? null,
		GetPlayerStat: (who, stat, base = 0) => (base ? baseLevel : 0),
		getPlayerStat: (who, stat, base = 0) => (base ? baseLevel : 0),
		SetPlayerStat: (who, stat, value) => writes.push([stat, value]),
		LoadTable: () => null, // no raceflag, no class save table, and no BAB table
	};
	return svc;
}

test("W18-S6-09: a missing BAB table still writes the class level (GUIREC.py:1483–1484)", () => {
	installTables(table({ FIGHTER: { TOHIT: "nowhere", SAVE: "nowhere", CLASSID: 2 } }));
	const svc = fakeSvc({ baseLevel: 2, diff: 1 });
	finishLevelUp(svc);
	const classLevel = LEVELS[0]; // LUClass 0 → the barbarian-level stat, the chain's own index
	assert.deepEqual(
		svc.writes.filter(([stat]) => stat === classLevel),
		[[classLevel, 3]],
		`oldLevel 2 + LevelDiff 1 must land even when the TOHIT table is missing — got ${JSON.stringify(svc.writes)}`,
	);
	// the chain is cleared afterwards (:1487–1489), which is why losing the write loses the level
	assert.equal(svc.GetVar("LevelDiff"), 0);
	assert.equal(svc.GetVar("LUClass"), null);
});

test("W18-S6-09: with the BAB table present the write is the same one, once", () => {
	installTables(table({ FIGHTER: { TOHIT: "tohit", SAVE: "nowhere", CLASSID: 2 } }));
	const svc = fakeSvc({ baseLevel: 4, diff: 1 });
	const bab = table({ 4: { BASE_ATTACK: 4 }, 5: { BASE_ATTACK: 5 } });
	svc.LoadTable = (name) => (name === "tohit" ? bab : null);
	finishLevelUp(svc);
	const classLevel = LEVELS[0];
	const classWrites = svc.writes.filter(([stat]) => stat === classLevel);
	assert.deepEqual(classWrites, [[classLevel, 5]], "exactly one class-level write");
	// and the BAB itself moved by the table's own delta (new - old)
	assert.deepEqual(
		svc.writes.filter(([stat]) => stat === IE.IE_TOHIT),
		[[IE.IE_TOHIT, 5]],
		"currentBAB 4 (the base stat) + (5 - 4)",
	);
});
