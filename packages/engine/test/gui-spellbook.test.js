// Round 1061: the spellbook window's data path — the GemRB spell bindings
// (plugins/GUIScript/GUIScript.cpp:8094–8313, 8613–8760), the two identity-based
// Spellbook overloads they use (Spellbook.cpp:374–387, 765–780) and the
// sorcerer-book predicates (GUIScripts/Spellbook.py:688–705) that arm GUIMG/GUIPR.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	getMageSpells,
	getSpellLearningTable,
	hasSorcererBook,
	isSorcererBook,
	removeKnownSpells,
} from "../src/GUIScripts/Spellbook.js";
import {
	CREKnownSpell,
	CREMemorizedSpell,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	Spellbook,
} from "../src/index.js";

import {
	getKnownSpell,
	getKnownSpellsCount,
	getMemorizableSpellsCount,
	getMemorizedSpell,
	getMemorizedSpellsCount,
	memorizeSpell,
	removeSpell,
	unmemorizeSpell,
} from "../src/plugins/GUIScript/GUIScript.js";

test("RemoveKnownSpells clears all entries and slots only in the requested spell pages", () => {
	const book = new Spellbook();
	const wizard = IE_SPELL_TYPE_WIZARD;
	const priest = IE_SPELL_TYPE_PRIEST;
	book.setMemorizableSpellsCount(2, wizard, 0);
	book.setMemorizableSpellsCount(1, wizard, 1);
	assert.ok(book.addKnownSpell(new CREKnownSpell("SPWI101", 0, wizard), 1));
	assert.ok(book.addKnownSpell(new CREKnownSpell("SPWI102", 0, wizard), 1));
	assert.ok(book.addKnownSpell(new CREKnownSpell("SPWI201", 1, wizard)));
	assert.ok(book.addKnownSpell(new CREKnownSpell("SPWI101", 0, priest)));
	assert.equal(removeKnownSpells({ spellbook: book }, wizard, 1, 1, true), true);
	assert.equal(book.getKnownSpellsCount(wizard, 0), 0);
	assert.equal(book.getMemorizedSpellsCount(wizard, 0), 0);
	assert.equal(book.getMemorizableSpellsCount(wizard, 0), 0);
	assert.equal(book.getKnownSpellsCount(wizard, 1), 1);
	assert.equal(book.getMemorizableSpellsCount(wizard, 1), 1);
	assert.equal(book.getKnownSpellsCount(priest, 0), 1);
});

test("RemoveKnownSpells with a priest mask removes only spells available to the former class", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const tables = new Map([
		["clastext", new Table("2DA V1.0\n*\nCLASSID\nDRUID 11")],
		["clskills", new Table("2DA V1.0\n*\nDRUIDSPELL CLERICSPELL\nDRUID MXSPLDRU *")],
	]);
	loadCommonTables({
		loadTable: (name) => tables.get(name),
		hasResource: (name) => tables.has(name),
	});
	const book = new Spellbook();
	const type = IE_SPELL_TYPE_PRIEST;
	const spellTypes = new Map([
		["DRUID", 0x8000],
		["CLERIC", 0x4000],
		["BOTH", 0xc000],
	]);
	for (const ref of spellTypes.keys()) book.addKnownSpell(new CREKnownSpell(ref, 0, type));
	const pc = { spellbook: book, getStat: (id) => (id === IE.IE_CLASS ? 11 : 0) };
	assert.equal(
		removeKnownSpells(pc, type, 1, 1, false, 0x4000, {
			gameType: "bg2ee",
			getSpell: (ref) => ({ PriestType: spellTypes.get(ref) }),
		}),
		true,
	);
	assert.deepEqual(
		[book.getKnownSpell(type, 0, 0).SpellResRef, book.getKnownSpell(type, 0, 1).SpellResRef],
		["CLERIC", "BOTH"],
	);
	assert.equal(book.getKnownSpellsCount(type, 0), 2);
});

test("Mage candidate walk keeps school and alignment states and skips hidden spells", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const aligns = new Table("2DA V1.0\n-1\nA B C VAL D USABILITY\nNEUTRAL 0 0 0 0x22 0 0x10");
	loadCommonTables({ loadTable: () => aligns, hasResource: (name) => name === "aligns" });
	const hidden = new Table("2DA V1.0\n0\nIS_HIDDEN\nSPWI105 1");
	const spells = new Map([
		["SPWI101", { SpellLevel: 1, PrimaryType: 1, ExclusionSchool: 0 }],
		["SPWI102", { SpellLevel: 1, PrimaryType: 2, ExclusionSchool: 0 }],
		["SPWI103", { SpellLevel: 1, PrimaryType: 1, ExclusionSchool: 0x10 }],
		["SPWI104", { SpellLevel: 1, PrimaryType: 2, ExclusionSchool: 0x4000 }],
		["SPWI105", { SpellLevel: 1, PrimaryType: 2, ExclusionSchool: 0 }],
		["SPWI106", { SpellLevel: 2, PrimaryType: 2, ExclusionSchool: 0 }], // SPELLPICK-1
	]);
	const svc = {
		gameData: {
			loadTable: (name) => (name === "hidespl" ? hidden : null),
			getSpell: (ref) => spells.get(ref),
		},
	};
	const types = (kit) => getMageSpells(kit, 0x22, 1, svc).map(({ ref, type }) => [ref, type]);
	assert.deepEqual(types(0x40), [
		["SPWI101", 2],
		["SPWI102", 1],
		["SPWI103", 0],
		["SPWI104", 1],
	]);
	assert.deepEqual(types(0x8000), [
		["SPWI101", 1],
		["SPWI102", 1],
		["SPWI103", 0],
		["SPWI104", 2],
	]);
	assert.equal(getSpellLearningTable("MXSPLWIZ"), "SPLWIZKN");
	assert.equal(getSpellLearningTable("MXSPLSOR"), "SPLSRCKN");
	assert.equal(getSpellLearningTable("MXSPLSRC"), "SPLSRCKN");
});

/** A book plus the only thing the bindings touch: actor.spellbook. */
function makeActor(sb) {
	return { spellbook: sb };
}

function makeGs(hasSpelllist = false) {
	return { hasFeature: (flag) => flag === GFFlags.HAS_SPELLLIST && hasSpelllist };
}

function known(sb, resref, type, level) {
	const ks = new CREKnownSpell(resref, level, type);
	sb.addKnownSpell(ks);
	return ks;
}

function memorizeAtSlots(sb, type, level, slots) {
	const sm = sb.getSpellMemorization(type, level);
	sm.SlotCountWithBonus = slots;
	return sm;
}

test("GetKnownSpellsCount sums the nine levels when Level is omitted (GUIScript.cpp:8190–8205)", () => {
	const sb = new Spellbook();
	const actor = makeActor(sb);
	known(sb, "SPWI112", IE_SPELL_TYPE_WIZARD, 0);
	known(sb, "SPWI212", IE_SPELL_TYPE_WIZARD, 1);
	known(sb, "SPWI912", IE_SPELL_TYPE_WIZARD, 8);
	known(sb, "SPCL712", IE_SPELL_TYPE_PRIEST, 2);

	assert.equal(getKnownSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD), 3);
	assert.equal(getKnownSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0), 1);
	assert.equal(getKnownSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 5), 0);
	assert.equal(getKnownSpellsCount(makeGs(), actor, IE_SPELL_TYPE_PRIEST), 1);
});

test("GetKnownSpell / GetMemorizedSpell return the upstream dict, null when absent", () => {
	const sb = new Spellbook();
	const actor = makeActor(sb);
	known(sb, "SPWI112", IE_SPELL_TYPE_WIZARD, 0);
	const sm = memorizeAtSlots(sb, IE_SPELL_TYPE_WIZARD, 0, 1);
	const ms = new CREMemorizedSpell("SPWI112", 1);
	sm.memorizedSpells.push(ms);

	assert.deepEqual(getKnownSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0), {
		SpellResRef: "SPWI112",
	});
	assert.equal(getKnownSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 1), null);
	assert.deepEqual(getMemorizedSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0), {
		SpellResRef: "SPWI112",
		Flags: 1,
	});
	assert.equal(getMemorizedSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 3), null);
});

test("GetMemorizedSpellsCount routes the three Level/castable branches (GUIScript.cpp:8262–8279)", () => {
	const sb = new Spellbook();
	const actor = makeActor(sb);
	const sm = memorizeAtSlots(sb, IE_SPELL_TYPE_WIZARD, 0, 2);
	sm.memorizedSpells.push(new CREMemorizedSpell("SPWI112", 1));
	sm.memorizedSpells.push(new CREMemorizedSpell("SPWI112", 0));
	sb.spellinfo.push({ level: 0, type: IE_SPELL_TYPE_WIZARD, spellName: "SPWI112" });

	// Level >= 0: per level, castable decides whether spent copies count
	assert.equal(getMemorizedSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, false), 2);
	assert.equal(getMemorizedSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, true), 1);
	// Level < 0: whole book (false) or the castable-spell cache size (true).
	// GetSpellInfoSize takes a book-type *mask* (Spellbook.cpp:984–1004), so the
	// value IE_SPELL_TYPE_WIZARD (1) selects level-0 priest entries, not wizard ones.
	assert.equal(getMemorizedSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, -1, false), 2);
	assert.equal(getMemorizedSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, -1, true), 0);
	assert.equal(getMemorizedSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD << 1, -1, true), 1);
});

test("GetMemorizableSpellsCount includes the bonus by default (GUIScript.cpp:8094–8105)", () => {
	const sb = new Spellbook();
	const actor = makeActor(sb);
	sb.setMemorizableSpellsCount(2, IE_SPELL_TYPE_WIZARD, 0, false);
	sb.setMemorizableSpellsCount(1, IE_SPELL_TYPE_WIZARD, 0, true);

	assert.equal(getMemorizableSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0), 3);
	assert.equal(getMemorizableSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 1), 3);
	assert.equal(getMemorizableSpellsCount(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0), 2);
});

test("MemorizeSpell binds the known spell at index; innates auto-refresh (:8698–8718)", () => {
	const sb = new Spellbook();
	const actor = makeActor(sb);
	const ks = known(sb, "SPWI112", IE_SPELL_TYPE_WIZARD, 0);
	const sm = memorizeAtSlots(sb, IE_SPELL_TYPE_WIZARD, 0, 2);

	assert.equal(memorizeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0), true);
	assert.equal(sm.memorizedSpells.length, 1);
	assert.equal(sm.memorizedSpells[0].Flags, 0, "a memorized wizard spell starts spent");
	assert.equal(sm.memorizedSpells[0].SpellResRef, ks.SpellResRef);

	// full page (not sorcerer, not innate) refuses
	memorizeAtSlots(sb, IE_SPELL_TYPE_WIZARD, 0, 1);
	assert.equal(memorizeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0), false);
	// unknown index errors out
	assert.equal(memorizeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 3, 0), null);

	// the innate book forces the copy usable, memorization defaults to depleted
	const innate = known(sb, "SPIN101", IE_SPELL_TYPE_INNATE, 0);
	const innateSm = sb.getSpellMemorization(IE_SPELL_TYPE_INNATE, 0);
	assert.equal(memorizeSpell(makeGs(), actor, IE_SPELL_TYPE_INNATE, 0, 0), true);
	assert.equal(innateSm.memorizedSpells.at(-1).Flags, 1);
	assert.equal(innate.SpellResRef, "SPIN101");
});

test("UnmemorizeSpell drops the record at index, or only the flagged copies (:8741–8760)", () => {
	const sb = new Spellbook();
	const actor = makeActor(sb);
	const sm = memorizeAtSlots(sb, IE_SPELL_TYPE_WIZARD, 0, 3);
	const usable = new CREMemorizedSpell("SPWI112", 1);
	const spent = new CREMemorizedSpell("SPWI112", 0);
	sm.memorizedSpells.push(usable, spent);

	assert.equal(unmemorizeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 1), true);
	assert.deepEqual(sm.memorizedSpells, [usable], "the record at index 1 is the one removed");

	// onlyDepleted=1: index 0 (usable) resolves the resref, but only spent copies go
	sm.memorizedSpells.push(new CREMemorizedSpell("SPWI112", 0));
	assert.equal(unmemorizeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0, 1), true);
	assert.equal(sm.memorizedSpells.length, 1);
	assert.equal(sm.memorizedSpells[0].Flags, 1, "the usable copy survived the depleted-only pass");
	assert.equal(unmemorizeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 9), null);
});

test("RemoveSpell: index form takes one known entry, resref form clears every book (:8613–8635)", () => {
	const sb = new Spellbook();
	const actor = makeActor(sb);
	const at0 = known(sb, "SPWI112", IE_SPELL_TYPE_WIZARD, 0);
	const at1 = known(sb, "SPWI112", IE_SPELL_TYPE_WIZARD, 1);
	const sm0 = memorizeAtSlots(sb, IE_SPELL_TYPE_WIZARD, 0, 1);
	const sm1 = memorizeAtSlots(sb, IE_SPELL_TYPE_WIZARD, 1, 1);
	sm0.memorizedSpells.push(new CREMemorizedSpell("SPWI112", 1));
	sm1.memorizedSpells.push(new CREMemorizedSpell("SPWI112", 1));

	assert.equal(removeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0), true);
	assert.equal(sb.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 0);
	assert.equal(sb.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 1), 1, "level 1 keeps the same resref");
	assert.equal(sm0.memorizedSpells.length, 0, "its memorization goes with it");
	assert.equal(sm1.memorizedSpells.length, 1);
	assert.equal(at1.SpellResRef, "SPWI112");

	// resref form: returns whether it was known (the core's boolean), then strips
	// every book
	assert.equal(removeSpell(makeGs(), actor, "SPWI112"), true);
	assert.equal(sb.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 1), 0);
	assert.equal(sm1.memorizedSpells.length, 0);
	assert.equal(removeSpell(makeGs(), actor, "SPWI112"), false, "no longer known");
	assert.equal(removeSpell(makeGs(), actor, IE_SPELL_TYPE_WIZARD, 0, 0), null);
});

test("HasSorcererBook reads BOOKTYPE and its bit (Spellbook.py:688–705)", () => {
	const tables = {
		ClassSkills: {
			queryField: (row, column) => {
				assert.equal(column, "BOOKTYPE");
				if (row === "MAGE") return "2";
				if (row === "CLERIC") return "1";
				return "*";
			},
		},
	};
	const pc = {};

	assert.equal(isSorcererBook(2), 2);
	assert.equal(isSorcererBook(1), 0);
	assert.equal(hasSorcererBook(pc, "MAGE", tables), "2");
	assert.equal(hasSorcererBook(pc, "CLERIC", tables), 0, "a prepared book, not a sorcerer one");
	assert.equal(hasSorcererBook(pc, "MONK", tables), 0, 'no book ("*")');
	assert.equal(hasSorcererBook(pc, "", tables), 0, "unresolved class row");
});

test("HasSorcererBook falls back to loaded CommonTables (Spellbook.py:691–705)", () => {
	resetCommonTables();
	try {
		loadCommonTables({
			gameType: "bg2",
			loadTable: (name) =>
				name === "clskills"
					? { queryField: (row) => (row === "SORCERER" ? "2" : row === "MAGE" ? "1" : "*") }
					: {},
			hasResource: () => false,
		});
		assert.equal(hasSorcererBook({}, "SORCERER"), "2");
		assert.equal(hasSorcererBook({}, "MAGE"), 0);
	} finally {
		resetCommonTables();
	}
});

test("Spellbook.py:522–523 — on IWD2 GetMageSpells *is* GetIWD2Spells, in the picker's shape", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const tables = new Map([
		["classes", new Table("2DA V1.0\n*\nCLASS CLASSID\nFIGHTER 0 1\nCLERIC 0 2\nWIZARD 0 3")],
		[
			"clskills",
			new Table(
				"2DA V1.0\n*\nMAGESPELL CLERICSPELL SPLTYPE BOOKTYPE\nWIZARD mxplwiz * 6 0\nCLERIC * mxplclr 1 0",
			),
		],
		[
			"listspll",
			new Table(
				"2DA V1.0\n*\n0 1 2 3 4 5 6 SPELL_RES_REF\nSPWI101 0 0 0 0 0 0 1 SPWI101\nSPPR101 0 1 0 0 0 0 0 SPPR101",
			),
		],
		["magesch", new Table("2DA V1.0\n*\nKIT EXCLUSION\nGENERALIST 16384 0")],
	]);
	loadCommonTables({
		loadTable: (name) => tables.get(name),
		hasResource: (name) => tables.has(name),
		gameType: "iwd2",
	});
	const spells = new Map([
		["SPWI101", { PrimaryType: 3, ExclusionSchool: 0, SpellLevel: 1 }],
		["SPPR101", { PrimaryType: 0, ExclusionSchool: 0, SpellLevel: 1 }],
	]);
	const svc = {
		gameType: "iwd2",
		getSpell: (ref) => spells.get(ref),
		gameData: { loadTable: (name) => tables.get(name) },
	};
	// the fourth argument is the CLASSID the class row above it names (Spellbook.py:471–472)
	const wizard = getMageSpells(0, 0, 1, svc, 3);
	assert.deepEqual(
		wizard.map(({ ref, type }) => [ref, type]),
		[["SPWI101", 1]],
	);
	// the classic walk's record shape is kept, so one picker reads both games
	assert.equal(wizard[0].spell.PrimaryType, 3);
	// and a cleric book reads its own listspll column
	assert.deepEqual(
		getMageSpells(0, 0, 1, svc, 2).map(({ ref, type }) => [ref, type]),
		[["SPPR101", 1]],
	);
});
