// Batch 72 — GameData small table lookups (round 539).
// Pins GetRacialTHAC0Bonus/HasInfravision/GetSpellAbilityDie/GetTrapSaveBonus/
// GetTrapLimit/GetSummoningLimit/GetDifficultyMod/GetVBData
// (GameData.cpp:466–552,1003–1046).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, GameData, GFFlags, IE, Scriptable, ScriptableType, Table } from "../src/index.js";

const gdWith = (tables, services = {}) =>
	new GameData({ loadTable: (name) => tables[name] ?? null, ...services });

const racethac = new Table("2DA V1.0\n0\nELF HUMAN\n98 2 1\n100 3 0");
const racedata = new Table("2DA V1.0\n0\nHASINFRA\nELF 3\nHUMAN 2\nDROW 1");
const clssplab = new Table("2DA V1.0\n0\nDIE0 DIE1\nR0 4 5\nR1 6 7\nR2 8 9");
const trapsave = new Table("2DA V1.0\n0\nC1 C2\nR0 1 2\nR1 3 4");
const traplimt = new Table("2DA V1.0\n0\nLIMIT\nBERSERKER 3\nFIGHTER 5");
const summlimt = new Table("2DA V1.0\n2\nCOL0\nR0 4\nR1 8");
const difflvls = new Table("2DA V1.0\n0\nEASY NORMAL CORE\nR0 10 20 30");
const vcdetail = new Table("2DA V1.0\n0\nVALUE\nROW1 42");

test("GetRacialTHAC0Bonus: racethac lookup + missing-table latch (GameData.cpp:466–481)", () => {
	const gd = gdWith({ racethac });
	assert.equal(gd.getRacialTHAC0Bonus(98, "ELF"), 2);
	assert.equal(gd.getRacialTHAC0Bonus(100, "HUMAN"), 0);
	const empty = gdWith({});
	assert.equal(empty.getRacialTHAC0Bonus(98, "ELF"), 0);
	empty.tables.set("racethac", racethac); // late arrival stays ignored
	assert.equal(empty.getRacialTHAC0Bonus(98, "ELF"), 0, "static ignore latch");
});

test("HasInfravision: racedata HASINFRA bit 0 (GameData.cpp:483–489)", () => {
	const gd = gdWith({ racedata });
	assert.equal(gd.hasInfravision("ELF"), true, "3 & 1");
	assert.equal(gd.hasInfravision("HUMAN"), false, "2 & 1 == 0");
	assert.equal(gd.hasInfravision("DROW"), true);
	assert.equal(gdWith({}).hasInfravision("ELF"), false, "no table");
});

test("GetSpellAbilityDie: clssplab by active class, d6 default (GameData.cpp:491–501)", () => {
	const gd = gdWith({ clssplab });
	const a = new Actor();
	a.Modified[IE.IE_CLASS] = 2;
	assert.equal(gd.getSpellAbilityDie(a, 1), 9, "row 2, col 1");
	a.Modified[IE.IE_CLASS] = 0;
	a.BaseStats[IE.IE_CLASS] = 1;
	assert.equal(gd.getSpellAbilityDie(a, 0), 6, "Modified 0 falls back to BaseStats");
	a.Modified[IE.IE_CLASS] = 99;
	assert.equal(gd.getSpellAbilityDie(a, 0), 4, "class >= rowCount → row 0");
	assert.equal(gdWith({}).getSpellAbilityDie(a, 0), 6, "no table → d6");
	const svc = gdWith({ clssplab }, { getActiveClass: () => 1 });
	assert.equal(svc.getSpellAbilityDie(a, 1), 7, "service override");
});

test("GetTrapSaveBonus: 3ed gate + trapsave lookup (GameData.cpp:503–510)", () => {
	const is3ed = (f) => f === GFFlags.RULES_3ED;
	assert.equal(gdWith({ trapsave }).getTrapSaveBonus(2, 2), 0, "non-3ed always 0");
	const gd = gdWith({ trapsave }, { hasFeature: is3ed });
	assert.equal(gd.getTrapSaveBonus(2, 2), 4, "row level-1, col cls-1");
	assert.equal(gdWith({}, { hasFeature: is3ed }).getTrapSaveBonus(1, 1), 0, "no table");
});

test("GetTrapLimit: kit/class row names, 6 default (GameData.cpp:512–531)", () => {
	const class2kits = [{ ids: [0x8000], kitNames: ["BERSERKER"], className: "FIGHTER" }];
	class2kits[1] = { className: "FIGHTER" };
	const gd = gdWith({ traplimt });
	const kitActor = new Actor({ class2kits });
	kitActor.setBase(IE.IE_KIT, 0x8000);
	assert.equal(gd.getTrapLimit(kitActor), 3, "kit name row");
	const baseActor = new Actor({ class2kits });
	baseActor.setBase(IE.IE_KIT, 0x4000); // KIT_BASECLASS
	baseActor.Modified[IE.IE_CLASS] = 1;
	assert.equal(gd.getTrapLimit(baseActor), 5, "class name row");
	assert.equal(gd.getTrapLimit(new Scriptable(ScriptableType.ST_DOOR)), 6, "non-actor");
	assert.equal(gdWith({}).getTrapLimit(kitActor), 6, "no table (EE ships 0 default)");
});

test("GetSummoningLimit: summlimt by sex (GameData.cpp:533–552)", () => {
	const gd = gdWith({ summlimt });
	assert.equal(gd.getSummoningLimit(IE.SEX_SUMMON), 4);
	assert.equal(gd.getSummoningLimit(IE.SEX_SUMMON_DEMON), 4);
	assert.equal(gd.getSummoningLimit(IE.SEX_BOTH), 8);
	assert.equal(gd.getSummoningLimit(IE.SEX_MALE), 2, "other sex → row 1000 → default");
	assert.equal(gdWith({}).getSummoningLimit(IE.SEX_SUMMON), 6, "no table");
});

test("GetDifficultyMod: difflvls lookup + latch (GameData.cpp:1003–1017)", () => {
	const gd = gdWith({ difflvls });
	assert.equal(gd.getDifficultyMod(0, 2), 30, "mod row 0, difficulty col 2");
	const empty = gdWith({});
	assert.equal(empty.getDifficultyMod(0, 0), 0);
	empty.tables.set("difflvls", difflvls);
	assert.equal(empty.getDifficultyMod(0, 0), 0, "static ignore latch");
});

test("GetVBData: vcdetail VALUE (GameData.cpp:1040–1046)", () => {
	assert.equal(gdWith({ vcdetail }).getVBData("ROW1"), 42);
	assert.equal(gdWith({}).getVBData("ROW1"), 0, "assert degrades to 0");
});
