// r1652 pins — wave-10 effects/items/opcodes MED batch (docs/engine/archive/audits/audit-wave10-report.md):
//  W10-FXA-2  the missing GetSpellProt seam was a silent "no id matches" (rule 12)
//  W10-FXA-3  the area fan-out walks its lists backwards, like upstream's `while (i--)`
//  W10-FXA-4  FindSpellInfo(resref, type) had no engine home (the GUI re-implemented it)
//  W10-ITEM-3 CanDualClass ability minimums read the BASE stat, not the modified one
//  W10-ITEM-4 the same-class refusal applies to an unkitted character only
//  W10-ITEM-5 dual-classing grants the new class's level-1 CLAB abilities
//  W10-ITEM-6 CanLevelUp: bitmask class count, the IWD2 class-level-sum arm, TNO's XP pools
//  W10-OPC-1  fx_display_string's SRC branch sets the overhead colour from Parameter2
//  W10-OPC-2  the SRC string-list half of fx_display_string is reachable again
//  W10-OPC-12 the PST handlers call the local ConvertTiming / the live Game, not dead seams
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { Effect, FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { canDualClass, dualClass } from "../src/core/DualClass.js";
import { EffectQueue, FX_RESULT } from "../src/core/EffectQueue.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { canLevelUp } from "../src/core/LevelUp.js";
import { Spellbook } from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

/** Capture engine log lines while `fn` runs (rule 12 checks). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	return lines;
}

const fx = (o) => Object.assign(new Effect(), o);
const actorStub = (id, extra = {}) => ({
	Type: 0,
	InParty: false,
	Pos: { x: id, y: id },
	fxqueue: new EffectQueue({}),
	getGlobalID: () => id,
	getStat: () => 0,
	getBase: () => 0,
	setPosition(p) {
		this.Pos = p;
	},
	...extra,
});

// ── W10-FXA-3: the fan-out order is upstream's reverse walk ─────────────────
// EffectQueue.cpp:522–529 (`FX_TARGET_ALL`), :576–583 (ALL_BUT_SELF), :591–598
// (PARTY), :600–611 (OWN_SIDE), :616–623 (OTHER_SIDE), :638–645 (ALL_BUT_PARTY):
// every list is walked with `i = ...Count(); while (i--)`.

test("r1652 W10-FXA-3: an area fan-out applies to the LAST actor of the list first", () => {
	const a1 = actorStub(1);
	const a2 = actorStub(2);
	const a3 = actorStub(3);
	const q = new EffectQueue({
		getActors: (party) => (party ? [a1, a2, a3] : [a1, a2, a3]),
		getParty: () => [a1, a2, a3],
		resolveEffect: () => 12,
	});
	q.setOwner(a1);
	const seen = [];
	q.applyEffect = (actor) => {
		seen.push(actor.getGlobalID());
		return FX_RESULT.APPLIED;
	};
	const fan = (target) =>
		q.addEffectToTarget(
			fx({ Opcode: 12, Target: target, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
			a1,
			a1,
			{ x: 0, y: 0 },
		);
	for (const target of [4, 5, 6, 7, 3]) {
		seen.length = 0;
		assert.equal(fan(target), FX_RESULT.APPLIED, `target type ${target}`);
		assert.deepEqual(seen, [3, 2, 1], `target type ${target} fans out backwards`);
	}
	// ALL_BUT_SELF (:546–565) walks the same list backwards and skips the caster
	seen.length = 0;
	fan(8);
	assert.deepEqual(seen, [3, 2], "ALL_BUT_SELF backwards, caster skipped");
});

test("r1652 W10-FXA-3: the reversed order is what the shared RNG stream sees", () => {
	// Each per-target ApplyEffect draws dice, so the fan-out order decides which target
	// gets which roll: consume the queue's roll service from inside applyEffect.
	const a1 = actorStub(1);
	const a2 = actorStub(2);
	const rolls = [11, 22];
	const q = new EffectQueue({
		getParty: () => [a1, a2],
		resolveEffect: () => 12,
		roll: () => rolls.shift() ?? 0,
	});
	q.setOwner(a1);
	const seen = [];
	q.applyEffect = (actor) => {
		seen.push([actor.getGlobalID(), q.svc().roll(1, 100, 0)]);
		return FX_RESULT.APPLIED;
	};
	q.addEffectToTarget(
		fx({ Opcode: 12, Target: 3, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
		a1,
		null,
		{ x: 0, y: 0 },
	);
	assert.deepEqual(seen, [
		[2, 11],
		[1, 22],
	]);
});

// ── W10-FXA-2: the missing GetSpellProt seam must be loud and bounded ───────

test("r1652 W10-FXA-2: a queue without GetSpellProt reports it once, not per effect", () => {
	const q = new EffectQueue({});
	const target = actorStub(1);
	let hits;
	const lines = captureLogs(() => {
		hits = [0, 1, 2].map(() =>
			q.checkIWDTargeting(target, target, 0, 0x108 /* STI.EA_RELATION */, fx({})),
		);
	});
	assert.deepEqual(hits, [false, false, false], "no table → no id can match");
	const reports = lines.filter((line) => line.includes("no GetSpellProt service"));
	assert.equal(reports.length, 1, "one line per queue (rule 12 + a bounded report)");
});

test("r1652 W10-FXA-2: a supplied GetSpellProt seam drives the ids matcher", () => {
	const target = actorStub(1, { getStat: (stat) => (stat === IE.IE_GENERAL ? 2 : 0) });
	const q = new EffectQueue({
		// EffectQueue.cpp:2382 — gamedata->GetSpellProt(type) = {stat, value, relation};
		// 0x10b is STI.GENERAL (EffectQueue.h:169), rel 0 = DiffMode.EQUALS.
		getSpellProt: (type) => (type === 0x10b ? { stat: 0x10b, value: 2, relation: 0 } : null),
	});
	let res;
	const lines = captureLogs(() => {
		res = q.checkIWDTargeting(target, target, 0, 0x10b, fx({}));
	});
	assert.equal(res, true, "GENERAL 2 == 2");
	assert.equal(
		lines.filter((line) => line.includes("no GetSpellProt service")).length,
		0,
		"no false report",
	);
});

// ── W10-FXA-4: FindSpellInfo(resref, type) (Spellbook.cpp:1004–1023) ────────

test("r1652 W10-FXA-4: the resref overload returns a 1-based per-type index", () => {
	const book = new Spellbook();
	// spellinfo as GenerateSpellInfo leaves it: best-known order, mixed book types
	book.spellinfo.push(
		{ type: 0, spellName: "SPWI101", level: 1 },
		{ type: 0, spellName: "SPPR101", level: 1 },
		{ type: 1, spellName: "SPWI101", level: 1 },
	);
	// type 0 = "any": the first match, offset 0 → index 1
	assert.deepEqual(book.findSpellInfoByName("SPWI101", 0), {
		index: 1,
		header: book.spellinfo[0],
	});
	// the priest bit (1 << 1) skipping the two mage rows: i - offset + 1 = 2 - 2 + 1
	const priest = book.findSpellInfoByName("SPWI101", 2);
	assert.equal(priest.index, 1, "type-filtered index, not the raw spellinfo index");
	assert.equal(priest.header, book.spellinfo[2]);
	// the mage bit (1 << 0) does not skip anything before the first row
	assert.equal(book.findSpellInfoByName("SPWI101", 1).index, 1);
	// ResRef comparison is case-insensitive (ie_types.h ResRef operator!=)
	assert.equal(book.findSpellInfoByName("spwi101", 1).index, 1);
	// a miss is upstream's `return 0`, not -1 (GetSpelldataIndex does the -1)
	assert.deepEqual(book.findSpellInfoByName("SPWI999", 0), { index: 0, header: null });
});

test("r1652 W10-FXA-4: the resref overload has no level test (two levels, one resref)", () => {
	const book = new Spellbook();
	book.spellinfo.push(
		{ type: 1, spellName: "SPWI304", level: 3 },
		{ type: 1, spellName: "SPWI304", level: 5 },
	);
	assert.equal(book.findSpellInfoByName("SPWI304", 2).header.level, 3, "first row wins");
	// the level overload still separates them (Spellbook.cpp:1025–1036)
	assert.equal(book.findSpellInfo("5", 1, "SPWI304"), null, "string level != numeric level");
	assert.equal(book.findSpellInfo(3, 1, "SPWI304").level, 3);
	assert.equal(book.findSpellInfo(5, 1, "SPWI304").level, 5);
});

// ── the dual-class laws (GUICommon.py:545–642, DualClass.py:152–240) ────────

/**
 * A dual-class fixture: a level-5 human FIGHTER whose only dualclas target is MAGE,
 * with the ability-minimum row configurable per test.
 */
function dualFixture({ base = {}, modified = {}, kit = 0, dualclas = null, abdc = "9" } = {}) {
	const tables = new Map([
		["racetext", new Table("2DA V1.0\n0\nID\nHUMAN 1")],
		["racedata", new Table("2DA V1.0\n0\nCANDUAL\nHUMAN 1")],
		["kitlist", new Table("2DA V1.0\n*\nROWNAME CLASS UNUSABLE\n0 NONE 0 0\n1 BERSERKER 2 0")],
		["dualclas", new Table(dualclas ?? "2DA V1.0\n0\nMAGE FIGHTER\nFIGHTER 1 0")],
		["aligns", new Table("2DA V1.0\n0\nA B C VAL D USABILITY\nNEUTRAL 0 0 0 34 N_N 0")],
		["alignmnt", new Table("2DA V1.0\n0\nN_N\nMAGE 1\nFIGHTER 1\nBERSERKER 1")],
		[
			"abdcscrq",
			new Table(
				`2DA V1.0\n0\nMIN_STR MIN_DEX MIN_CON MIN_INT MIN_WIS MIN_CHR\nFIGHTER ${abdc} 0 0 0 0 0`,
			),
		],
		[
			"abdcdsrq",
			new Table("2DA V1.0\n0\nMIN_STR MIN_DEX MIN_CON MIN_INT MIN_WIS MIN_CHR\nMAGE 0 0 0 12 0 0"),
		],
		[
			"classes",
			new Table("2DA V1.0\n*\nMULTI MC_WAS_ID SAVE\nFIGHTER 0 2 *\nMAGE 0 1 *\nFIGHTER_MAGE 3 0 *"),
		],
		["thac0", new Table("2DA V1.0\n0\n1 2\nMAGE 20 19\nFIGHTER 20 19")],
		["clskills", new Table("2DA V1.0\n*\nABILITIES\nMAGE clabma01\nFIGHTER clabfi01")],
		["clabma01", new Table("2DA V1.0\n*\n1\nGA_SPWI101 ****")],
		["clabfi01", new Table("2DA V1.0\n*\n1\nGA_SPWI102 ****")],
	]);
	const gameData = { loadTable: (ref) => tables.get(String(ref).toLowerCase()) };
	const stats = new Map([
		[IE.IE_CLASS, 2],
		[IE.IE_RACE, 1],
		[IE.IE_ALIGNMENT, 34],
		[IE.IE_KIT, kit],
		[IE.IE_LEVEL, 5],
		[IE.IE_XP, 20000],
		[IE.IE_MC_FLAGS, 0],
	]);
	for (const [stat, value] of Object.entries(base)) stats.set(Number(stat), value);
	const clab = [];
	const actor = {
		Type: 0,
		spellbook: null,
		ToHit: { SetBase() {} },
		kitRemoved: 0,
		getStat(stat) {
			if (modified[stat] !== undefined) return modified[stat];
			return stats.get(stat) ?? 0;
		},
		getBase(stat) {
			return stats.get(stat) ?? 0;
		},
		setBase(stat, value) {
			stats.set(stat, value);
		},
		setBaseNoPCF(stat, value) {
			stats.set(stat, value);
		},
		isDualClassed() {
			return false;
		},
		applyKit(remove) {
			this.kitRemoved = remove;
		},
		applyClab(table, max, remove, diff) {
			clab.push({ table, max, remove, diff });
		},
	};
	const classTables = {
		id2ClassName: { 1: "MAGE", 2: "FIGHTER", 3: "FIGHTER_MAGE" },
		className2ID: { MAGE: 1, FIGHTER: 2, FIGHTER_MAGE: 3 },
	};
	return { actor, gameData, classTables, clab, stats };
}

test("r1652 W10-ITEM-3: dual-class minimums read the BASE stat, not the modified one", () => {
	// abdcscrq FIGHTER row requires STR 9; abdcdsrq MAGE row requires INT 12.
	// (a) an equipped/effect boost lifts the MODIFIED stat to the minimum: refused.
	let f = dualFixture({ base: { [IE.IE_STR]: 12, [IE.IE_INT]: 9 }, modified: { [IE.IE_INT]: 18 } });
	assert.deepEqual(
		canDualClass(f.actor, f.gameData, f.classTables),
		{ can: false, reason: "new-stats" },
		"an INT-boosting item must not unlock a dual class (GUIScript.cpp:6132 inverts Base)",
	);
	// (b) a drain lowers the MODIFIED stat: still allowed, the base is what counts.
	f = dualFixture({ base: { [IE.IE_STR]: 12, [IE.IE_INT]: 12 }, modified: { [IE.IE_INT]: 3 } });
	assert.deepEqual(canDualClass(f.actor, f.gameData, f.classTables), {
		can: true,
		choices: ["MAGE"],
	});
	// (c) the current class' own minimums are base too
	f = dualFixture({ base: { [IE.IE_STR]: 9 }, modified: { [IE.IE_STR]: 18 }, abdc: "15" });
	assert.deepEqual(canDualClass(f.actor, f.gameData, f.classTables), {
		can: false,
		reason: "current-stats",
	});
});

test("r1652 W10-ITEM-4: the same-class refusal needs an UNKITTED character", () => {
	// the only legal target is the character's own base class
	const onlySelf = "2DA V1.0\n0\nFIGHTER\nFIGHTER 1";
	let f = dualFixture({ dualclas: onlySelf, base: { [IE.IE_STR]: 12 } });
	assert.deepEqual(
		canDualClass(f.actor, f.gameData, f.classTables),
		{ can: false, reason: "same-class" },
		"GUICommon.py:591 — KitIndex == 0 and the only choice is the base class",
	);
	// a KITTED fighter may dual into its own base class (the kit row is what is looked up)
	f = dualFixture({
		dualclas: onlySelf,
		kit: 0x4001, // GUICommon.py:305–314 — kitlist row 1 in the low bits
		base: { [IE.IE_STR]: 12 },
	});
	const kitted = canDualClass(f.actor, f.gameData, f.classTables);
	assert.equal(kitted.reason, undefined, "a kit gets past the same-class refusal");
	assert.equal(kitted.can, true);
	assert.deepEqual(kitted.choices, ["FIGHTER"]);
});

test("r1652 W10-ITEM-5: dual-classing grants the new class's level-1 CLAB abilities", () => {
	const f = dualFixture({ base: { [IE.IE_STR]: 12, [IE.IE_INT]: 12 } });
	assert.deepEqual(f.actor.getStat(IE.IE_KIT), 0);
	const res = dualClass(f.actor, f.gameData, f.classTables, "MAGE");
	assert.equal(res.ok, true, "the dual went through");
	assert.equal(f.actor.kitRemoved, true, "the old class's abilities are removed first");
	// DualClass.py:180–185 — AddClassAbilities(pc, ClassSkills[MAGE].ABILITIES) with the
	// defaults level = levelDiff = 1, i.e. CLAB column 0 only.
	assert.deepEqual(
		f.clab,
		[{ table: "clabma01", max: 1, remove: 0, diff: 1 }],
		"the NEW class's CLAB table at level 1, nothing else",
	);
});

// ── W10-ITEM-6: CanLevelUp's multiclass count and the two game arms ────────

function levelFixture({ classes = null, extra = [], stats = {} } = {}) {
	const tables = new Map([
		[
			"classes",
			new Table(
				classes ??
					"2DA V1.0\n*\nMULTI MC_WAS_ID\nFIGHTER 0 2\nMAGE 0 1\nFIGHTER_MAGE 3 0\nNMAGE 0 1",
			),
		],
		// xplevel columns are levels: the XP needed to REACH level N
		[
			"xplevel",
			new Table(
				"2DA V1.0\n0\n1 2 3 4 5 6\nFIGHTER 0 2000 4000 8000 16000 32000\nMAGE 0 2500 5000 10000 20000 40000",
			),
		],
		...extra,
	]);
	const gameData = { loadTable: (ref) => tables.get(String(ref).toLowerCase()) };
	const actor = {
		getStat: (stat) => stats[stat] ?? 0,
		getBase: (stat) => stats[stat] ?? 0,
		isDualClassed: () => false,
	};
	return {
		actor,
		gameData,
		classTables: { id2ClassName: { 1: "MAGE", 2: "FIGHTER", 3: "FIGHTER_MAGE" } },
	};
}

test("r1652 W10-ITEM-6: the XP divisor is the multiclass BITMASK's class count", () => {
	// FIGHTER_MAGE (MULTI 3 → two classes): 34000 XP → 17000 each. The xplevel column
	// index IS the level (LUCommon.py:20–21), so level 4 → index 4 holds the XP needed
	// for level 5: 16000 for FIGHTER, 20000 for MAGE.
	const f = levelFixture({
		stats: { [IE.IE_CLASS]: 3, [IE.IE_LEVEL]: 4, [IE.IE_LEVEL2]: 4, [IE.IE_XP]: 34000 },
	});
	const check = canLevelUp(f.actor, f.gameData, f.classTables);
	assert.equal(check.can, true);
	assert.deepEqual(
		check.classes.map((c) => [c.name, c.level, c.newLevel]),
		[
			["FIGHTER", 4, 5],
			["MAGE", 4, 4],
		],
		"17000 each: the fighter's threshold is met, the mage's is not",
	);
	// the same XP on a SINGLE class is not divided at all
	const single = levelFixture({
		stats: { [IE.IE_CLASS]: 2, [IE.IE_LEVEL]: 4, [IE.IE_XP]: 34000 },
	});
	assert.deepEqual(
		canLevelUp(single.actor, single.gameData, single.classTables).classes.map((c) => c.newLevel),
		[6],
		"single class: the whole 34000 counts",
	);
});

test("r1652 W10-ITEM-6: a row whose MULTI mask is missing is single-classed, not split", () => {
	// an NPC-style row: the name has two components, classes.2da has no MULTI for it
	const f = levelFixture({
		classes: "2DA V1.0\n*\nMULTI MC_WAS_ID\nFIGHTER 0 2\nMAGE 0 1\nFIGHTER_MAGE * 0",
		stats: { [IE.IE_CLASS]: 3, [IE.IE_LEVEL]: 1, [IE.IE_LEVEL2]: 1, [IE.IE_XP]: 30000 },
	});
	const check = canLevelUp(f.actor, f.gameData, f.classTables);
	// GUICommon.py:359–366 → Multi[0] == 0, so LUCommon.py:143–145 checks the whole row
	// name against xplevel, which has no such row: no level-up (and no XP division).
	assert.equal(check.can, false);
	assert.equal(check.reason, "not-enough-xp");
});

test("r1652 W10-ITEM-6: the IWD2 arm uses IE_CLASSLEVELSUM, never a class split", () => {
	const seen = [];
	const f = levelFixture({
		stats: { [IE.IE_CLASS]: 2, [IE.IE_LEVEL]: 5, [IE.IE_XP]: 9000, [IE.IE_CLASSLEVELSUM]: 7 },
	});
	const denied = canLevelUp(f.actor, f.gameData, f.classTables, {
		isIWD2: true,
		ecl: 2,
		nextLevelExp: (levelSum, ecl) => {
			seen.push([levelSum, ecl]);
			return 12000;
		},
	});
	assert.deepEqual(seen, [[7, 2]], "GetNextLevelExp(levelsum, GetECL(actor))");
	assert.deepEqual(denied, { can: false, reason: "not-enough-xp" });
	const allowed = canLevelUp(f.actor, f.gameData, f.classTables, {
		isIWD2: true,
		nextLevelExp: () => 8000,
	});
	assert.equal(allowed.can, true);
	assert.deepEqual(
		allowed.classes.map((c) => [c.name, c.level, c.newLevel]),
		[["FIGHTER", 7, 8]],
		"one level for the whole character",
	);
});

test("r1652 W10-ITEM-6: the IWD2 arm names the missing service instead of guessing", () => {
	const f = levelFixture({ stats: { [IE.IE_CLASS]: 2, [IE.IE_LEVEL]: 5, [IE.IE_XP]: 9000 } });
	let check;
	const lines = captureLogs(() => {
		check = canLevelUp(f.actor, f.gameData, f.classTables, { isIWD2: true });
	});
	assert.deepEqual(check, { can: false, reason: "no-next-level-service" });
	assert.equal(
		lines.filter((line) => line.includes("GUIREC GetNextLevelExp service")).length,
		1,
		"rule 12",
	);
});

test("r1652 W10-ITEM-6: TNO levels off his own XP pool (IE_XP_MAGE), not the main XP", () => {
	const f = levelFixture({
		stats: {
			[IE.IE_CLASS]: 1, // MAGE
			[IE.IE_LEVEL]: 3, // the fighter slot
			[IE.IE_LEVEL2]: 3, // the mage slot
			[IE.IE_XP]: 0, // the fighter pool is empty
			[IE.IE_XP_MAGE]: 10000, // the mage pool buys level 4 (index 3 = 10000)
		},
	});
	const check = canLevelUp(f.actor, f.gameData, f.classTables, { isPST: true });
	assert.equal(check.can, true);
	assert.deepEqual(
		check.classes.map((c) => [c.name, c.level, c.newLevel]),
		[["MAGE", 3, 4]],
	);
	// without the PST flag the single-class path reads the (empty) main XP pool —
	// 0 XP against MAGE's 10000 is a refusal
	assert.equal(canLevelUp(f.actor, f.gameData, f.classTables).can, false);
});

// ── W10-OPC-1 / W10-OPC-2: fx_display_string (FXOpcodes.cpp:4522–4546) ─────

function displayStringDesc(ctx) {
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "DisplayString");
	assert.ok(desc, "DisplayString is registered (FXOpcodes.cpp:5888)");
	return desc;
}

function srcVector(strings) {
	return {
		isEmpty: () => strings.length === 0,
		randomRef: () => strings[0],
		strings,
	};
}

function displayTarget(overColor = null) {
	return {
		Pos: { x: 7, y: 9 },
		overColor,
		stateGet: () => 0,
		fxqueue: { hasEffectWithParamPair: () => false },
	};
}

test("r1652 W10-OPC-2: an SRC string list displays its strref and returns before the 2DA list", () => {
	const shown = [];
	const from2da = [];
	const desc = displayStringDesc({
		gameData: {
			SrcManager: { getSrc: () => srcVector([4242]) },
			getListFrom2DA: (ref) => {
				from2da.push(ref);
				return [999];
			},
		},
		displayStringCore: (target, strref, flags) => shown.push([target, strref, flags]),
	});
	const target = displayTarget();
	const effect = fx({ Resource: "mrttaunt", Parameter1: 1, Parameter2: 0x00ff00ff, IsVariable: 0 });
	const res = desc.fn(null, target, effect);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.deepEqual(
		shown,
		[[target, 4242, DSF.HEAD]],
		":4539 DisplayStringCore(target, str, DS_HEAD)",
	);
	assert.equal(effect.Parameter1, 4242, ":4538 — the strref lands in Parameter1");
	assert.deepEqual(from2da, [], ":4544 — the 2DA list is the other branch");
});

test("r1652 W10-OPC-1: the SRC branch tints the actor with Parameter2", () => {
	const desc = displayStringDesc({
		gameData: { SrcManager: { getSrc: () => srcVector([4242]) } },
		displayStringCore: () => {},
	});
	const target = displayTarget(new Color(0, 0, 0, 255));
	// :4540 — target->overColor = Color(fx->Parameter2); packed ARGB, Color(uint32)
	desc.fn(null, target, fx({ Resource: "mrttaunt", Parameter1: 1, Parameter2: 0x00ff0080 }));
	assert.deepEqual(
		[target.overColor.r, target.overColor.g, target.overColor.b, target.overColor.a],
		[0x00, 0xff, 0x00, 0x80],
	);
});

test("r1652 W10-OPC-1: a plain strref leaves the overhead colour alone", () => {
	// no Resource at all: the oracle never touches overColor on that path
	const shown = [];
	const desc = displayStringDesc({
		displayStringName: (strref, color, target) => shown.push([strref, color, target]),
	});
	const before = new Color(1, 2, 3, 4);
	const target = displayTarget(before);
	const res = desc.fn(
		null,
		target,
		fx({ Resource: "", Parameter1: 31337, Parameter2: 0xffffffff }),
	);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(shown.length, 1);
	assert.deepEqual(shown[0].slice(0, 2), [31337, GUIColors.WHITE], ":4553");
	assert.equal(target.overColor, before, "untouched");
});

test("r1652 W10-OPC-2: the IsVariable SRC path plays the string's sound, not the text", () => {
	const played = [];
	const shown = [];
	const desc = displayStringDesc({
		gameData: { SrcManager: { getSrc: () => srcVector([777]) } },
		getStringBlock: (strref) => ({ Sound: `snd${strref}` }),
		playSound: (ref, pos, preset, channel) => played.push([ref, pos, preset, channel]),
		displayStringCore: () => shown.push("text"),
	});
	const target = displayTarget();
	desc.fn(null, target, fx({ Resource: "mrttaunt", Parameter1: 1, IsVariable: 1 }));
	// :4534 — AudioPreset::Spatial, SFXChannel::Actions, target->Pos
	assert.deepEqual(played, [["snd777", target.Pos, AudioPreset.SPATIAL, SFXChannel.ACTIONS]]);
	assert.deepEqual(shown, [], "mrttaunt.src is placeholder text: sound only");
});

// ── W10-OPC-12: the PST handlers' dead seams ───────────────────────────────

function pstDesc(name, ctx) {
	const desc = buildPstOpcodes(ctx).find((d) => d.name === name);
	assert.ok(desc, `the PST table registers ${name} (PSTOpcodes.cpp:53–80)`);
	return desc;
}

test("r1652 W10-OPC-12: fx_detect_evil rewrites its duration through the local ConvertTiming", () => {
	const fanout = [];
	const queued = [];
	const desc = pstDesc("DetectEvil", {
		defaultTicksPerSec: 15,
		getGame: () => ({ gameTime: 0 }),
		createEffect: (ref, p1, p2, timing) => ({
			ref,
			Parameter1: p1,
			Parameter2: p2,
			TimingMode: timing,
		}),
		makeQueue: () => ({
			setOwner: (o) => queued.push(["owner", o]),
			addEffect: (effect) => queued.push(["effect", effect.Parameter1]),
			affectAllInRange: (...args) => fanout.push(args),
		}),
	});
	const targets = [];
	const target = {
		Pos: { x: 3, y: 4 },
		getCurrentArea: () => ({
			getActorCount: () => 1,
			getActor: () => targets[0],
			isVisibleLOS: () => true,
		}),
	};
	const effect = fx({
		Parameter1: 0,
		Parameter2: 0,
		CasterLevel: 2,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		FirstApply: 1,
	});
	desc.fn(target, target, effect);
	// ConvertTiming (PSTOpcodes.cpp:735–743): (50 + 25*level) seconds → ticks, INSTANT_LIMITED
	assert.equal(effect.Duration, 100 * 15, "50 + 25*2 seconds in ticks");
	assert.equal(effect.TimingMode, FX_DURATION.INSTANT_LIMITED);
	// the throwaway queue is owned by the caster and seeded with the new pulse (:1195–1201)
	assert.deepEqual(queued[0], ["owner", target]);
	assert.equal(typeof queued[1][1], "number", "the Color:BriefRGB pulse is queued");
	assert.equal(fanout.length, 1);
	assert.deepEqual(fanout[0].slice(2), [
		8, // (0x08031e0a & 0xff000000) >> 24 — alignment
		3, // (0x08031e0a & 0xff0000) >> 16 — evil
		100, // (0x08031e0a & 0xff) * 10 — range
		target,
	]);
});

test("r1652 W10-OPC-12: StopAllAction stops time on the live Game, not on a dead seam", () => {
	const stopped = [];
	const desc = pstDesc("StopAllAction", {
		getGame: () => ({ gameTime: 0, timeStop: (owner, end) => stopped.push([owner, end]) }),
	});
	desc.fn(null, null, fx({ Parameter2: 0 }));
	desc.fn(null, null, fx({ Parameter2: 1 }));
	// PSTOpcodes.cpp:1146–1150 — Parameter2 ? 0 : 0xffffffff
	assert.deepEqual(stopped, [
		[null, 0xffffffff],
		[null, 0],
	]);
});

test("r1652 W10-OPC-12: MoveView asks the Game for the area and names the missing timer", () => {
	const scrolls = [];
	const area = { id: "AR0602" };
	const desc = pstDesc("MoveView", {
		getGame: () => ({ gameTime: 0, getCurrentArea: () => area }),
		setMoveViewPort: (pos, speed, center) => scrolls.push([pos, speed, center]),
	});
	desc.fn(null, null, fx({ Pos: { x: 100, y: 200 }, Parameter1: 40 }));
	assert.deepEqual(scrolls, [[{ x: 100, y: 200 }, 40, true]], "PSTOpcodes.cpp:1113");
	// no map → no scroll, and no log
	const noMap = pstDesc("MoveView", { getGame: () => ({ getCurrentArea: () => null }) });
	const silent = captureLogs(() =>
		noMap.fn(null, null, fx({ Pos: { x: 1, y: 2 }, Parameter1: 4 })),
	);
	assert.equal(silent.filter((line) => line.includes("SetMoveViewPort")).length, 0);
	// a host with no timer must not silently drop the scroll (rule 12)
	const lines = captureLogs(() =>
		pstDesc("MoveView", { getGame: () => ({ getCurrentArea: () => area }) }).fn(
			null,
			null,
			fx({ Pos: { x: 1, y: 2 }, Parameter1: 4 }),
		),
	);
	assert.equal(lines.filter((line) => line.includes("no SetMoveViewPort service")).length, 1);
});
