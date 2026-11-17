// RefreshPCStats lore limb (Actor.cpp:3108): Modified[LORE] += loreBonus(INT) +
// loreBonus(WIS); GetLoreBonus (Interface.cpp:4022) reads lorebon.2da column 0.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parse2da } from "@grb/core";
import { loreBonus, loreModTables, refreshActorEffects, STAT, StatTable } from "@grb/sim";

// lorebon.2da rows are contiguous ability scores 0..25 (readAbilityTable reads
// file order into a flat column-0 array). Build it with sentinels at 10/18.
const loreRows = Array.from({ length: 26 }, (_, i) => {
	const v = i === 10 ? 5 : i === 18 ? 20 : i === 25 ? 30 : 0;
	return `${i}\t${v}`;
}).join("\n");
const LOREBON = parse2da(`2DA V1.0\n0\n\tLORE\n${loreRows}`, "lorebon");

test("loreBonus reads column 0 by ability score; other columns sentinel", () => {
	const tables = loreModTables(LOREBON, 25);
	assert.equal(loreBonus(tables, 0, 10), 5);
	assert.equal(loreBonus(tables, 0, 18), 20);
	assert.equal(loreBonus(tables, 0, 0), 0);
	assert.equal(loreBonus(tables, 1, 10), -9999, "non-zero column sentinel");
});

test("refreshActorEffects adds INT+WIS lore bonuses to a PC's LORE", () => {
	const game = { gameTime: 0, time: { ticksPerSec: 15 }, loreMod: loreModTables(LOREBON, 25) };
	const pc = { isPC: true, hp: 10, hpMax: 10 };
	pc.stats = new StatTable();
	pc.stats.setBase(STAT.INT, 18); // lore 20
	pc.stats.setBase(STAT.WIS, 10); // lore 5
	pc.stats.setBase(STAT.LORE, 0);
	refreshActorEffects(pc, game);
	assert.equal(pc.stats.getStat(STAT.LORE), 25, "20 (INT) + 5 (WIS)");
});

test("refreshActorEffects skips the lore limb for non-PC actors", () => {
	const game = { gameTime: 0, time: { ticksPerSec: 15 }, loreMod: loreModTables(LOREBON, 25) };
	const mob = { isPC: false, hp: 10, hpMax: 10 };
	mob.stats = new StatTable();
	mob.stats.setBase(STAT.INT, 18);
	mob.stats.setBase(STAT.LORE, 0);
	refreshActorEffects(mob, game);
	assert.equal(mob.stats.getStat(STAT.LORE), 0, "non-PC gets no RefreshPCStats");
});
