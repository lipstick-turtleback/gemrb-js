// Round 297: GetBonusSpells (GameData.cpp:896–933) — the cleric/druid WIS bonus
// priest slots per spell level (mxsplwis.2da, injectable seam). ability 0 / no
// table → the 9-zero NoBonus; else the row for the ability score. The BonusSpells
// application (Spellbook.cpp:660) needs the slot model — a follow-up.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, getBonusSpells } from "@grb/sim";

const NO_BONUS = [0, 0, 0, 0, 0, 0, 0, 0, 0];

test("ability 0 returns the 9-zero NoBonus", () => {
	const g = new Game({ rng: () => 0.5 });
	g.mxsplWis = { 18: [1, 1, 0, 0, 0, 0, 0, 0, 0] };
	assert.deepEqual(getBonusSpells(0, g), NO_BONUS);
});

test("no table returns the 9-zero NoBonus", () => {
	const g = new Game({ rng: () => 0.5 });
	assert.deepEqual(getBonusSpells(18, g), NO_BONUS);
});

test("reads the bonus row for the ability score", () => {
	const g = new Game({ rng: () => 0.5 });
	g.mxsplWis = {
		13: [1, 0, 0, 0, 0, 0, 0, 0, 0],
		18: [1, 1, 1, 1, 1, 1, 1, 1, 1],
	};
	assert.deepEqual(getBonusSpells(13, g), [1, 0, 0, 0, 0, 0, 0, 0, 0]);
	assert.deepEqual(getBonusSpells(18, g), [1, 1, 1, 1, 1, 1, 1, 1, 1]);
});

test("an ability score with no row returns NoBonus", () => {
	const g = new Game({ rng: () => 0.5 });
	g.mxsplWis = { 18: [1, 1, 0, 0, 0, 0, 0, 0, 0] };
	assert.deepEqual(getBonusSpells(10, g), NO_BONUS);
});
