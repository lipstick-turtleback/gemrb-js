// SPDX-License-Identifier: GPL-2.0-or-later
// The character-creation/level-up half of docs/engine/mechanics/magic/spellbook-and-learning.md.
// The tree executes no `.py`, so each test drives the port's GUIScript counterpart of the Python
// function the page cites, with the same inputs, and names the Python span it reproduces:
//   Spellbook.py:627–633 GetPriestSpellTable  ↔ GUIScripts/Spellbook.js getPriestSpellTable
//   Spellbook.py:637–662 SetupSpellLevels     ↔ GUIScripts/Spellbook.js setupSpellLevels
//   Spellbook.py:923–928 IsSorcererKit        ↔ GUIScripts/Spellbook.js isSorcererKit
//   GemRB.SetMemorizableSpellsCount           ↔ pc.spellbook.setMemorizableSpellsCount
// The slot table is synthetic: rows are character levels, columns 1..N are spell levels, and the
// 2DA default (a `*` cell or a missing row) stands in for "no table entry for this level" — the
// law the page states, not a replay of BG2's MXSPLWIZ numbers.
import assert from "node:assert/strict";
import test from "node:test";
import {
	getGuiDictionary,
	setGuiDictionary,
} from "../../../packages/engine/src/core/GUI/GUIScriptInterface.js";
import {
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_WIZARD,
} from "../../../packages/engine/src/core/Spellbook.js";
import {
	loadCommonTables,
	resetCommonTables,
} from "../../../packages/engine/src/GUIScripts/CommonTables.js";
import {
	getPriestSpellTable,
	setupSpellLevels,
} from "../../../packages/engine/src/GUIScripts/Spellbook.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/**
 * A 2DA stand-in: `rows` maps a row name (the character level, as a string) to its spell-level
 * cells. A `"*"` cell or an absent row reads the table default (2DAImporter.cpp:102–115).
 */
function slotTable(rows, defaultValue = "0") {
	const names = Object.keys(rows);
	return {
		getRowCount: () => names.length,
		getColumnCount: () => 3,
		queryField(row, column) {
			const cells = rows[String(row)];
			const cell = cells?.[column - 1];
			return cell === undefined || cell === "*" ? defaultValue : String(cell);
		},
		queryFieldSigned(row, column) {
			const n = Number(this.queryField(row, column));
			return Number.isNaN(n) ? 0 : n;
		},
	};
}

const EMPTY = {
	getRowCount: () => 0,
	getColumnCount: () => 0,
	queryField: () => "*",
	queryFieldSigned: () => 0,
	findTableValue: () => -1,
	getRowName: () => "",
};

/** The scroll-caster's class is SORCERER (clastext CLASSID 10) and kit 1 is installed. */
function scene({
	gameType = "bg2ee",
	kit = 0x4001,
	hasDruid = false,
	rows = {},
	className = "SORCERER",
} = {}) {
	const memory = [];
	const pc = {
		getStat: (stat) => {
			if (stat === IE.IE_CLASS) return 10;
			if (stat === IE.IE_KIT) return kit;
			return 0;
		},
		spellbook: {
			setMemorizableSpellsCount: (count, type, level) => memory.push([type, level, count]),
		},
	};
	const classes = { name: className, CLASSID: 10 };
	const tables = {
		classes: EMPTY,
		clastext: {
			getRowCount: () => 1,
			getColumnCount: () => 2,
			queryField: () => "*",
			queryFieldSigned: () => 0,
			findTableValue: (column, value) => (column === "CLASSID" && Number(value) === 10 ? 0 : -1),
			getRowName: () => classes.name,
		},
		clskills: EMPTY,
		mxsplwiz: slotTable(rows),
	};
	const gameData = { loadTable: (name) => tables[String(name).toLowerCase()] ?? EMPTY };
	const svc = {
		gameType,
		gameData,
		hasResource: (name) => name === "clastext" || (name === "MXSPLDRU" && hasDruid),
		loadTable: (name) => tables[String(name).toLowerCase()] ?? EMPTY,
	};
	resetCommonTables();
	loadCommonTables(svc);
	return {
		pc,
		svc,
		memory,
		memoryOf: (type) =>
			memory.filter(([t]) => t === type).map(([, level, count]) => [level, count]),
	};
}

test("GetPriestSpellTable falls back from a missing MXSPLDRU to MXSPLPRS outside IWD2 (Spellbook.py:627–633)", (t) => {
	t.after(() => resetCommonTables());
	const { svc } = scene();
	assert.equal(getPriestSpellTable("MXSPLWIZ", svc), "MXSPLWIZ", "any other table passes through");
	assert.equal(
		getPriestSpellTable("MXSPLDRU", svc),
		"MXSPLPRS",
		"absent → the shared priest table",
	);
	assert.equal(getPriestSpellTable("MXSPLDRU", scene({ hasDruid: true }).svc), "MXSPLDRU");
	const iwd2 = scene({ gameType: "iwd2" });
	assert.equal(getPriestSpellTable("MXSPLDRU", iwd2.svc), "MXSPLDRU", "IWD2 has the table");
	resetCommonTables();
});

test("SetupSpellLevels writes the row's slots and returns their sum, plus one for a specialist (Spellbook.py:637–662)", (t) => {
	t.after(() => {
		setGuiDictionary(new Map());
		resetCommonTables();
	});
	const { pc, svc, memory, memoryOf } = scene({ rows: { 1: [3, 1, "*"] }, className: "WIZARD" });
	// no MAGESCHOOL, no sorcerer book: the row verbatim, the "*" third column reading the default
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_SPELL_TYPE_WIZARD, 1, svc), 4);
	assert.deepEqual(memoryOf(IE_SPELL_TYPE_WIZARD), [
		[0, 3],
		[1, 1],
		[2, 0],
	]);
	// a specialist school adds one slot to each *positive* entry, never to a zero
	memory.length = 0;
	setGuiDictionary(new Map([["MAGESCHOOL", 3]]));
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_SPELL_TYPE_WIZARD, 1, svc), 6);
	assert.deepEqual(memoryOf(IE_SPELL_TYPE_WIZARD), [
		[0, 4],
		[1, 2],
		[2, 0],
	]);
});

test("a sorcerer kit counts as a specialist school on the EEs (Spellbook.py:652,923–928)", (t) => {
	t.after(() => {
		setGuiDictionary(new Map());
		resetCommonTables();
	});
	const rows = { 1: [2, 0, 0] };
	// the class row is SORCERER and a kit is installed, but MAGESCHOOL is unset
	const sorcerer = scene({ rows });
	setGuiDictionary(new Map());
	assert.equal(setupSpellLevels(sorcerer.pc, "MXSPLWIZ", IE_SPELL_TYPE_WIZARD, 1, sorcerer.svc), 3);
	// same actor on a classic engine: IsSorcererKit answers False before it looks at anything
	const classic = scene({ rows, gameType: "bg2" });
	setGuiDictionary(new Map());
	assert.equal(setupSpellLevels(classic.pc, "MXSPLWIZ", IE_SPELL_TYPE_WIZARD, 1, classic.svc), 2);
	// a kitless sorcerer has no kit index, so the +1 is not granted either
	const kitless = scene({ rows, kit: 0x4000 });
	assert.equal(setupSpellLevels(kitless.pc, "MXSPLWIZ", IE_SPELL_TYPE_WIZARD, 1, kitless.svc), 2);
});

test("IWD2: a wizard book adds one unless the kit bit is set, a domain book collapses positive slots to 1 (Spellbook.py:653–659)", (t) => {
	t.after(() => resetCommonTables());
	// a kit is installed (KIT bit 0x4000 set): `not (kit & 0x4000)` fails, so no bonus slot
	const kitted = scene({ gameType: "iwd2", rows: { 1: [3, 1, 0] }, kit: 0x4001 });
	assert.equal(setupSpellLevels(kitted.pc, "MXSPLWIZ", IE_IWD2_SPELL_WIZARD, 1, kitted.svc), 4);
	assert.deepEqual(kitted.memoryOf(IE_IWD2_SPELL_WIZARD), [
		[0, 3],
		[1, 1],
		[2, 0],
	]);
	// the class default kit value: the bonus slot is granted
	const { pc, svc, memory, memoryOf } = scene({ gameType: "iwd2", rows: { 1: [3, 1, 0] }, kit: 0 });
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_IWD2_SPELL_WIZARD, 1, svc), 6);
	assert.deepEqual(memoryOf(IE_IWD2_SPELL_WIZARD), [
		[0, 4],
		[1, 2],
		[2, 0],
	]);
	memory.length = 0;
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_IWD2_SPELL_DOMAIN, 1, svc), 2);
	assert.deepEqual(memoryOf(IE_IWD2_SPELL_DOMAIN), [
		[0, 1],
		[1, 1],
		[2, 0],
	]);
});

test("an absent character-level row writes the table default, not a guess (Spellbook.py:646–648)", (t) => {
	t.after(() => resetCommonTables());
	const { pc, svc, memory, memoryOf } = scene({ rows: { 1: [3, 1, 1] }, className: "WIZARD" });
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_SPELL_TYPE_WIZARD, 9, svc), 0);
	assert.deepEqual(memoryOf(IE_SPELL_TYPE_WIZARD), [
		[0, 0],
		[1, 0],
		[2, 0],
	]);
});
