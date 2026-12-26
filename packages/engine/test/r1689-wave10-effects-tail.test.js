// SPDX-License-Identifier: GPL-2.0-or-later
// r1689 wave-10 effects-tail LOW pins:
//   W10-ITEM-7  the core dualClass strips the old class's casting (DualClass.py:167–172)
//   W10-ITEM-8  ReactivateBaseClass lives in the core and levelUpActor runs it
//               (LevelUp.py:485–491, :506–601)
//   W10-ITEM-15 the item caster level is the miscrule read (Item.cpp:66) and the Damage
//               opcode an effects.ids lookup that reports a missing seam (Item.cpp:255)
//   W10-OPC-17  the DisplayString over-colour law and the V1 Parameter1 width are pinned
//               (FXOpcodes.cpp:4540, EFFImporter.cpp:87–88)
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { readEffectV1 } from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { dualClass } from "../src/core/DualClass.js";
import { canLevelUp, levelUpActor, reactivateBaseClass } from "../src/core/LevelUp.js";
import { OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/core/Spellbook.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

/** Collect log lines while `fn` runs. */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`),
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

// --- a minimal BG2-shaped game data for the dual-class paths -----------------

/** class → id, both directions (tables.id2ClassName / tables.className2ID). */
const TABLES = {
	id2ClassName: { 1: "FIGHTER", 2: "MAGE", 3: "MAGE_FIGHTER" },
	className2ID: { FIGHTER: 1, MAGE: 2, MAGE_FIGHTER: 3 },
};

/** The `classes` row shape canLevelUp/dualClass/canDualClass read. */
function classesTable(overrides = {}) {
	const rows = {
		FIGHTER: { MULTI: "*", SAVE: "savethrow", MC_WAS_ID: 8, CLASSID: 1 },
		MAGE: { MULTI: "*", SAVE: "savethrow", MC_WAS_ID: 16, CLASSID: 2 },
		MAGE_FIGHTER: { MULTI: "3", SAVE: "savethrow", MC_WAS_ID: 0, CLASSID: 0 },
		...overrides,
	};
	const names = Object.keys(rows);
	const at = (row, col) => {
		const name = typeof row === "number" ? names[row] : row;
		const key = typeof col === "number" ? ["MULTI", "SAVE", "CLASSID", "MC_WAS_ID"][col] : col;
		return rows[name]?.[key];
	};
	return {
		getRowCount: () => names.length,
		getRowName: (i) => names[i],
		getRowIndex: (n) => names.indexOf(n),
		getColumnIndex: (c) => (c === "MULTI" ? 0 : c === "SAVE" ? 1 : c === "CLASSID" ? 2 : 3),
		getColumnName: (c) => ["MULTI", "SAVE", "CLASSID", "MC_WAS_ID"][c] ?? "",
		queryField: (row, col) => at(row, col) ?? "*",
		queryFieldSigned: (row, col) => Number(at(row, col) ?? 0) || 0,
		queryFieldUnsigned: (row, col) => {
			const v = at(row, col);
			return v === "*" || v === undefined ? 0 : Number(v) || 0;
		},
	};
}

function twoDa(get) {
	return {
		queryField: (r, c) => get(r, c) ?? "*",
		queryFieldSigned: (r, c) => Number(get(r, c) ?? 0) || 0,
	};
}

/** A spellbook stand-in with the four methods DualClass/ReactivateBaseClass use. */
function stubBook() {
	const book = {
		wizard: [3, 2, 1, 1, 1, 1, 1, 1, 1],
		priestSlots: [1, 1, 1, 1, 1, 1, 1],
		known: [{ SpellResRef: "SPPR101" }, { SpellResRef: "SPPR204" }],
		slots: { 3: [2] },
		setMemorizableSpellsCount(value, type, level) {
			if (type === IE_SPELL_TYPE_WIZARD) book.wizard[level] = value;
			else book.priestSlots[level] = value;
		},
		getMemorizableSpellsCount(type, level) {
			return type === IE_SPELL_TYPE_WIZARD ? book.wizard[level] : book.priestSlots[level];
		},
		getKnownSpellsCount(type, level) {
			return type === IE_SPELL_TYPE_PRIEST && level === 0 ? book.known.length : 0;
		},
		getKnownSpell(type, level, index) {
			return book.known[index];
		},
		removeKnownSpell(spell) {
			const i = book.known.indexOf(spell);
			if (i >= 0) book.known.splice(i, 1);
		},
	};
	return book;
}

/** An Actor whose class is a PC class (hasPlayerClass → getClassLevelInfo, Actor.cpp:10649). */
function pcActor() {
	const actor = new Actor({
		gameData: { getClassLevelInfo: () => ({ playerClass: true, multiclass: 0 }) },
	});
	actor.setBase(IE.IE_CLASS, 1);
	return actor;
}

/** The canDualClass prerequisites: a single-class level-2+ fighter who may become a mage. */
function dualEligibleActor(baseLevel = 3) {
	const actor = pcActor();
	actor.setBase(IE.IE_RACE, 1);
	actor.setBase(IE.IE_LEVEL, baseLevel);
	actor.setBase(IE.IE_XP, 0);
	actor.spellbook = stubBook();
	actor.applyKit = () => {};
	actor.ToHit = { SetBase: (v) => (actor.baseToHit = v) };
	actor.inventory = { enforceUsability: () => {} };
	return actor;
}

function dualGameData(extra = {}) {
	const tables = {
		racedata: { queryField: () => "1" },
		racetext: { getRowCount: () => 1, queryFieldSigned: () => 1, getRowName: () => "HUMAN" },
		kitlist: null,
		dualclas: {
			getRowIndex: () => 0,
			getColumnCount: () => 2,
			queryFieldSigned: (_r, c) => (c === 1 ? 1 : 0),
			getColumnName: (c) => (c === 1 ? "MAGE" : "FIGHTER"),
		},
		aligns: { getRowCount: () => 1, queryField: (_r, c) => (c === 3 ? "0" : "N_N") },
		alignmnt: { queryFieldSigned: () => 1 },
		classes: classesTable(),
		// thac0 rows are ZERO-BASED class ids and the level-1 column is 0 (DualClass.py:229
		// `GetValue(NewClassId - 1, 0)`), so MAGE (CLASSID 2) reads row 1 / column 0.
		thac0: {
			queryField: () => 5,
			queryFieldSigned: (row, col) =>
				row === 1 && col === 0 ? 19 : row === 0 && col === 0 ? 20 : Number.NaN,
		},
		savethrow: { queryFieldSigned: () => 10 },
		...extra,
	};
	return { loadTable: (n) => tables[n] ?? null, getMiscRule: () => 0 };
}

test("W10-ITEM-7: dualClass strips the old class's casting (DualClass.py:167–172)", () => {
	const actor = dualEligibleActor();
	const gameData = dualGameData();
	const check = dualClass(actor, gameData, TABLES, "MAGE");
	assert.equal(check.ok, true, check.reason);
	assert.deepEqual(actor.spellbook.wizard, [0, 0, 0, 0, 0, 0, 0, 0, 0], "wizard slots zeroed");
	assert.deepEqual(actor.spellbook.known, [], "known priest spells forgotten");
	assert.deepEqual(actor.spellbook.priestSlots, [0, 0, 0, 0, 0, 0, 0], "priest slots zeroed");
	assert.equal(actor.baseToHit, 19, "new THAC0 = thac0 row (CLASSID-1), column 0 (:229)");

	// the NewMageSpells pick keeps the wizard slots (the dual flow already granted them)
	const keep = dualEligibleActor();
	assert.equal(dualClass(keep, gameData, TABLES, "MAGE", { newMageSpells: true }).ok, true);
	assert.deepEqual(keep.spellbook.wizard, [3, 2, 1, 1, 1, 1, 1, 1, 1], "wizard slots untouched");
	assert.deepEqual(keep.spellbook.known, [], "priest spells still forgotten");

	// a caller with no spellbook is reported, never silently skipped
	const bare = dualEligibleActor();
	bare.spellbook = null;
	const lines = captureLogs(() => dualClass(bare, gameData, TABLES, "MAGE"));
	assert.match(lines.join("\n"), /no spellbook/);
});

test("W10-ITEM-8: ReactivateBaseClass restores profs, THAC0, saves and slots", () => {
	const actor = new Actor({});
	actor.setBase(IE.IE_CLASS, 3);
	actor.setBase(IE.IE_TOHIT, 15);
	for (let i = 0; i < 5; i++) actor.setBase(IE.IE_SAVEVSDEATH + i, 12);
	actor.spellbook = stubBook();
	actor.spellbook.wizard = [0, 0, 0, 0, 0, 0, 0, 0, 0];
	const applied = [];
	const gameData = {
		loadTable: (n) =>
			({
				// bg2/ee weapprof: the first 8 rows are the bg1 block
				weapprof: {
					getRowCount: () => 10,
					queryFieldSigned: (row) =>
						row === 8 ? IE.IE_PROFICIENCYLONGSWORD : IE.IE_PROFICIENCYLONGBOW,
				},
				// LevelUp.py:552 — `ThacoTable.GetValue(Classes[1]-1, Level[1]-1)`: a ROW index of the
				// old class's CLASSID minus one (FIGHTER is CLASSID 1 in TABLES) and a COLUMN index of
				// level-1 (LVL34-1, r2128).
				thac0: {
					getRowCount: () => 20,
					queryFieldSigned: (row, col) => (row === 0 && col === 4 ? 9 : 99),
				},
				classes: classesTable(),
				savethrow: { queryFieldSigned: (row) => 10 + row },
				clskills: twoDa((_r, c) => (c === "MAGESPELL" ? "mxsp1" : "*")),
				mxsp1: { queryFieldSigned: (row, level) => (row === 4 && level === 0 ? 3 : 0) },
			})[n] ?? null,
	};
	// the stored proficiency rank lives in the hi bits: 3 levels picked, 1 active
	actor.setBase(IE.IE_PROFICIENCYLONGSWORD, (3 << 3) | 1);
	const restored = reactivateBaseClass(
		actor,
		gameData,
		TABLES,
		{ name: "FIGHTER", level: 5 },
		{
			isBG2OrEE: true,
			applyNamedEffect: (target, name, p1, p2) => applied.push([target === actor, name, p1, p2]),
		},
	);
	assert.deepEqual(restored, { name: "FIGHTER", level: 5 });
	assert.deepEqual(applied, [[true, "Proficiency", (3 << 3) | 3, IE.IE_PROFICIENCYLONGSWORD]]);
	assert.equal(actor.getBase(IE.IE_TOHIT), 9, "the better THAC0 wins (LevelUp.py:552–557)");
	assert.deepEqual(
		[0, 1, 2, 3, 4].map((i) => actor.getBase(IE.IE_SAVEVSDEATH + i)),
		[10, 11, 12, 12, 12],
		"each save keeps the lower value",
	);
	assert.equal(
		actor.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0),
		3,
		"the old mage's level-1 slots are back",
	);
});

test("W10-ITEM-8: levelUpActor no longer discards the reactivation", () => {
	// a dual-classed fighter(3) → mage(2) whose mage XP reaches level 4: the base class
	// overtakes, so prepareLevelUpActor reports the reactivation and the atomic entry
	// must RUN it (the port used to compute it and throw it away).
	const actor = pcActor();
	actor.setBase(IE.IE_CLASS, 3); // the MAGE_FIGHTER combined row
	actor.setBase(IE.IE_MC_FLAGS, 8); // MC_WAS_FIGHTER: one bit → dual-classed
	actor.setBase(IE.IE_LEVEL, 2); // the active MAGE level
	actor.setBase(IE.IE_LEVEL2, 3); // the inactive FIGHTER level
	actor.setBase(IE.IE_XP, 6000);
	actor.spellbook = stubBook();
	const xplevel = {
		getRowIndex: (n) => (n === "MAGE_FIGHTER" ? 0 : n === "MAGE" ? 1 : -1),
		getColumnCount: () => 10,
		queryFieldSigned: (_r, i) => i * 1000,
	};
	const gameData = {
		loadTable: (n) =>
			({
				xplevel,
				classes: classesTable(),
				hpclass: { queryField: (name) => `hp_${name.toLowerCase()}` },
				hp_mage: {
					getRowCount: () => 10,
					queryFieldSigned: (row, col) => (col === 0 ? 4 : col === 1 ? 1 : 0),
				},
				hpconbon: { queryFieldSigned: () => 1 },
				clskills: twoDa((_r, c) => (c === "SAVE" ? "*" : "*")),
				savethrow: { getColumnCount: () => 10, queryFieldSigned: () => 10 },
				thac0: { getColumnCount: () => 10, queryFieldSigned: () => 10 },
				lore: { queryFieldUnsigned: () => 1, queryFieldSigned: () => 1 },
				weapprof: { getRowCount: () => 0, queryFieldSigned: () => 0 },
			})[n] ?? null,
	};
	const check = canLevelUp(actor, gameData, TABLES, {});
	assert.equal(check.can, true, check.reason);
	const result = levelUpActor(actor, gameData, TABLES, {
		isBG2OrEE: true,
		applyNamedEffect: () => {},
	});
	assert.ok("reactivated" in result, "the atomic entry reports the reactivation");
	assert.deepEqual(result.reactivated, { name: "FIGHTER", level: 3 }, "and it ran");
});

test("W10-ITEM-15: the item caster level is the game-data misc rule", () => {
	const item = new Item();
	item.equipping_features = [Object.assign(new Effect(), { Target: 0, Opcode: 1 })];
	const fromRule = item.getEffectBlock(null, { x: 0, y: 0 }, -1, 0, 0, {
		gameData: { getMiscRule: (name) => (name === "ITEM_CASTERLEVEL" ? 17 : 0) },
	});
	assert.equal(fromRule.effects[0].CasterLevel, 17, "GetMiscRule(ITEM_CASTERLEVEL), not a literal");
	// an explicit caller value (boot's itemServices) still wins
	const explicit = item.getEffectBlock(null, { x: 0, y: 0 }, -1, 0, 0, { casterLevel: 4 });
	assert.equal(explicit.effects[0].CasterLevel, 4);
	// neither: the documented BG2 default, reported once
	const lines = captureLogs(() => item.getEffectBlock(null, { x: 0, y: 0 }, -1, 0, 0, {}));
	assert.match(lines.join("\n"), /ITEM_CASTERLEVEL/);
});

test("W10-ITEM-15: an unwired resolveEffect seam is reported, not silently BG2", () => {
	const item = new Item();
	const header = { features: [Object.assign(new Effect(), { Opcode: 12, Parameter2: 1 << 16 })] };
	const lines = captureLogs(() => item.getDamageOpcodesDetails(header, {}));
	assert.match(lines.join("\n"), /resolveEffect seam missing/);
	// with the seam, the opcode comes from effects.ids and no report is made
	const quiet = captureLogs(() =>
		item.getDamageOpcodesDetails(header, {
			resolveEffect: () => 12,
			damageInfo: () => new Map([[1, { strref: 5 }]]),
			getString: () => "crushing",
		}),
	);
	assert.equal(
		quiet.filter((l) => /resolveEffect seam missing/.test(l)).length,
		0,
		"no report when the seam exists",
	);
});

test("W10-OPC-17: the DisplayString over-colour is Parameter2 and V1 Parameter1 is unsigned", () => {
	// FXOpcodes.cpp:4540 — `target->overColor = Color(fx->Parameter2)` is the only writer
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(
		buildFxOpcodes({
			resolveEffect: (name) => (name === "DisplayString" ? 0x8b : -1),
			gameData: { SrcManager: { getSrc: () => null }, getListFrom2DA: () => [] },
			displayStringName: () => {},
		}),
	);
	reg.init({ 139: "DisplayString" }, { hasFeature: () => false });
	const disp = reg.findEffect("DisplayString");
	let overColor = null;
	const target = {
		stateGet: () => 0,
		set overColor(v) {
			overColor = v;
		},
		get overColor() {
			return overColor;
		},
		fxqueue: { hasEffectWithParamPair: () => false },
	};
	// a SRC list with one entry drives the SRC branch, which writes the tint
	const srcList = { isEmpty: () => false, randomRef: () => 4711 };
	const svc = new OpcodeRegistry();
	svc.registerOpcodes(
		buildFxOpcodes({
			resolveEffect: (name) => (name === "Protection:DisplayString" ? 0xa6 : -1),
			gameData: { SrcManager: { getSrc: () => srcList }, getListFrom2DA: () => [] },
			resolveString: (ref) => ({ Sound: "snd", Text: `str${ref}` }),
			getStringBlock: () => ({ Sound: "snd" }),
			displayStringCore: () => {},
		}),
	);
	svc.init({ 139: "DisplayString" }, { hasFeature: () => false });
	const desc = svc.findEffect("DisplayString");
	const effect = Object.assign(new Effect(), { Resource: "MRSKEL.src", Parameter2: 0x123456 });
	desc.fn(null, target, effect);
	const expected = new Color(0x123456);
	assert.deepEqual(
		{ r: overColor.r, g: overColor.g, b: overColor.b },
		{ r: expected.r, g: expected.g, b: expected.b },
		"overColor is Color(Parameter2) (FXOpcodes.cpp:4540)",
	);
	// and not Parameter1 (the strref): a different tint must give a different colour
	const other = new Color(0x00ff00);
	assert.notDeepEqual(
		{ r: overColor.r, g: overColor.g, b: overColor.b },
		{ r: other.r, g: other.g, b: other.b },
	);
	assert.equal(effect.Parameter1, 4711, "and Parameter1 records the chosen strref");
	assert.ok(disp, "the plain registry resolves DisplayString too");

	// EFFImporter.cpp:87–88 — a V1 Parameter1 is an ieDword: 0x80000000 stays positive
	const bytes = new Uint8Array(48);
	new DataView(bytes.buffer).setUint32(4, 0x8000_0001, true);
	const v1 = readEffectV1(new MemoryStream("v1", bytes), 0);
	assert.equal(v1.parameter1, 0x8000_0001, "unsigned, not a negative int");
});

test("W10-ITEM-15: the Spellbook stand-in matches the core API this batch uses", () => {
	// a guard so the pins above cannot silently drift from the real class surface
	const book = new Spellbook();
	for (const name of [
		"setMemorizableSpellsCount",
		"getMemorizableSpellsCount",
		"getKnownSpellsCount",
		"getKnownSpell",
		"removeKnownSpell",
	])
		assert.equal(typeof book[name], "function", `${name} must exist (Spellbook.cpp)`);
	assert.equal(typeof FX_DURATION.INSTANT_PERMANENT, "number");
});
