// W19-S3-01 — the IWD2 spell-book resolver: `CREImporter::FindSpellType` and the six list
// tables it reads, wired where `Spellbook::LearnSpell` asks for it.
//
// Oracle: `Spellbook::LearnSpell` fetches the CRE importer by class id and calls
// `gm->FindSpellType(spell->Name, spl->Level, clsmsk, kit)` (Spellbook.cpp:469–478,
// ActorMgr.h:19); the law is CREImporter.cpp:166–208 over the `innlist/snglist/shplist/
// splList/domList/magList` statics those tables fill (:27–31, 103–152, 342–436). `0` is a
// *valid* answer (`IE_IWD2_SPELL_BARD`, Spellbook.h:59), so the old `?? 0` filed every
// multi-bit learn on the bard page with nothing reported.
// SPDX-License-Identifier: GPL-2.0-or-later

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
import {
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_PALADIN,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
	Spellbook,
	setFindSpellTypeResolver,
} from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import {
	findSpellType,
	initSpellbook,
	releaseMemoryCRE,
	SpellEntry,
} from "../src/plugins/CREImporter/CREImporter.js";

// ── the game's list*.2da tables ─────────────────────────────────────────────

/** Build a real 2DA (Table) from column names and rows: `[[name, ...values], …]`. */
function twoDA(columns, rows) {
	const width = columns.length;
	const lines = ["2DA V1.0", "0", ["", ...columns].join(" ")];
	for (const [name, ...values] of rows) {
		const cells = values.map((v) => (v === undefined ? "0" : String(v)));
		while (cells.length < width) cells.push("0");
		lines.push([name, ...cells].join(" "));
	}
	return new Table(`${lines.join("\n")}\n`);
}

/** One resref column, `GetSpellTable`'s shape (the last column is the only one read). */
const resrefList = (...refs) =>
	twoDA(
		["SPELL_RES_REF"],
		refs.map((r) => [r, r]),
	);

/** listspll/listdomn/listmage: eleven book/kit level columns plus the resref (CREImporter.cpp:357–403). */
function kitList(rows) {
	const columns = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "SPELL_RES_REF"];
	return twoDA(columns, rows);
}

/**
 * IWD2's six tables. `listspll` mirrors the real layout: book column 6 is the wizard page,
 * column 1 the cleric page, column 0 the bard page (Spellbook.h:58–70).
 */
const TABLES = () => ({
	listinnt: resrefList("SPIN101"),
	listsong: resrefList("SPIN201"),
	listshap: resrefList("SPIN301"),
	listspll: kitList([
		// a multiclass cleric/wizard spell: listed in both books, level 1 each
		["SPWI101", 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, "SPWI101"],
		["SPPR101", 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, "SPPR101"],
		["SPWI903", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, "SPWI903"],
		["SPPR201", 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, "SPPR201"],
		// paladin column 3 and wizard column 6
		["SPPA301", 0, 0, 0, 2, 0, 0, 1, 0, 0, 0, 0, "SPPA301"],
		// nothing anywhere: the "masked book with no level" case
		["SPWI555", 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, "SPWI555"],
	]),
	// a domain list aligned to listspll's rows; kit column 0 is the first cleric kit (0x8000)
	listdomn: kitList([["SPWI903", 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, "SPWI903"]]),
	listmage: kitList([["SPWI101", 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, "SPWI101"]]),
});

const hasSpellList = (flag) => flag === GFFlags.HAS_SPELLLIST;

/** A game data seam over those tables, as `gamedata->LoadTable(tableRef)` reads them. */
function gameData(tables = TABLES()) {
	return {
		loadTable: (name, cache) => {
			assert.equal(cache, true, "gamedata->LoadTable(tableRef) caches");
			return tables[name] ?? null;
		},
	};
}

/** The services bag `Spellbook` hands the resolver: gamedata plus the game features. */
const services = (tables) => ({ gameData: gameData(tables), hasFeature: hasSpellList });

/** Fresh tables for one test: the statics are process-wide upstream (ReleaseMemoryCRE). */
function reset(tables) {
	releaseMemoryCRE();
	return services(tables);
}

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

// ── FindSpellType (CREImporter.cpp:166–208) ─────────────────────────────────

test("the innate/song/shape lists win before any book lookup (CREImporter.cpp:168–170)", () => {
	const services = reset();
	assert.deepEqual(findSpellType("SPIN201", 0, 0xff, 0, services), {
		type: IE_IWD2_SPELL_SONG,
		level: 0,
	});
	assert.deepEqual(findSpellType("SPIN301", 0, 0xff, 0, services), {
		type: IE_IWD2_SPELL_SHAPE,
		level: 0,
	});
	assert.deepEqual(findSpellType("SPIN101", 0, 0xff, 0, services), {
		type: IE_IWD2_SPELL_INNATE,
		level: 0,
	});
});

test("a multiclass mask files the spell on its first book, never the bard page (:190–206)", () => {
	const svc = reset();
	// a cleric/wizard multiclass: GetBookMask sets the cleric and wizard bits (Actor.cpp:6421)
	const clericWizard = (1 << IE_IWD2_SPELL_CLERIC) | (1 << IE_IWD2_SPELL_WIZARD);
	// the walk takes the first masked book that holds the spell — cleric, not bard
	assert.deepEqual(findSpellType("SPWI101", 0, clericWizard, 0, svc), {
		type: IE_IWD2_SPELL_CLERIC,
		level: 0,
	});
	assert.notEqual(
		findSpellType("SPWI101", 0, clericWizard, 0, svc).type,
		IE_IWD2_SPELL_BARD,
		"bard (0) is a valid answer, not a miss",
	);
	// a paladin/wizard mask has the paladin bit first, and SPPA301 has a paladin level
	const paladinWizard = (1 << IE_IWD2_SPELL_PALADIN) | (1 << IE_IWD2_SPELL_WIZARD);
	assert.deepEqual(findSpellType("SPPA301", 0, paladinWizard, 0, svc), {
		type: IE_IWD2_SPELL_PALADIN,
		level: 1,
	});
});

test("the level is an out-parameter: the table's level replaces the caller's (:191–203)", () => {
	const services = reset();
	// SPPR201 is a level-2 spell (1-based 2 → 0-based 1) filed under the cleric book
	const answer = findSpellType("SPPR201", 0, 1 << IE_IWD2_SPELL_CLERIC, 0, services);
	assert.deepEqual(answer, { type: IE_IWD2_SPELL_CLERIC, level: 1 });
});

test("a masked book with no level logs and answers 0 for it (:196–200)", () => {
	const services = reset();
	const { lines, result } = captureLogs(() =>
		findSpellType("SPWI555", 5, 1 << IE_IWD2_SPELL_BARD, 0, services),
	);
	assert.deepEqual(result, { type: IE_IWD2_SPELL_BARD, level: 0 }, "level 0 after the log");
	assert.ok(
		lines.some((l) => l.includes("without a level set") && l.includes("SPWI555")),
		`the missing level is reported; got ${JSON.stringify(lines)}`,
	);
});

test("the strict domain check needs the kit's own column and level (CREImporter.cpp:139–152)", () => {
	const services = reset();
	// kit 0x8000 is the first cleric kit → column 0; its listdomn level is 1 (0-based 0)
	assert.deepEqual(findSpellType("SPWI903", 0, 1 << IE_IWD2_SPELL_DOMAIN, 0x8000, services), {
		type: IE_IWD2_SPELL_DOMAIN,
		level: 0,
	});
	// the caller's level does not match the domain column, so the spell is not a domain
	// spell for that kit and the laxer book walk decides instead
	assert.notEqual(
		findSpellType("SPWI903", 1, 1 << IE_IWD2_SPELL_DOMAIN, 0x8000, services).type,
		IE_IWD2_SPELL_DOMAIN,
	);
});

test("an unknown spell logs and takes the wizard fallback (:207–208)", () => {
	const services = reset();
	const { lines, result } = captureLogs(() => findSpellType("SPWI999", 1, 0x03, 0, services));
	assert.deepEqual(result, { type: IE_IWD2_SPELL_WIZARD, level: 0 });
	assert.ok(
		lines.some((l) => l.includes("Could not find spell") && l.includes("SPWI999")),
		`the miss is named; got ${JSON.stringify(lines)}`,
	);
});

test("a later load does not rebuild the tables (InitSpellbook's `splList` early return)", () => {
	let loads = 0;
	const tables = TABLES();
	const svc = {
		hasFeature: hasSpellList,
		gameData: {
			loadTable: (name) => {
				loads++;
				return tables[name] ?? null;
			},
		},
	};
	releaseMemoryCRE();
	initSpellbook(svc);
	const afterFirst = loads;
	assert.ok(afterFirst > 0, "the first init reads the tables");
	initSpellbook(svc);
	assert.equal(loads, afterFirst, "and the second reads nothing (:406–408)");
});

// ── the wiring: Spellbook::LearnSpell (Spellbook.cpp:469–478) ───────────────

/** An IWD2 spellbook over the port's real resolver (no injected `findSpellType`). */
function iwd2Book({ services = {} } = {}) {
	Spellbook.releaseMemory();
	Spellbook.initializeSpellbook(hasSpellList);
	return new Spellbook({ hasFeature: hasSpellList, ...services });
}

test("LearnSpell files a multi-bit spell on the page the resolver names (Spellbook.cpp:469–478)", () => {
	const svc = reset();
	const book = iwd2Book({ services: svc });
	const mask = (1 << IE_IWD2_SPELL_PALADIN) | (1 << IE_IWD2_SPELL_WIZARD);
	book.learnSpell({ Name: "SPPA301", SpellLevel: 2, SpellType: 1 }, 0, mask, 0);
	const paladin = book.spells[IE_IWD2_SPELL_PALADIN][1];
	assert.equal(paladin?.knownSpells.length, 1, "the resolver's page holds it, at its level");
	assert.equal(paladin.knownSpells[0].SpellResRef, "SPPA301");
	assert.equal(book.spells[IE_IWD2_SPELL_BARD].length, 0, "the bard page stays empty");
	assert.equal(book.spells[IE_IWD2_SPELL_WIZARD].length, 0, "and so does the wizard's");
});

test("LearnSpell still lets an injected resolver win (the host seam)", () => {
	const book = iwd2Book({
		services: {
			hasFeature: hasSpellList,
			findSpellType: (name) => (name === "SPPR101" ? IE_IWD2_SPELL_SORCERER : 0),
		},
	});
	const mask = (1 << IE_IWD2_SPELL_CLERIC) | (1 << IE_IWD2_SPELL_SORCERER);
	book.learnSpell({ Name: "SPPR101", SpellLevel: 1, SpellType: 0 }, 0, mask, 0);
	assert.equal(
		book.spells[IE_IWD2_SPELL_SORCERER][0]?.knownSpells.length,
		1,
		"the injected answer decided the page (the table would have said cleric)",
	);
	assert.equal(book.spells[IE_IWD2_SPELL_CLERIC].length, 0);
});

test("with no resolver at all the book logs and derives the type from the mask (rule 12)", () => {
	const saved = setFindSpellTypeResolver(null);
	try {
		const book = iwd2Book({ services: { hasFeature: hasSpellList } });
		const mask = (1 << IE_IWD2_SPELL_SORCERER) | (1 << IE_IWD2_SPELL_WIZARD);
		assert.equal(IE_IWD2_SPELL_SORCERER < IE_IWD2_SPELL_WIZARD, true, "lowest bit first");
		const { lines } = captureLogs(() =>
			book.learnSpell({ Name: "SPWI101", SpellLevel: 1, SpellType: 1 }, 0, mask, 0),
		);
		assert.ok(
			lines.some((l) => l.includes("no FindSpellType resolver") && l.includes("SPWI101")),
			`the miss is loud; got ${JSON.stringify(lines)}`,
		);
		// the lowest set book bit is the caster's first book — bard (0) is not it
		assert.equal(book.spells[IE_IWD2_SPELL_SORCERER][0]?.knownSpells.length, 1);
		assert.equal(book.spells[IE_IWD2_SPELL_BARD].length, 0, "no silent bard filing");
	} finally {
		setFindSpellTypeResolver(saved);
	}
});

// ── SpellEntry (CREImporter.cpp:35) ─────────────────────────────────────

test("SpellEntry stores 0-based levels per column and ignores a 0 level (:91–99)", () => {
	const entry = new SpellEntry();
	entry.setSpell("SPWI101");
	entry.addLevel(0, 1); // "not for this kit"
	entry.addLevel(3, 6);
	assert.equal(entry.findSpellLevel(1), -1, "level 0 is not an entry");
	assert.equal(entry.findSpellLevel(6), 2, "level 3 stores as 0-based 2");
	assert.equal(entry.findSpell(2, 6), "SPWI101", "FindSpell(level, kit) matches");
	assert.equal(entry.findSpell(3, 6), "", "…and only that level");
	assert.equal(entry.equals("spwi101"), true, "resref comparison ignores case");
});
