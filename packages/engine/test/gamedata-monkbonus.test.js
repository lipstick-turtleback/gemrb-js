// Synthetic pin for GameData::GetMonkBonus (GameData.cpp): level 0 (not a monk) -> 0;
// missing monkbon table -> 0 (and latched ignore).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameData } from "../src/core/GameData.js";

test("GetMonkBonus: level 0 -> 0", () => {
	const ctx = { loadTable: () => ({}) };
	assert.equal(GameData.prototype.getMonkBonus.call(ctx, 1, 0, {}), 0);
});

test("GetMonkBonus: missing monkbon table -> 0 + latch", () => {
	const ctx = { loadTable: () => null };
	assert.equal(GameData.prototype.getMonkBonus.call(ctx, 1, 5, {}), 0);
	assert.equal(ctx._ignoreMonkBonus, true);
	assert.equal(GameData.prototype.getMonkBonus.call(ctx, 1, 5, {}), 0);
});

test("GetMonkBonus: APR divides by the kit's or the class's UNARMED_DIVISOR (KIT-1), capped at 6 (GameData.cpp:837–849)", async () => {
	const { Table } = await import("../src/core/Table.js");
	const tables = {
		monkbon: new Table("2DA V1.0\n0\nL1 L2 L3\nAPR 9 9 9\nAC 1 2 3\n"),
		clswpbon: new Table("2DA V1.0\n0\nUNARMED_DIVISOR\nMONK 3\nSUNSOUL 1\nFIGHTER 0\n"),
	};
	const ctx = { loadTable: (ref) => tables[ref] };
	const actor = (cls, kit) => ({
		getActiveClass: () => 0,
		getClassName: () => cls,
		getBase: () => 0,
		getKitName: () => kit,
	});
	const monk = (level, kit = "NONE") =>
		GameData.prototype.getMonkBonus.call(ctx, 0, level, actor("MONK", kit));
	assert.equal(monk(8), 2);
	assert.equal(monk(5, "SUNSOUL"), 5, "the kit's divisor replaces the class's");
	assert.equal(monk(40), 6, "capped at six attacks");
	assert.equal(GameData.prototype.getMonkBonus.call(ctx, 0, 5, actor("FIGHTER", "NONE")), 0);
	// other bonus types: level-1 column, the last column extended (:851–855)
	assert.equal(GameData.prototype.getMonkBonus.call(ctx, 1, 2, null), 2);
	assert.equal(GameData.prototype.getMonkBonus.call(ctx, 1, 20, null), 3);
	assert.equal(ctx._monkBonCols, 3, "the column count is read once");
});
