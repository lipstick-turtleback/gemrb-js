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
