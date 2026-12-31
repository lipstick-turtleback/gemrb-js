// Boot chargen pins (packages/engine-docs/mechanics/runtime/boot-order.md "full party"): the ported numeric
// laws (CharGenEnd.py / LUCommon.py / InitActorTables) derive real PC stats from
// the demo disc tables — THAC0/saves/HP/lore/gold/APR per class, the charbase
// template, and the class-system mapping.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE_SPL } from "@gemrb-js/formats/core/Spell.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import {
	adjustAbilityPoints,
	applyAbilityRoll,
	finishChargen,
	getAbilityLimits,
	getLevelFromExp,
	getNextLevelExp,
	getStartingXP,
	initActorTables,
	raceRowName,
	recallAbilityRoll,
	rollAbilities,
	rollAbilityScores,
	setupStartingXP,
	storeAbilityRoll,
} from "../src/core/CharGen.js";
import { Actor, Verbal } from "../src/core/Scriptable/Actor.js";
import { IE_SPELL_TYPE_INNATE } from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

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

function abilityGameData(overrides = {}) {
	const texts = {
		ABRACERQ:
			"2DA V1.0\n0\nSTRMIN STRMAX DEXMIN DEXMAX CONMIN CONMAX INTMIN INTMAX WISMIN WISMAX CHRMIN CHRMAX\nHUMAN 3 18 3 18 3 18 3 18 3 18 3 18\n",
		ABRACEAD: "2DA V1.0\n0\nSTR DEX CON INT WIS CHR\nHUMAN 0 1 0 0 0 -1\n",
		ABCLASRQ: "2DA V1.0\n0\nSTR DEX CON INT WIS CHR\nFIGHTER 13 3 3 3 3 3\n",
		ABCLSMOD: "2DA V1.0\n0\nSTR DEX CON INT WIS CHR\nFIGHTER 1 0 0 0 0 0\n",
		CLASSES: "2DA V1.0\n0\nSTREXTRA\nFIGHTER 1\nMAGE 0\n",
		...overrides,
	};
	return {
		loadTable(ref) {
			const text = texts[ref.toUpperCase()];
			return text == null ? null : new Table(text, ref);
		},
	};
}

function startingLevelGameData(overrides = {}) {
	const texts = {
		CLSKILLS:
			"2DA V1.0\n0\nSTARTXP STARTXP2\nFIGHTER 89000 2500000\nBARBARIAN 12345 54321\nFIGHTER_MAGE 6000 2500000\nFIGHTER_MAGE_THIEF 9000 2500000\n",
		XPLEVEL:
			"2DA V1.0\n0\n0 1 2 3 4\nFIGHTER 0 1000 2000 3000 4000\nMAGE 0 1500 2500 3500 4500\nTHIEF 0 500 1500 2500 3500\nBARBARIAN 0 1000 2000 3000 4000\n",
		...overrides,
	};
	return {
		loadTable(ref) {
			const text = texts[ref.toUpperCase()];
			return text == null ? null : new Table(text, ref);
		},
	};
}

function startingLevelActor(classId, levels = [0, 0, 0]) {
	const stats = new Map([
		[IE.IE_CLASS, classId],
		[IE.IE_LEVEL, levels[0]],
		[IE.IE_LEVEL2, levels[1]],
		[IE.IE_LEVEL3, levels[2]],
	]);
	return {
		getBase: (stat) => stats.get(stat) ?? 0,
		setBase: (stat, value) => stats.set(stat, value),
	};
}

const startingLevelTables = {
	id2ClassName: {
		2: "FIGHTER",
		7: "FIGHTER_MAGE",
		9: "FIGHTER_MAGE_THIEF",
	},
};

test("SetClass selects campaign starting XP with ToB, BGT and CA precedence", () => {
	const gameData = startingLevelGameData();
	assert.equal(getStartingXP(gameData, "FIGHTER"), 89000);
	assert.equal(getStartingXP(gameData, "FIGHTER", { isTOB: true }), 2500000);
	assert.equal(getStartingXP(gameData, "FIGHTER", { isTOB: true, isBGT: true }), 2500000);
	assert.equal(getStartingXP(gameData, "FIGHTER", { isBGT: true, hasCA: true }), 0);
	assert.equal(getStartingXP(gameData, "FIGHTER", { hasCA: true }), 100);
	assert.equal(getStartingXP(gameData, "BARBARIAN"), 89000);
	assert.equal(getStartingXP(gameData, "BARBARIAN", { isTOB: true }), 2500000);
});

test("GetNextLevelFromExp treats threshold equality as the next level and caps at the table width", () => {
	const gameData = startingLevelGameData();
	assert.equal(getLevelFromExp(gameData, "FIGHTER", 0), 1);
	assert.equal(getLevelFromExp(gameData, "FIGHTER", 999), 1);
	assert.equal(getLevelFromExp(gameData, "FIGHTER", 1000), 2);
	assert.equal(getLevelFromExp(gameData, "FIGHTER", 2000), 3);
	assert.equal(getLevelFromExp(gameData, "FIGHTER", 4000), 5);
});

test("SetClass splits multiclass XP and assigns IE_LEVEL, IE_LEVEL2 and IE_LEVEL3", () => {
	const gameData = startingLevelGameData();
	const actor = startingLevelActor(9, [99, 99, 99]);
	const result = setupStartingXP(actor, gameData, startingLevelTables);
	assert.equal(result.xp, 9000);
	assert.deepEqual(result.levels, [
		{ name: "FIGHTER", level: 4 },
		{ name: "MAGE", level: 3 },
		{ name: "THIEF", level: 4 },
	]);
	assert.equal(actor.getBase(IE.IE_XP), 9000);
	assert.deepEqual(
		[IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((stat) => actor.getBase(stat)),
		[4, 3, 4],
	);
});

test("starting XP setup can preserve explicit harness levels while still assigning XP", () => {
	const actor = startingLevelActor(7, [7, 6]);
	const result = setupStartingXP(actor, startingLevelGameData(), startingLevelTables, {
		deriveLevels: false,
	});
	assert.equal(result.xp, 6000);
	assert.deepEqual(result.levels, []);
	assert.equal(actor.getBase(IE.IE_XP), 6000);
	assert.deepEqual([actor.getBase(IE.IE_LEVEL), actor.getBase(IE.IE_LEVEL2)], [7, 6]);
});

test("starting XP and level derivation report and refuse missing required tables", () => {
	assert.throws(
		() => getStartingXP({ loadTable: () => null }, "FIGHTER"),
		/clskills is unavailable/,
	);
	assert.throws(
		() => getLevelFromExp({ loadTable: () => null }, "FIGHTER", 0),
		/xplevel is unavailable/,
	);
	assert.throws(
		() => getStartingXP(startingLevelGameData(), "UNKNOWN"),
		/Unknown class in clskills/,
	);
	// LUCommon.py:250–260 — an unknown class row falls through to the table cap
	assert.equal(getLevelFromExp(startingLevelGameData(), "UNKNOWN", 0), 5);
});

test("CalcLimits combines race and class bounds before racial and class modifiers", () => {
	const gameData = abilityGameData();
	assert.deepEqual(getAbilityLimits(gameData, 0, { raceName: "HUMAN", kitName: "FIGHTER" }), {
		minimum: 13,
		maximum: 19,
		add: 1,
	});
	assert.deepEqual(getAbilityLimits(gameData, 0, { raceName: "HUMAN", className: "FIGHTER" }), {
		minimum: 13,
		maximum: 19,
		add: 1,
	});
	assert.deepEqual(getAbilityLimits(gameData, 1, { raceName: "HUMAN", kitName: "FIGHTER" }), {
		minimum: 4,
		maximum: 19,
		add: 1,
	});
	assert.deepEqual(getAbilityLimits(gameData, 5, { raceName: "HUMAN", kitName: "FIGHTER" }), {
		minimum: 2,
		maximum: 17,
		add: -1,
	});
});

test("CalcLimits reuses the requirement table's kit row for the optional modifier", () => {
	const gameData = abilityGameData({
		ABCLSMOD: "2DA V1.0\n0\nSTR DEX CON INT WIS CHR\nMAGE -2 -2 -2 -2 -2 -2\nFIGHTER 1 0 0 0 0 0\n",
	});
	assert.deepEqual(getAbilityLimits(gameData, 0, { raceName: "HUMAN", kitName: "FIGHTER" }), {
		minimum: 13,
		maximum: 16,
		add: -2,
	});
});

test("RollPress rejects illegal dice, rerolls sets below 75, and rolls exceptional Strength once", () => {
	const values = [50, 14, 10, 10, 10, 10, 10, 15, 13, 13, 13, 13, 13];
	const calls = [];
	const result = rollAbilities(abilityGameData(), {
		raceName: "HUMAN",
		kitName: "FIGHTER",
		className: "FIGHTER",
		roll(...args) {
			calls.push(args);
			return values.shift();
		},
	});
	assert.deepEqual(calls.slice(0, 7), [
		[1, 100, 0],
		[3, 6, 1],
		[3, 6, 1],
		[3, 6, 0],
		[3, 6, 0],
		[3, 6, 0],
		[3, 6, -1],
	]);
	assert.deepEqual(result.abilities, { str: 15, dex: 13, con: 13, int: 13, wis: 13, chr: 13 });
	assert.equal(result.strextra, 50);
	assert.equal(result.total, 80);
	assert.equal(result.points, 0);
	assert.equal(values.length, 0);
});

test("headless RollPress shares the page retry limit when the dice stall", () => {
	assert.equal(rollAbilityScores([{ minimum: 3, maximum: NaN, add: 0 }], false), null);
	assert.equal(rollAbilityScores([{ minimum: 3, maximum: 80, add: 0 }], true).total, 18);
	for (const value of [3, 10]) {
		let calls = 0;
		const result = rollAbilities(abilityGameData(), {
			raceName: "HUMAN",
			hasStrExtra: false,
			roll: () => {
				calls++;
				assert.ok(calls <= 65536);
				return value;
			},
		});
		assert.equal(result, null);
		assert.equal(calls, 65536);
	}
});

test("RollPress stops after one pass when legal maxima cannot reach 75", () => {
	const gameData = abilityGameData({
		ABRACERQ:
			"2DA V1.0\n0\nSTRMIN STRMAX DEXMIN DEXMAX CONMIN CONMAX INTMIN INTMAX WISMIN WISMAX CHRMIN CHRMAX\nHUMAN 3 6 3 6 3 6 3 6 3 6 3 6\n",
		ABRACEAD: "2DA V1.0\n0\nSTR DEX CON INT WIS CHR\nHUMAN -6 -6 -6 -6 -6 -6\n",
		ABCLASRQ: "2DA V1.0\n0\nSTR DEX CON INT WIS CHR\n",
		ABCLSMOD: null,
	});
	let calls = 0;
	const result = rollAbilities(gameData, {
		raceName: "HUMAN",
		hasStrExtra: false,
		roll: () => {
			calls++;
			return 1;
		},
	});
	assert.equal(calls, 6);
	assert.equal(result.total, 6);
	assert.equal(result.strextra, 0);
});

test("GiveAll18 bypasses dice but still derives exceptional Strength from the class table", () => {
	const result = rollAbilities(abilityGameData(), {
		raceName: "HUMAN",
		kitName: "FIGHTER",
		className: "FIGHTER",
		all18: true,
		roll: () => {
			throw new Error("all-18 mode must not roll dice");
		},
	});
	assert.deepEqual(result.abilities, { str: 18, dex: 18, con: 18, int: 18, wis: 18, chr: 18 });
	assert.equal(result.strextra, 100);
	assert.equal(result.total, 108);
});

test("PlusPress and MinusPress move a point without rewriting the recall total (GUICG4.py:239–280)", () => {
	const state = {
		abilities: { str: 18, dex: 13, con: 13, int: 13, wis: 13, chr: 13 },
		strextra: 0,
		total: 83,
		points: 0,
	};
	const limit = { minimum: 13, maximum: 19 };
	assert.equal(adjustAbilityPoints(state, 0, 1, limit), false);
	assert.equal(state.abilities.str, 18);
	assert.equal(state.points, 0);
	assert.equal(adjustAbilityPoints(state, 0, -1, limit), true);
	assert.equal(state.abilities.str, 17);
	assert.equal(state.points, 1);
	// Upstream has no running total: the label shows the points left here, and RecallPress computes
	// the score total plus the unspent budget from the stored vars (:296–307). The accumulator that
	// used to move with every point went stale whenever a score was edited in place (CHGEN-1).
	assert.equal(state.total, 83, "a spent point does not rewrite the recall total");
	assert.equal(adjustAbilityPoints(state, 0, 1, limit), true);
	assert.equal(state.abilities.str, 18);
	assert.equal(state.points, 0);
	assert.equal(state.total, 83, "and spending it back does not either");

	state.abilities.str = 19;
	state.total = 84;
	state.points = 1;
	assert.equal(adjustAbilityPoints(state, 0, 1, limit), false);
	assert.equal(state.abilities.str, 19);
	assert.equal(state.points, 1);
	state.abilities.str = 13;
	state.total = 78;
	state.points = 0;
	assert.equal(adjustAbilityPoints(state, 0, -1, limit), false);
	assert.equal(state.abilities.str, 13);
	assert.equal(state.points, 0);
});

test("StorePress and RecallPress restore independent ability, point and extra-Strength state", () => {
	const state = {
		abilities: { str: 18, dex: 13, con: 13, int: 13, wis: 13, chr: 13 },
		strextra: 50,
		total: 83,
		points: 0,
		limits: [{ minimum: 13, maximum: 19 }],
	};
	const limit = state.limits[0];
	const stored = storeAbilityRoll(state);
	assert.equal(adjustAbilityPoints(state, 0, -1, limit), true);
	assert.equal(adjustAbilityPoints(state, 1, 1, limit), true);
	state.strextra = 1;
	state.total = 999;
	recallAbilityRoll(state, stored);
	assert.deepEqual(state, {
		abilities: { str: 18, dex: 13, con: 13, int: 13, wis: 13, chr: 13 },
		strextra: 50,
		total: 83,
		points: 0,
		limits: state.limits,
	});

	adjustAbilityPoints(state, 0, -1, limit);
	const withPoints = storeAbilityRoll(state);
	adjustAbilityPoints(state, 1, 1, limit);
	state.total = 999;
	recallAbilityRoll(state, withPoints);
	assert.equal(state.abilities.str, 17);
	assert.equal(state.abilities.dex, 13);
	assert.equal(state.points, 1);
	assert.equal(state.total, 83, "displayed total includes the available point budget");
	assert.equal(stored.abilities.str, 18, "stored scores are isolated from live edits");
	assert.equal(withPoints.abilities.dex, 13);
});

test("ability point adjustment rejects invalid indexes and step sizes", () => {
	const state = { abilities: { str: 15 }, total: 15, points: 0 };
	const limit = { minimum: 13, maximum: 19 };
	assert.throws(() => adjustAbilityPoints(state, -1, 1, limit), /Invalid ability index/);
	assert.throws(() => adjustAbilityPoints(state, 0, 2, limit), /Invalid ability point change/);
});

test("NextPress assigns ability stats and exceptional Strength through ABILITY.2DA", () => {
	const stats = [IE.IE_STR, IE.IE_DEX, IE.IE_CON, IE.IE_INT, IE.IE_WIS, IE.IE_CHR];
	const rows = stats.map((stat, index) => `ROW${index} ROW${index} label label ${stat}`).join("\n");
	const table = new Table(`2DA V1.0\n0\nNAME DESC UNUSED STAT\n${rows}\n`, "ability");
	const calls = [];
	const actor = {
		setStat(stat, value) {
			calls.push([stat, value]);
		},
	};
	const state = {
		abilities: { str: 15, dex: 14, con: 13, int: 12, wis: 11, chr: 10 },
		strextra: 50,
		total: 75,
		points: 0,
	};
	applyAbilityRoll(actor, { loadTable: () => table }, state);
	assert.deepEqual(calls, [
		...stats.map((stat, index) => [stat, Object.values(state.abilities)[index]]),
		[IE.IE_STREXTRA, 50],
	]);
});

test("ability rolling and assignment report and refuse missing required tables", () => {
	assert.throws(
		() => rollAbilities({ loadTable: () => null }, { raceName: "HUMAN", hasStrExtra: false }),
		/abracerq is unavailable/,
	);
	assert.throws(
		() => applyAbilityRoll({ setStat() {} }, { loadTable: () => null }, {}),
		/ability is unavailable/,
	);
});

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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

test("ability rolls obey the demo's real race/class tables and 75-point law", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const eng = await boot();
	const result = rollAbilities(eng.gameData, {
		raceName: raceRowName(eng.gameData, 1),
		className: "FIGHTER",
	});
	assert.ok(result.total >= 75, `legal maxima permit 75 points, got ${result.total}`);
	assert.ok(result.strextra >= 1 && result.strextra <= 100);
	const scores = [
		result.abilities.str,
		result.abilities.dex,
		result.abilities.con,
		result.abilities.int,
		result.abilities.wis,
		result.abilities.chr,
	];
	for (const [index, score] of scores.entries()) {
		assert.ok(score >= result.limits[index].minimum && score <= result.limits[index].maximum);
	}
	const actor = eng.createPartyMember({ classId: 2, level: 1, name: "ABILITYROLL" });
	applyAbilityRoll(actor, eng.gameData, result);
	for (const [index, stat] of [
		IE.IE_STR,
		IE.IE_DEX,
		IE.IE_CON,
		IE.IE_INT,
		IE.IE_WIS,
		IE.IE_CHR,
	].entries()) {
		assert.equal(actor.getStat(stat), scores[index]);
	}
	assert.equal(actor.getStat(IE.IE_STREXTRA), result.strextra);
});

test("SetClass derives real-disc SoA/ToB XP and multiclass levels", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const eng = await boot();
	const tables = initActorTables(eng.gameData);
	const clskills = eng.gameData.loadTable("clskills");
	const fighter = eng.createPartyMember({ classId: 2, level: 1, name: "STARTXP" });
	const soaXP = clskills.queryFieldSigned("FIGHTER", "STARTXP");
	const soa = setupStartingXP(fighter, eng.gameData, tables);
	assert.equal(soa.xp, soaXP);
	assert.equal(fighter.getBase(IE.IE_XP), soaXP);
	assert.equal(fighter.getBase(IE.IE_LEVEL), getLevelFromExp(eng.gameData, "FIGHTER", soaXP));

	const canonical = eng.createPartyMember({
		classId: 2,
		level: 1,
		abilities: { con: 15 },
		name: "CANONICAL",
	});
	finishChargen(canonical, eng.gameData, tables);
	const explicit = eng.createPartyMember({
		classId: 2,
		level: soa.levels[0].level,
		abilities: { con: 15 },
		name: "EXPLICIT",
	});
	assert.equal(canonical.getBase(IE.IE_LEVEL), explicit.getBase(IE.IE_LEVEL));
	assert.equal(
		canonical.getBase(IE.IE_MAXHITPOINTS),
		explicit.getBase(IE.IE_MAXHITPOINTS),
		"derived levels are assigned before HP setup",
	);

	const fmId = tables.className2ID.FIGHTER_MAGE;
	assert.ok(fmId, "the class table has a FIGHTER_MAGE row");
	const fm = eng.createPartyMember({ classId: fmId, level: 1, name: "FMSTART" });
	const fmXP = clskills.queryFieldSigned("FIGHTER_MAGE", "STARTXP");
	const multi = setupStartingXP(fm, eng.gameData, tables);
	assert.equal(multi.xp, fmXP);
	assert.equal(fm.getBase(IE.IE_XP), fmXP);
	assert.equal(fm.getBase(IE.IE_LEVEL), getLevelFromExp(eng.gameData, "FIGHTER", fmXP / 2));
	assert.equal(fm.getBase(IE.IE_LEVEL2), getLevelFromExp(eng.gameData, "MAGE", fmXP / 2));

	const tobXP = clskills.queryFieldSigned("FIGHTER", "STARTXP2");
	const tob = setupStartingXP(fighter, eng.gameData, tables, { isTOB: true });
	assert.equal(tob.xp, tobXP);
	assert.equal(fighter.getBase(IE.IE_XP), tobXP);
	assert.equal(fighter.getBase(IE.IE_LEVEL), getLevelFromExp(eng.gameData, "FIGHTER", tobXP));
});

test("GetConstitutionBonus reads hpconbon columns (Interface.cpp:3994)", {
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
