// SPDX-License-Identifier: GPL-2.0-or-later
// r1993 — iwd2/Spells.py (the level-up spell step) and the Spellbook helpers it drives:
// UnsetupSpellLevels, GetLearnableDomainSpells, GetIWD2Spells, LearnPriestSpell(s), LearnAnySpells.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE_SPL } from "@gemrb-js/formats/core/Spell.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { CREItem, IE_INV_ITEM } from "../src/core/Inventory.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import {
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_DRUID,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_WIZARD,
	LSR_KNOWN,
	LSR_LEVEL,
	LSR_OK,
	Spellbook,
} from "../src/core/Spellbook.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { LEVELS, learnAnySpells } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { setupSpellsWindow } from "../src/GUIScripts/iwd2/Spells.js";
import {
	cannotLearnSlotSpell,
	getIWD2Spells,
	getLearnableDomainSpells,
	getLearnablePriestSpells,
	learnFromScroll,
	learnPriestSpell,
	learnPriestSpells,
	unsetupSpellLevels,
} from "../src/GUIScripts/Spellbook.js";

/* ---------------------------------------------------------------- fixtures */

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "", context: m.context ?? "" });
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

/** A 2DA stand-in with the read surface the ported helpers use. */
function table(columns, rowsByName) {
	const names = Object.keys(rowsByName);
	const stub = {
		columns,
		getRowCount: () => names.length,
		getColumnCount: () => columns.length,
		getRowName: (i) => names[i] ?? null,
		getRowIndex: (name) => names.indexOf(String(name)),
		getColumnIndex: (name) => columns.indexOf(String(name)),
		queryField: (row, col) => {
			const key = typeof row === "number" ? names[row] : String(row);
			const values = rowsByName[key];
			if (!values) return "";
			const name = typeof col === "number" ? columns[col] : String(col);
			const value = values[name];
			return value === undefined ? "" : String(value);
		},
		queryFieldSigned: (row, col) => Number(stub.queryField(row, col)) || 0,
		queryFieldUnsigned: (row, col) => Number(stub.queryField(row, col)) >>> 0,
		findTableValue: (col, value, start = 0) => {
			for (let i = start; i < names.length; i++) {
				if (String(rowsByName[names[i]][col]) === String(value)) return i;
			}
			return -1;
		},
	};
	return stub;
}

/**
 * IWD2's classes.2da, shaped like the shipped one: base classes carry `CLASS` 0 and the kit rows
 * point their `CLASS` at the base class' `CLASSID`. `BARBARIAN` carries `CLASS` 7, which is the
 * first-kit marker `GUICommonWindows.GetKitIndex` offsets from (GUICommonWindows.py:113–119).
 */
function classesTable() {
	return table(["CLASS", "CLASSID", "TOHIT"], {
		FIGHTER: { CLASS: 0, CLASSID: 1, TOHIT: "BAATMK" },
		CLERIC: { CLASS: 0, CLASSID: 2, TOHIT: "BAATMK" },
		WIZARD: { CLASS: 0, CLASSID: 3, TOHIT: "BAATMK" },
		SORCERER: { CLASS: 0, CLASSID: 4, TOHIT: "BAATMK" },
		DRUID: { CLASS: 0, CLASSID: 5, TOHIT: "BAATMK" },
		BARBARIAN: { CLASS: 7, CLASSID: 6, TOHIT: "BAATMK" },
		LATHANDER: { CLASS: 2, CLASSID: 64, TOHIT: "BAATMK" },
		ILMATER: { CLASS: 2, CLASSID: 32, TOHIT: "BAATMK" },
	});
}

function classSkillsTable(over = {}) {
	const noBook = { MAGESPELL: "*", CLERICSPELL: "*", SPLTYPE: 0, BOOKTYPE: 0 };
	return table(["MAGESPELL", "CLERICSPELL", "SPLTYPE", "BOOKTYPE"], {
		FIGHTER: { ...noBook },
		// the cleric's book type is IE_IWD2_SPELL_CLERIC, and the walk below is column 1
		CLERIC: { MAGESPELL: "*", CLERICSPELL: "mxplclr", SPLTYPE: 1, BOOKTYPE: 0 },
		LATHANDER: { MAGESPELL: "*", CLERICSPELL: "mxplclr", SPLTYPE: 1, BOOKTYPE: 0 },
		ILMATER: { MAGESPELL: "*", CLERICSPELL: "mxplclr", SPLTYPE: 1, BOOKTYPE: 0 },
		WIZARD: { MAGESPELL: "mxplwiz", CLERICSPELL: "*", SPLTYPE: 6, BOOKTYPE: 0 },
		SORCERER: { MAGESPELL: "mxplsor", CLERICSPELL: "*", SPLTYPE: 5, BOOKTYPE: 2 },
		DRUID: { MAGESPELL: "*", CLERICSPELL: "mxpldru", SPLTYPE: 2, BOOKTYPE: 0 },
		...over,
	});
}

/** The nine-level memorisation table every book shares (`mxplclr`, `mxplwiz`, …). */
function slotsTable(perLevel = 1) {
	const columns = [];
	const row = {};
	for (let i = 1; i <= 9; i++) {
		columns.push(String(i));
		row[String(i)] = perLevel;
	}
	return table(columns, { 1: row });
}

/** `listspll`: level 1 spells in column 0 (wizard books) and column 1 (cleric books). */
function listspllTable() {
	// SPLTYPE is a *column index*, so the numbered columns must run 0..10 in order
	return table(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "SPELL_RES_REF"], {
		SPWI101: { 0: 1, 1: 0, 6: 1, SPELL_RES_REF: "SPWI101" },
		SPWI102: { 0: 1, 1: 0, 6: 1, SPELL_RES_REF: "SPWI102" },
		SPWI103: { 0: 1, 1: 0, 6: 1, SPELL_RES_REF: "SPWI103" },
		SPPR101: { 0: 0, 1: 1, 6: 0, SPELL_RES_REF: "SPPR101" },
		SPPR103: { 0: 0, 1: 1, 6: 0, SPELL_RES_REF: "SPPR103" },
		SPPR201: { 0: 0, 1: 2, 6: 0, SPELL_RES_REF: "SPPR201" },
	});
}

const SPELLS = {
	SPWI101: { PrimaryType: 3, ExclusionSchool: 0, SpellLevel: 1 }, // 1 << (3+5) = 256
	SPWI102: { PrimaryType: 1, ExclusionSchool: 0, SpellLevel: 1 }, // 1 << (1+5) = 64
	SPWI103: { PrimaryType: 2, ExclusionSchool: 64, SpellLevel: 1 },
	SPPR101: { PrimaryType: 0, ExclusionSchool: 0, SpellLevel: 1 },
	SPPR103: { PrimaryType: 0, ExclusionSchool: 0, SpellLevel: 1 },
	SPPR201: { PrimaryType: 2, ExclusionSchool: 0, SpellLevel: 2 },
};

function installTables(over = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => over[name] ?? table(["X"], { ROW: { X: 0 } }),
	});
	return over;
}

/** A spellbook stand-in that records what the ported helpers ask it to do. */
function makeBook({ known = {}, slots = {} } = {}) {
	const counts = [];
	const slotMap = new Map(Object.entries(slots));
	const knownMap = new Map(Object.entries(known).map(([k, v]) => [k, [...v]]));
	const learned = [];
	const memorized = [];
	const book = {
		counts,
		learned,
		memorized,
		getKey: (type, level) => `${type}:${level}`,
		setMemorizableSpellsCount(value, type, level) {
			counts.push([value, type, level]);
			slotMap.set(book.getKey(type, level), value);
		},
		getMemorizableSpellsCount(type, level) {
			return slotMap.get(book.getKey(type, level)) ?? 0;
		},
		getKnownSpellsCount(type, level) {
			return (knownMap.get(book.getKey(type, level)) ?? []).length;
		},
		getKnownSpell(type, level, i) {
			const ref = (knownMap.get(book.getKey(type, level)) ?? [])[i];
			return ref ? { SpellResRef: ref } : null;
		},
		memorizeSpell(spell /* updatePersonal */) {
			memorized.push(spell.SpellResRef);
			return true;
		},
		learnSpell(ref, ...rest) {
			learned.push([ref, ...rest]);
			return 0;
		},
	};
	return book;
}

function fakeSvc({ vars = {}, base = {}, tables = {}, book = makeBook(), gameType = "iwd2" } = {}) {
	const varMap = new Map(Object.entries(vars));
	const writes = [];
	const scripts = [];
	const loads = [];
	const memorized = [];
	const actor = {
		Tag: "PC",
		spellbook: book,
		getStat: (stat) => base[stat] ?? 0,
		getBase: (stat) => base[stat] ?? 0,
		setBase: (stat, value) => {
			base[stat] = value;
		},
		setStat: (stat, value) => {
			base[stat] = value;
		},
		createDerivedStats: () => {},
		// Actor::LearnSpell (Actor.cpp:6445–6485) is what GemRB.LearnSpell reaches
		learnSpell: (ref, ...rest) => book.learnSpell(ref, ...rest),
	};
	const loadTable = (name) => {
		loads.push(name);
		return tables[name] ?? null;
	};
	const svc = {
		gameType,
		actor,
		writes,
		scripts,
		loads,
		memorized,
		varMap,
		book,
		tables,
		get game() {
			return { findPC: (id) => (id === 1 ? actor : null) };
		},
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		getVar: (name) => varMap.get(name) ?? 0,
		GetPlayerStat: (who, stat) => base[stat] ?? 0,
		getPlayerStat: (who, stat) => base[stat] ?? 0,
		SetPlayerStat: (who, stat, value) => writes.push([stat, value]),
		GameGetSelectedPCSingle: () => actor,
		SetNextScript: (name) => scripts.push(name),
		setNextScript: (name) => scripts.push(name),
		LoadTable: loadTable,
		gameData: { loadTable, exists: () => false },
		getSpell: (ref) => SPELLS[ref] ?? null,
		GetMemorizableSpellsCount: (who, type, level) => book.getMemorizableSpellsCount(type, level),
		SetMemorizableSpellsCount: (who, value, type, level) => {
			memorized.push([value, type, level]);
			book.setMemorizableSpellsCount(value, type, level);
		},
		MemorizeSpell: (who, type, level, index) => memorized.push(["memo", type, level, index]),
		HasFeat: () => 0,
		hasResource: () => false,
		LoadWindow: () => null,
	};
	return svc;
}

/* -------------------------------------------------- UnsetupSpellLevels (:664–674) */

test("Spellbook.py:677–687 — UnsetupSpellLevels zeroes every memorisable slot of the book", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		mxplclr: slotsTable(3),
	};
	installTables(tables);
	const svc = fakeSvc({ tables });
	const pc = svc.actor;
	unsetupSpellLevels(pc, "mxplclr", IE_IWD2_SPELL_DOMAIN, 1, svc);
	// nine columns, one zero write each, all on the domain book
	assert.equal(svc.book.counts.length, 9);
	for (const [value, type, level] of svc.book.counts) {
		assert.equal(value, 0);
		assert.equal(type, IE_IWD2_SPELL_DOMAIN);
		assert.ok(level >= 0 && level < 9);
	}
});

test("Spellbook.py:679–682 — a missing MXSPLDRU zeroes the shared priest table instead", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		MXSPLPRS: slotsTable(1),
	};
	installTables(tables);
	const svc = fakeSvc({ tables, gameType: "bg2" });
	unsetupSpellLevels(svc.actor, "MXSPLDRU", IE_SPELL_TYPE_WIZARD, 1, svc);
	assert.deepEqual(svc.loads, ["MXSPLPRS"], "the fallback table is the one that is zeroed");
	assert.equal(svc.book.counts.length, 9);
});

/* --------------------------------------------- GetLearnableDomainSpells (:562–588) */

test("Spellbook.py:575–601 — the domain column is offset from the first cleric kit", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		listdomn: table(["0", "1", "DOMAIN_RESREF"], {
			SPPR101: { 0: 1, 1: 0, DOMAIN_RESREF: "SPPR101" },
			SPPR102: { 0: 1, 1: 0, DOMAIN_RESREF: "SPPR102" },
			SPPR201: { 0: 2, 1: 0, DOMAIN_RESREF: "SPPR201" },
		}),
	};
	installTables(tables);
	// kit 64 is LATHANDER, the first cleric kit (classes.2da row 6) → column 0
	const svc = fakeSvc({ tables, base: { [IE.IE_KIT]: 64 } });
	assert.deepEqual(getLearnableDomainSpells(svc.actor, 1, "CLERIC", svc), ["SPPR101", "SPPR102"]);
	// level 2 gets the second-level domain spell only
	assert.deepEqual(getLearnableDomainSpells(svc.actor, 2, "CLERIC", svc), ["SPPR201"]);
});

test("Spellbook.py:586–589 — a cleric without a kit bails out instead of reading column 0", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		listdomn: table(["0", "DOMAIN_RESREF"], { SPPR101: { 0: 1, DOMAIN_RESREF: "SPPR101" } }),
	};
	installTables(tables);
	const svc = fakeSvc({ tables, base: { [IE.IE_KIT]: 0 } });
	const lines = captureLogs(() => {
		assert.deepEqual(getLearnableDomainSpells(svc.actor, 1, "CLERIC", svc), []);
	});
	assert.ok(
		lines.some((l) => l.message.includes("couldn't determine the kit")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

/* ----------------------------------------------------- GetIWD2Spells (:464–513) */

test("Spellbook.py:467–516 — a cleric reads listspll's SPLTYPE column and drops the kit", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		listspll: listspllTable(),
	};
	installTables(tables);
	const svc = fakeSvc({ tables });
	// baseClass is the CLASSID; kit 64 would mark a specialist school on a wizard only
	const pairs = getIWD2Spells(64, 0, 1, 2, svc);
	assert.deepEqual(pairs, [
		["SPPR101", 1],
		["SPPR103", 1],
	]);
});

test("Spellbook.py:477–488, :500–509 — a wizard's excluded and specialist schools", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		listspll: listspllTable(),
		magesch: table(["KIT", "EXCLUSION"], { NECRO: { KIT: 64, EXCLUSION: 256 } }),
	};
	installTables(tables);
	const svc = fakeSvc({ tables });
	// kit 64 excludes school 3 (1 << (3+5)) and specialises in school 1 (1 << (1+5))
	assert.deepEqual(getIWD2Spells(64, 0, 1, 3, svc), [
		["SPWI101", 0],
		["SPWI102", 2],
		["SPWI103", 1], // school 2 is neither excluded (256) nor the specialist's (64)
	]);
	// an unkitted wizard gets the plain list, with the alignment usability bits applied
	assert.deepEqual(getIWD2Spells(0, 64, 1, 3, svc), [
		["SPWI101", 1],
		["SPWI102", 1],
		["SPWI103", 0], // 64 & ExclusionSchool (64) — unusable
	]);
});

/* ------------------------------------------- LearnPriestSpell(s) (:738–768) */

test("Spellbook.py:751–761 — the three LearnPriestSpell forms", () => {
	installTables({ classes: classesTable(), clskills: classSkillsTable() });
	const svc = fakeSvc({});
	const pc = svc.actor;
	// IWD2 domain: the book type *and* the level are named
	learnPriestSpell(pc, "SPPR101", IE_IWD2_SPELL_DOMAIN, 2, svc);
	// IWD2 plain: the book type only
	learnPriestSpell(pc, "SPPR101", IE_IWD2_SPELL_CLERIC, 2, svc);
	// classic: LearnSpell(pc, spell) — the defaults plus the binding's -1 (all books) mask
	learnPriestSpell(pc, "SPPR101", 0x4000, 2, fakeSvc({ gameType: "bg2" }));
	assert.deepEqual(svc.book.learned, [
		["SPPR101", 0, 128, 2], // 1 << IE_IWD2_SPELL_DOMAIN
		["SPPR101", 0, 2], // 1 << IE_IWD2_SPELL_CLERIC
		["SPPR101", 0, -1], // the classic form: LearnSpell's defaults, the all-books mask
	]);
});

test("Spellbook.py:762–781 — on IWD2 the third argument is the book type, capped at 9", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		listspll: listspllTable(),
		aligns: table(["3", "5"], { NEUTRAL: { 3: 0, 5: 0 } }),
	};
	installTables(tables);
	// SPPR101 is already known, so only SPPR103 (level 1) and SPPR201 (level 2) are learned
	const book = makeBook({ known: { "1:0": ["SPPR101"] } });
	const svc = fakeSvc({ tables, book });
	learnPriestSpells(svc.actor, 2, IE_IWD2_SPELL_CLERIC, svc, "CLERIC");
	assert.deepEqual(book.learned, [
		["SPPR103", 0, 2],
		["SPPR201", 0, 2],
	]);
	// a classic game caps the walk at 7 and uses the plain form
	const classic = fakeSvc({ tables, gameType: "bg2", book: makeBook() });
	learnPriestSpells(classic.actor, 9, 0x4000, classic);
	assert.ok(
		classic.book.learned.every((call) => call.length === 1),
		`got ${JSON.stringify(classic.book.learned)}`,
	);
});

/* ---------------------------------------------------- LearnAnySpells (:88–148) */

test("IDLUCommon.py:88–138 — a cleric gets its priest book, the domain book and nothing prepared", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		mxplclr: slotsTable(1),
		listdomn: table(["0", "DOMAIN_RESREF"], {
			SPPR101: { 0: 1, DOMAIN_RESREF: "SPPR101" },
			SPPR201: { 0: 2, DOMAIN_RESREF: "SPPR201" },
		}),
		listspll: listspllTable(),
	};
	installTables(tables);
	const book = makeBook({ known: { "1:0": ["sppr103"] } });
	const svc = fakeSvc({
		tables,
		book,
		vars: { LevelDiff: 0 },
		base: { [IE.IE_KIT]: 64, [LEVELS[1]]: 1 },
	});
	learnAnySpells(svc, svc.actor, "CLERIC", 0);
	// :112 — the cleric book's memorisable slots at LevelDiff + the class' own level (2 + 1)
	assert.ok(
		svc.book.counts.some(([value, type]) => value === 1 && type === IE_IWD2_SPELL_CLERIC),
		`got ${JSON.stringify(svc.book.counts)}`,
	);
	// the spells are chosen on a page of their own (PRIESTPREP-1); one put in here took the only place
	assert.deepEqual(
		svc.memorized.filter(([kind]) => kind === "memo"),
		[],
	);
	// :140–148 — a cleric's own school list is also set up as a domain book
	assert.ok(
		svc.book.counts.some(([, type]) => type === IE_IWD2_SPELL_DOMAIN),
		`got ${JSON.stringify(svc.book.counts)}`,
	);
});

test("IDLUCommon.py:101–110 — a class whose two columns match never learns its priest half", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable({
			TWIN: { MAGESPELL: "mxplclr", CLERICSPELL: "mxplclr", SPLTYPE: 1, BOOKTYPE: 0 },
		}),
		mxplclr: slotsTable(1),
	};
	installTables(tables);
	const svc = fakeSvc({ tables, base: { [LEVELS[1]]: 1 } });
	const lines = captureLogs(() => learnAnySpells(svc, svc.actor, "TWIN", 1));
	// :112 runs for both columns — the same table twice, as upstream — but `table == MageTable`
	// then skips everything below it (:114–115), so the priest half learns nothing
	assert.equal(svc.book.counts.length, 18, `got ${JSON.stringify(svc.book.counts)}`);
	assert.deepEqual(svc.book.learned, []);
	assert.ok(!svc.memorized.some((m) => m[0] === "memo"), "no healing hack on the twin path");
	assert.ok(
		lines.every((l) => l.level !== LogLevel.ERROR),
		JSON.stringify(lines),
	);
});

test("IDLUCommon.py:119–125 — a druid's shapes are topped up with the extra-shapeshifting feat", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		mxpldru: slotsTable(1),
		mxdrdshp: table(["USES_PER_DAY"], { 2: { USES_PER_DAY: 2 } }),
	};
	installTables(tables);
	const svc = fakeSvc({ tables, base: { [LEVELS[4]]: 2 } });
	svc.HasFeat = () => 1;
	learnAnySpells(svc, svc.actor, "DRUID", 0);
	assert.ok(
		svc.memorized.some((m) => m[0] === 3 && m[1] === IE_IWD2_SPELL_SHAPE),
		`got ${JSON.stringify(svc.memorized)}`,
	);
});

/* ------------------------------------------------------ SetupSpellsWindow (:19–70) */

/** Chargen: the slot var points at the actor, whose class row is CLERIC. */
function chargenSpellsSvc(over = {}) {
	const { base, tables, vars, ...rest } = over;
	return fakeSvc({
		vars: { Slot: 1, ...vars },
		base: { [IE.IE_CLASS]: 2, [IE.IE_KIT]: 64, ...base },
		tables,
		...rest,
	});
}

test("Spells.py:19–61 — chargen nukes the domain slots and the known books, then skips on '*'", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable({
			CLERIC: { MAGESPELL: "*", CLERICSPELL: "mxplclr", SPLTYPE: 1, BOOKTYPE: 0 },
		}),
		mxplclr: slotsTable(1),
		MXSPLCLR: slotsTable(1),
		listspll: listspllTable(),
	};
	installTables(tables);
	const svc = chargenSpellsSvc({ tables });
	const lines = captureLogs(() => setupSpellsWindow(svc, 1));

	// :38–40 — charbase reserves domain slots: all nine are zeroed first
	assert.deepEqual(
		svc.book.counts.slice(0, 9),
		Array.from({ length: 9 }, (_, i) => [0, IE_IWD2_SPELL_DOMAIN, i]),
	);
	// :59–62 — a class without a spell table goes straight on to CharGen7
	assert.deepEqual(svc.scripts, ["CharGen7"]);
	// :42–47 — every book the class skills name is wiped: SPLTYPE 1 and the domain book
	assert.ok(
		svc.loads.includes("MXSPLCLR"),
		`the charbase slots were wiped: ${JSON.stringify(svc.loads)}`,
	);
	assert.ok(
		lines.every((l) => l.context !== "iwd2/Spells" || l.level !== LogLevel.ERROR),
		JSON.stringify(lines),
	);
});

test("Spells.py:49–57 — a level-up without a sorcerer book finishes the level-up itself", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable({
			WIZARD: { MAGESPELL: "mxplwiz", CLERICSPELL: "*", SPLTYPE: 6, BOOKTYPE: 0 },
		}),
		mxplwiz: slotsTable(1),
	};
	installTables(tables);
	const svc = fakeSvc({
		tables,
		vars: { LUClass: 2, LevelDiff: 1, LUKit: 0 },
		base: { [LEVELS[2]]: 3 },
	});
	// a wizard book is no sorcerer book, so `canLearn` is false and Spells.py:54 runs
	// GUIREC.FinishLevelUp() instead of opening the picker
	const lines = captureLogs(() => setupSpellsWindow(svc, 0));
	assert.ok(
		lines.some((l) => l.message.includes("FinishLevelUp")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("Spells.py:59–63 — a sorcerer book opens the picker with the book type and level", () => {
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		mxplsor: slotsTable(1),
	};
	installTables(tables);
	const svc = fakeSvc({
		tables,
		vars: { LUClass: 3, LevelDiff: 1, LUKit: 0 },
		base: { [LEVELS[3]]: 0 },
	});
	const opened = [];
	svc.loadWindow = (id, pack) => void opened.push([pack, id]);
	const lines = captureLogs(() => setupSpellsWindow(svc, 0));
	assert.deepEqual(opened, [["GUIREC", 8]], "the picker of a level-up");
	// :72 — the hand-off reaches `LUSpellSelection.OpenSpellsWindow`, which resolves the learning
	// table of the book it was handed (`GetSpellLearningTable` maps it before loading).
	assert.ok(
		lines.some((l) => l.message.includes("memorization table mxplsor")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.ok(
		lines.every((l) => !l.message.includes("not ported yet")),
		"the picker itself is ported now",
	);
});

test("domain spells use the kit's assigned page through Actor.LearnSpell, once per level", (t) => {
	Spellbook.releaseMemory();
	t.after(() => {
		Spellbook.releaseMemory();
		resetCommonTables();
	});
	const tables = {
		classes: classesTable(),
		clskills: classSkillsTable(),
		listdomn: table(["0", "1", "DOMAIN_RESREF"], {
			DOMAIN: { 0: 3, 1: 2, DOMAIN_RESREF: "DOMAIN" },
		}),
	};
	installTables(tables);
	for (const [kit, page] of [
		[64, 2],
		[32, 1],
	]) {
		let reads = 0;
		const gameData = {
			loadTable: (name) => tables[name],
			getSpell(Name) {
				reads++;
				return { Name, SpellType: IE_SPL.PRIEST, SpellLevel: 5 };
			},
			freeSpell() {},
		};
		const pc = new Actor({ gameData, hasFeature: (flag) => flag === GFFlags.HAS_SPELLLIST });
		pc.Modified[IE.IE_KIT] = kit;
		const svc = { gameType: "iwd2", gameData };
		const book = pc.spellbook;
		assert.ok(book.isIWDSpellBook());
		for (let i = 0; i < 5; i++) book.setMemorizableSpellsCount(1, IE_IWD2_SPELL_DOMAIN, i);
		learnPriestSpells(pc, page, IE_IWD2_SPELL_DOMAIN, svc, "CLERIC");
		assert.equal(book.getTotalKnownSpellsCount(), 0);
		learnPriestSpells(pc, page + 1, IE_IWD2_SPELL_DOMAIN, svc, "CLERIC");
		assert.equal(book.getKnownSpellsCount(IE_IWD2_SPELL_DOMAIN, page), 1);
		const known = book.getKnownSpell(IE_IWD2_SPELL_DOMAIN, page, 0);
		assert.equal(known.SpellResRef, "DOMAIN");
		assert.equal(book.memorizeSpell(known, true), true);
		assert.equal(book.getMemorizedSpell(IE_IWD2_SPELL_DOMAIN, page, 0).SpellResRef, "DOMAIN");
		assert.equal(book.memorizeSpell(known, true), false, "only one domain slot");
		learnPriestSpells(pc, 5, IE_IWD2_SPELL_DOMAIN, svc, "CLERIC");
		assert.equal(reads, 1, "the second walk sees the already learned spell");
		assert.equal(book.getTotalKnownSpellsCount(), 1);
		learnPriestSpell(pc, "NORMAL", IE_IWD2_SPELL_CLERIC, 0, svc);
		assert.equal(book.getKnownSpellsCount(IE_IWD2_SPELL_CLERIC, 4), 1);
	}
});

test("IWD2 scrolls check the wizard book and retain the difficulty level gate", (t) => {
	Spellbook.releaseMemory();
	t.after(() => {
		Spellbook.releaseMemory();
		resetCommonTables();
	});
	installTables({ classes: classesTable(), clskills: classSkillsTable() });
	const getSpell = (Name) => ({ Name, SpellType: IE_SPL.WIZARD, SpellLevel: 2 });
	const gameData = {
		getSpell,
		freeSpell() {},
		getXPBonus: () => 0,
		getIntelligenceBonus: () => 100,
	};
	const pc = new Actor({
		gameData,
		gameDifficulty: 0,
		hasFeature: (flag) => flag === GFFlags.HAS_SPELLLIST,
	});
	pc.Modified[IE.IE_LEVELMAGE] = 1;
	pc.Modified[IE.IE_CLASS] = 3;
	const svc = {
		gameType: "iwd2",
		getSpell,
		gs: { getVar: () => 0, getGame: () => ({ slotTable: { querySlot: (i) => i } }) },
		GetAbilityBonus: (_stat, column) => (column === 1 ? 1 : 0),
	};
	const ref = "TESTSPL";
	const book = pc.spellbook;
	pc.learnSpell(ref, 0, 1 << IE_IWD2_SPELL_CLERIC);
	assert.equal(book.getKnownSpellsCount(IE_IWD2_SPELL_CLERIC, 1), 1);
	assert.equal(
		cannotLearnSlotSpell(svc, pc, ref),
		LSR_OK,
		"a cleric copy does not block the wizard",
	);
	assert.equal(cannotLearnSlotSpell(svc, pc, "OTHER"), LSR_OK, "no classic count cap");
	svc.gs.getVar = () => 3;
	assert.equal(cannotLearnSlotSpell(svc, pc, ref), LSR_LEVEL);
	svc.gs.getVar = () => 0;
	const stack = new CREItem();
	stack.ItemResRef = "SCROLL";
	stack.Flags = IE_INV_ITEM.STACKED | IE_INV_ITEM.EQUIPPED;
	stack.Usages[0] = 3;
	stack.Weight = 0;
	pc.inventory.Slots[4] = stack;
	pc.getBookMask = () => assert.fail("a wizard has an explicit destination");
	assert.equal(learnFromScroll(svc, pc, 4, "SCROLL", ref), LSR_OK);
	assert.equal(pc.inventory.getSlotItem(4).Usages[0], 2);
	assert.equal(stack.Flags & IE_INV_ITEM.EQUIPPED, 0);
	assert.equal(book.getKnownSpellsCount(IE_IWD2_SPELL_WIZARD, 1), 1);
	assert.equal(cannotLearnSlotSpell(svc, pc, ref.toLowerCase()), LSR_KNOWN);
	pc.Modified[IE.IE_LEVELMAGE] = 0;
	pc.learnSpell = (_ref, _flags, mask) => {
		assert.equal(mask, -1);
		return LSR_OK;
	};
	learnFromScroll(svc, pc, 4, "SCROLL", "OTHER");
});
