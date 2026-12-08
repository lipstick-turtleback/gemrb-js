// SPDX-License-Identifier: GPL-2.0-or-later
// class2kits (Actor.cpp:1689–1761, 2113–2131), GetIWD2KitIndex (623–652), GetClab (714–731)
import assert from "node:assert/strict";
import test from "node:test";
import { buildClass2Kits, getClabForKitRow, getIWD2KitIndex } from "../src/core/CharGen.js";
import { Table } from "../src/core/Table.js";

const tables = {
	clskills: new Table("2DA V1.0\n*\nABILITIES\nMAGE CLABMA01\nFIGHTER CLABFI01\nTHIEF CLABTH01"),
	kitlist: new Table(
		"2DA V1.0\n*\nROWNAME CLASS UNUSABLE ABILITIES\n0 BASE 1 0 CLABMA01\n1 BERSERKER 1 0x40000000 CLABFI02\n2 KENSAI 1 0x00004000 CLABFI03\n3 TRICKSTER 2 0x00000020 CLABTH02",
	),
};
const gameData = { loadTable: (name) => tables[name] ?? null };

test("class2kits: clskills rows give class clab/name, kitlist rows give kits", () => {
	const c = buildClass2Kits(gameData);
	assert.equal(c[1].clab, "CLABFI01");
	assert.equal(c[1].className, "FIGHTER");
	assert.equal(c[0].clab, "CLABMA01");
	assert.deepEqual(c[1].indices, [0, 1, 2]);
	assert.deepEqual(c[1].ids, [0, 0x40000000, 0x4000]);
	assert.deepEqual(c[1].kitNames, ["BASE", "BERSERKER", "KENSAI"]);
	assert.deepEqual(c[2].clabs.slice(-1), ["CLABTH02"]);
});

test("GetIWD2KitIndex resolves kit bits to the kitlist row; GetClab maps back", () => {
	const c = buildClass2Kits(gameData);
	assert.equal(getIWD2KitIndex(c, 0x40000000, 1), 1);
	assert.equal(getIWD2KitIndex(c, 0x00000020, 0), 3, "no baseclass: infer from all classes");
	assert.equal(getIWD2KitIndex(c, 0x40000000, 2, true), -1, "strict wrong class -> npos");
	assert.equal(getIWD2KitIndex(c, 0, 1), -1);
	assert.deepEqual(getClabForKitRow(c, 1), { clab: "CLABFI02", kitclass: 1 });
	assert.deepEqual(getClabForKitRow(c, 99), { clab: "", kitclass: 0 });
});

test("GetNextLevelExp reads xplevel.2da by class and level (LUCommon.py:15–25)", async () => {
	const { getNextLevelExp } = await import("../src/core/CharGen.js");
	const gd = { loadTable: () => new Table("2DA V1.0\n0\n1 2 3\nFIGHTER 2000 4000 8000") };
	assert.equal(getNextLevelExp(gd, "FIGHTER", 1), 4000);
	assert.equal(getNextLevelExp(gd, "FIGHTER", 3), 0, "past the table");
	assert.equal(getNextLevelExp(gd, "NOPE", 1), 0);
});

test("getClassProgress splits XP across the classes of a multiclass row", async () => {
	const { getClassProgress } = await import("../src/core/CharGen.js");
	const gd = {
		loadTable: () => new Table("2DA V1.0\n0\n1 2 3\nFIGHTER 2000 4000 8000\nDRUID 1500 3000 6000"),
	};
	const p = getClassProgress(gd, "FIGHTER_DRUID", [1, 2, 0], 1000);
	assert.deepEqual(p, [
		{ name: "FIGHTER", level: 1, xp: 500, next: 4000 },
		{ name: "DRUID", level: 2, xp: 500, next: 6000 },
	]);
});

test("getNextLevelFromExp returns the level the XP qualifies for (LUCommon.py:250–260)", async () => {
	const { getNextLevelFromExp } = await import("../src/core/LevelUp.js");
	const gd = { loadTable: () => new Table("2DA V1.0\n0\n1 2 3 4\nFIGHTER 0 2000 4000 8000") };
	assert.equal(getNextLevelFromExp(gd, "FIGHTER", 1500), 1, "below the level-2 threshold");
	assert.equal(getNextLevelFromExp(gd, "FIGHTER", 2000), 2, "reached the level-2 threshold");
	assert.equal(getNextLevelFromExp(gd, "FIGHTER", 4000), 3);
	assert.equal(getNextLevelFromExp(gd, "FIGHTER", 99999), 4, "capped at the table width");
	// LUCommon.py:250–260 — an unknown class row falls through to the table cap
	assert.equal(getNextLevelFromExp(gd, "NOPE", 5), 4, "unknown class → table cap (row 0 columns)");
});
