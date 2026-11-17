// levelup.js against synthetic tables shaped like parse2da output — the
// LUCommon/CharGenEnd numeric law (THAC0 header-str(L), hpclass TABLE
// indirection, average-die max HP, strtgold roll×multiplier with the
// multiplier==0 closest-class guard). Real rows are proven by the
// chargen-real-disc test; these pin the arithmetic with exact values.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { goldForClass, hpTableName, maxHpAtLevel, thac0AtLevel } from "../src/levelup.js";

/** @returns {object} minimal parse2da-shaped table */
function table(name, columns, entries) {
	const rows = new Map(entries);
	return { name, version: 1, defaultValue: 0, columns, rows, rowNames: [...rows.keys()] };
}

// Real THAC0.2da shapes (demo-disc census, decisions.md 2026-11-10): headers
// "1".."40" resolved by exact column name; THIEF dips every 2 levels.
const thaco = table(
	"thaco",
	["1", "2", "3", "4", "5"],
	[
		["THIEF", ["20", "20", "19", "19", "18"]],
		["MAGE", ["20", "20", "20", "19", "19"]],
		["FIGHTER", ["20", "19", "18", "17", "16"]],
	],
);

const hpclass = table(
	"hpclass",
	["TABLE"],
	[
		["FIGHTER", ["HPWAR"]],
		["MAGE", ["HPWIZ"]],
		["MAGE_THIEF", ["*"]],
	],
);

const hpwar = table(
	"hpwar",
	["a", "b", "c"],
	[
		["0", ["10", "1", "0"]],
		["1", ["10", "1", "0"]],
		["2", ["10", "1", "0"]],
		["3", ["10", "1", "2"]], // level-4 die gains a +2 bonus
	],
);

const strtgold = table(
	"strtgold",
	["SIDES", "ROLLS", "MODIFIER", "MULTIPLIER"],
	[
		["FIGHTER", ["4", "5", "0", "10"]], // Roll(5,4,0)*10 → 20..50
		["MAGE", ["4", "1", "1", "10"]], // Roll(1,4,1)*10 → 20..50
		["MONK", ["4", "5", "0", "0"]], // multiplier 0 → closest FIGHTER
		["SORCERER", ["4", "1", "1", "0"]], // multiplier 0 → closest MAGE
	],
);

/** rng where every d4 lands on 3 (1+floor(0.5×4)) → Roll(5,4,0)=15, Roll(1,4,1)=4. */
const dice3 = () => 0.5;

test("hpTableName follows the hpclass TABLE column, '*' and misses are null", () => {
	assert.equal(hpTableName(hpclass, "FIGHTER"), "HPWAR");
	assert.equal(hpTableName(hpclass, "MAGE"), "HPWIZ");
	assert.equal(hpTableName(hpclass, "MAGE_THIEF"), null); // '*' → no table
	assert.equal(hpTableName(hpclass, "CLERIC"), null); // row absent
	assert.equal(hpTableName(null, "FIGHTER"), null);
});

test("thac0AtLevel reads header str(L) = row[L−1] (LUCommon.py:268, 2DAImporter.cpp:131)", () => {
	assert.equal(thac0AtLevel(thaco, "THIEF", 1), 20);
	assert.equal(thac0AtLevel(thaco, "THIEF", 4), 19);
	assert.equal(thac0AtLevel(thaco, "FIGHTER", 5), 16);
	assert.equal(thac0AtLevel(thaco, "MAGE", 2), 20);
	assert.equal(thac0AtLevel(thaco, "THIEF", 6), null); // past header "5"
	assert.equal(thac0AtLevel(thaco, "CLERIC", 1), null); // row absent
	assert.equal(thac0AtLevel(null, "THIEF", 1), null);
	assert.equal(thac0AtLevel(thaco, "THIEF", 0), null); // chargen level misses
});

test("maxHpAtLevel sums average dice, clamps to 1, nulls on short tables (LUCommon.py:431–447)", () => {
	assert.equal(maxHpAtLevel(hpwar, 1), 10);
	assert.equal(maxHpAtLevel(hpwar, 3), 30); // die 6× 10 → the demo's HPWAR rows
	assert.equal(maxHpAtLevel(hpwar, 4), 42); // +2 bonus on the level-4 die
	const zeroDie = table("z", ["a", "b", "c"], [["0", ["6", "0", "0"]]]);
	assert.equal(maxHpAtLevel(zeroDie, 1), 1); // min-1 floor per level
	assert.equal(maxHpAtLevel(zeroDie, 2), null); // table shorter than level
	assert.equal(maxHpAtLevel(hpwar, 0), null);
	assert.equal(maxHpAtLevel(null, 3), null);
});

test("goldForClass = Roll(ROLLS,SIDES,MODIFIER)×MULTIPLIER with the 0-guard (CharGenEnd.py:56–71)", () => {
	assert.equal(goldForClass(strtgold, "FIGHTER", dice3), 150); // (5×3)×10
	assert.equal(goldForClass(strtgold, "MAGE", dice3), 40); // (3+1)×10
	assert.equal(goldForClass(strtgold, "MONK", dice3), 150); // closest FIGHTER
	assert.equal(goldForClass(strtgold, "SORCERER", dice3), 40); // closest MAGE
	assert.equal(goldForClass(strtgold, "BARD", dice3), null); // row absent
	assert.equal(goldForClass(null, "FIGHTER", dice3), null);
});
