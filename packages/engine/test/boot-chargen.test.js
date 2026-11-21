// Boot chargen pins (docs/engine/boot-plan.md "full party"): the ported numeric
// laws (CharGenEnd.py / LUCommon.py / InitActorTables) derive real PC stats from
// the demo disc tables — THAC0/saves/HP/lore/gold/APR per class, the charbase
// template, and the class-system mapping.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";
import { getNextLevelExp, initActorTables } from "../src/core/CharGen.js";
import { Actor, Verbal } from "../src/core/Scriptable/Actor.js";
import { IE_SPL } from "../src/core/Spell.js";
import { IE_SPELL_TYPE_INNATE } from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import { IE } from "../src/includes/ie_stats.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;

test("ApplyClab reads mixed-case grant prefixes and limits the grant to attained levels", () => {
	const table = new Table("2DA V1.0\n*\n1 2\nABILITY gA_SPIN101 GA_SPIN102");
	const actor = new Actor({
		gameData: {
			loadTable: () => table,
			getSpell: (Name) => ({ Name, SpellType: IE_SPL.INNATE, SpellLevel: 1 }),
			freeSpell() {},
		},
	});
	actor.applyClab("clab", 1, 2, 0);
	assert.equal(actor.spellbook.haveSpell("SPIN101"), true);
	assert.equal(actor.spellbook.knowSpell("SPIN102"), false);
});

async function boot() {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
}

test("InitActorTables maps class IDs first-row-wins (BARBARIAN shares FIGHTER's ID 2)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const eng = await boot();
	const tables = initActorTables(eng.gameData);
	assert.equal(tables.id2ClassName[2], "FIGHTER", "kit must not shadow the base class");
	assert.equal(tables.id2ClassName[1], "MAGE");
	assert.equal(tables.className2ID.FIGHTER, 2);
	assert.equal(tables.className2ID.BARBARIAN, 2);
	// single-class FIGHTER: IE_LEVEL rides the ISFIGHTER slot
	assert.equal(tables.levelStats[1][0], IE.IE_LEVEL);
	assert.ok(tables.maxLevelForHpRoll[1] > 0, "CONBONLVL imported");
});

test("GetConstitutionBonus reads hpconbon columns (Interface.cpp:3996)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const eng = await boot();
	assert.equal(eng.gameData.getConstitutionBonus(1, 16), 2, "CON 16 warrior +2/level");
	assert.equal(eng.gameData.getConstitutionBonus(0, 12), 0, "CON 12 normal +0");
	assert.equal(eng.gameData.getConstitutionBonus(9, 16), -9999, "bad column guard");
});

test("fighter L7 CON16: rule-derived THAC0/saves/HP/lore/APR/gold (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const eng = await boot();
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		abilities: { con: 16 },
		name: "FIGHTER",
	});
	assert.equal(pc.ToHit.base, 14, "thac0.2da FIGHTER level 7 (column = level; 20 at level 1)");
	assert.deepEqual(
		[
			IE.IE_SAVEVSDEATH,
			IE.IE_SAVEVSWANDS,
			IE.IE_SAVEVSPOLY,
			IE.IE_SAVEVSBREATH,
			IE.IE_SAVEVSSPELL,
		].map((s) => pc.getBase(s)),
		[10, 12, 11, 12, 13],
		"SAVEWAR level 7",
	);
	assert.equal(pc.getStat(IE.IE_MAXHITPOINTS), 84, "7×10 HP + CON16 warrior 2×7");
	assert.equal(pc.getStat(IE.IE_HITPOINTS), 84);
	assert.equal(pc.getBase(IE.IE_LORE), 7, "lore RATE 1 × 7");
	assert.equal(pc.getBase(IE.IE_NUMBEROFATTACKS), 2, "CharGenEnd.py:34 base APR");
	assert.equal(pc.getBase(IE.IE_EA), IE.EA_PC);
	const gold = pc.getBase(IE.IE_GOLD);
	assert.ok(gold >= 50 && gold <= 200 && gold % 10 === 0, `strtgold 5d4×10, got ${gold}`);
	assert.ok(pc.getWeapon(false), "starting kit equipped a melee weapon");
	assert.equal(pc.getDialog(), "PLAYER1", "protagonist dialog");
	assert.equal(pc.getVerbalConstant(Verbal.Bio), 33347);
	assert.ok(eng.getString(pc.getVerbalConstant(Verbal.Bio)).length > 0);
	assert.ok(pc.getBase(IE.IE_XP) > 0, "starting XP (GUICG2.py:154)");
});

test("mage L7 / cleric L7 derive their own progressions (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const eng = await boot();
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		abilities: { con: 12 },
		name: "MAGE",
	});
	assert.equal(mage.ToHit.base, 18, "thac0.2da MAGE level 7");
	assert.equal(mage.getStat(IE.IE_MAXHITPOINTS), 28, "7×4 HP, CON12 +0");
	assert.equal(mage.getBase(IE.IE_LORE), 21, "lore RATE 3 × 7");
	const cleric = eng.createPartyMember({
		classId: 3,
		level: 7,
		abilities: { con: 14 },
		name: "CLERIC",
	});
	assert.equal(cleric.ToHit.base, 16, "thac0.2da CLERIC level 7");
	const conBonus = eng.gameData.getConstitutionBonus(0, 14); // CON14 normal = 0 on the demo
	assert.equal(cleric.getStat(IE.IE_MAXHITPOINTS), 56 + conBonus * 7, "7×8 HP + CON bonus × 7");
});

test("paladin CLAB grants usable innates at creation and level-up (real disc)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const eng = await boot();
	const pc = eng.createPartyMember({ classId: 6, level: 1, animId: 0x6000 });
	const book = pc.spellbook;
	const type = IE_SPELL_TYPE_INNATE;
	const refs = ["SPCL211", "SPCL212", "SPCL213"];
	const uses = () => refs.map((ref) => book.countSpells(ref, type));
	assert.deepEqual(uses(), [1, 4, 1]);
	assert.equal(book.getSpellInfoSize(1 << type), 3, "innates appear in the action bar's cast list");
	pc.setBase(IE.IE_XP, eng.nextLevelXP(pc));
	const result = await eng.levelUp(pc);
	assert.equal(result.ok, true);
	assert.equal(result.to, 2);
	assert.deepEqual(uses(), [1, 5, 2]);
	assert.equal(book.getSpellInfoSize(1 << type), 3);
	pc.applyClab("clabpa01", 2, 1, 0);
	assert.deepEqual(uses(), [0, 0, 0]);
	assert.equal(book.getSpellInfoSize(1 << type), 0, "removed innates leave the cast list");
});

test("Cavalier abilities follow direct level changes and GUI level-up (real disc)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const eng = await boot();
	const pc = eng.createPartyMember({ classId: 6, level: 1, animId: 0x6000 });
	pc.setBase(IE.IE_KIT, 8); // KITLIST: Cavalier
	pc.setBase(IE.IE_LEVEL, 2);
	const book = pc.spellbook;
	assert.equal(pc.getBase(IE.IE_CLASSLEVELSUM), 2);
	assert.equal(book.countSpells("SPCL222", IE_SPELL_TYPE_INNATE), 2);
	pc.setBase(IE.IE_XP, eng.nextLevelXP(pc));
	assert.equal((await eng.levelUp(pc)).to, 3);
	assert.equal(book.countSpells("SPCL222", IE_SPELL_TYPE_INNATE), 3);
	pc.refreshEffectsNow();
	assert.equal(
		book.countSpells("SPCL222", IE_SPELL_TYPE_INNATE),
		3,
		"effects refresh keeps the stock",
	);
});

test("thief-to-fighter dual class removes inactive abilities and reactivates them on advancement", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const eng = await boot();
	const pc = eng.createPartyMember({ classId: 4, level: 5, abilities: { str: 17, dex: 17 } });
	pc.setBase(IE.IE_RACE, 1);
	pc.setBase(IE.IE_ALIGNMENT, 0x11);
	const uses = () => pc.spellbook.countSpells("SPCL412", IE_SPELL_TYPE_INNATE);
	assert.equal(uses(), 1);
	assert.equal((await eng.dualClass(pc, "FIGHTER")).ok, true);
	assert.equal(pc.getActiveClass(), 2);
	assert.equal(pc.getThiefLevel(), 0);
	assert.equal(pc.getBase(IE.IE_CLASSLEVELSUM), 1);
	assert.equal(uses(), 0);
	const xp = getNextLevelExp(eng.gameData, "FIGHTER", 6);
	pc.setBase(IE.IE_XP, xp);
	const result = await eng.levelUp(pc);
	assert.equal(result.to, 7);
	assert.equal(pc.isDualInactive(), false);
	assert.equal(pc.getBase(IE.IE_CLASSLEVELSUM), 12);
	assert.equal(uses(), 1);
});
