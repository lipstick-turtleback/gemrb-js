// SPDX-License-Identifier: GPL-2.0-or-later
// r1979 — iwd2/GUIREC.py, slice 1: the window-free core of the record sheet (exportable, ECL,
// next-level xp, the bonus-spell matrix, favoured class/enemy, and the `[p]` text builders).

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Label } from "../src/core/GUI/Label.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import {
	addIndent,
	colorDiff,
	colorDiff2,
	delimitedStrRefs,
	delimitedText,
	displayFavouredEnemy,
	displaySavingThrows,
	exportable,
	getBonusSpells,
	getECL,
	getFavoredClass,
	getNextLevelExp,
	gnzs,
	hasClassFeatures,
	plusMinusStat,
	resetRecordTables,
	setRecordsTextArea,
} from "../src/GUIScripts/iwd2/GUIREC.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/* ------------------------------------------------------------------ tables */

function table(rows) {
	const names = Object.keys(rows);
	// a 2DA row's columns are its cell keys, numeric or named — GetColumnIndex must find both
	const cols = Object.keys(rows[names[0]] ?? {});
	return {
		getRowCount: () => names.length,
		getColumnCount: (row = 0) => Object.keys(rows[names[row]] ?? {}).length,
		getRowName: (i) => names[i] ?? null,
		getRowIndex: (name) => {
			const i = names.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		getColumnIndex: (name) => {
			const i = cols.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		queryField: (row, col) => {
			const key = typeof row === "number" ? (names[row] ?? row) : row;
			const cell = rows[key];
			if (cell === undefined) return "";
			const name = typeof col === "number" ? cols[col] : col;
			const value = (name !== undefined ? cell[name] : undefined) ?? cell[col] ?? cell[String(col)];
			return value === undefined ? "" : value;
		},
		findTableValue: (col, value, start = 0) => {
			const names2 = Object.keys(rows);
			for (let i = start; i < names2.length; i++) {
				if (rows[names2[i]][col] === value) return i;
			}
			return -1;
		},
	};
}

const empty = () => table({});

function installTables(overrides = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => overrides[name] ?? empty(),
	});
	return getCommonTables();
}

/* -------------------------------------------------------------------- stubs */

function actor(stats = {}) {
	return {
		stats,
		getStat: (id) => stats[id] ?? 0,
		getBase: (id) => stats[id] ?? 0,
	};
}

function area() {
	const parts = [];
	return {
		parts,
		appendText(v) {
			parts.push(String(v));
		},
		text: () => parts.join(""),
	};
}

function spySvc({ pc = null, tables = {} } = {}) {
	const calls = [];
	const svc = {
		// the real binding (GUIScript.cpp:1379–1395), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		calls,
		tables,
		game: { findPC: () => pc },
		hasFeature: () => false,
		GetString: (ref) => `str${ref}`,
		getString: (ref) => `str${ref}`,
		LoadTable: (name) => {
			calls.push(["LoadTable", name]);
			return tables[name] ?? null;
		},
		getPlayerStat: (who, stat, base = 0) => {
			calls.push(["getPlayerStat", stat, base]);
			return base ? (who?.getBase?.(stat) ?? 0) : (who?.getStat?.(stat) ?? 0);
		},
		GetPlayerStat: (who, stat, base = 0) =>
			base ? (who?.getBase?.(stat) ?? 0) : (who?.getStat?.(stat) ?? 0),
	};
	return svc;
}

/* -------------------------------------------------------------------- tests */

test("r1979 the iwd2 record sheet is its own module", () => {
	const iwd2 = resolveGuiScriptModule("iwd2", "GUIREC");
	const bg2 = resolveGuiScriptModule("bg2", "GUIREC");
	assert.equal(typeof iwd2.getBonusSpells, "function");
	assert.notEqual(iwd2, bg2, "iwd2/GUIREC.py replaces bg2/GUIREC.py wholesale");
});

test("r1979 Exportable refuses polymorphed, dead and flagged-out characters (GUIREC.py:41–47)", () => {
	const svc = spySvc();
	const fine = actor({ [IE.IE_MC_FLAGS]: IE.MC_EXPORTABLE });
	assert.equal(exportable(svc, fine), true);

	const noFlag = actor({ [IE.IE_MC_FLAGS]: 0 });
	assert.equal(exportable(svc, noFlag), false, ":43 the export bit");
	const poly = actor({ [IE.IE_MC_FLAGS]: IE.MC_EXPORTABLE, [IE.IE_POLYMORPHED]: 1 });
	assert.equal(exportable(svc, poly), false, ":44 polymorphed");
	const dead = actor({ [IE.IE_MC_FLAGS]: IE.MC_EXPORTABLE, [IE.IE_STATE_ID]: IE.STATE_DEAD });
	assert.equal(exportable(svc, dead), false, ":45 STATE_DEAD");
});

test("r1979 PlusMinusStat, DelimitedText and the indent (GUIREC.py:482–488, 853–858)", () => {
	assert.equal(plusMinusStat(3), "+3", ":487");
	assert.equal(plusMinusStat(0), "+0", "zero still gets the sign");
	assert.equal(plusMinusStat(-2), "-2", ":488");

	const svc = spySvc();
	assert.equal(
		delimitedText(svc, 100, 7, 0),
		"[p]str100: 7[/p]",
		":858 — delimiter and no newline",
	);
	assert.equal(delimitedText(svc, 100, "x", 2), "[p]str100: x[/p]\n\n", ":858 — two newlines");
	assert.equal(delimitedStrRefs(svc, 100, 200, 1), "[p]str100: str200[/p]\n", ":854–855");

	const out = area();
	addIndent(svc, out);
	assert.deepEqual(out.parts, ["   "], ":483 three spaces");
});

test("r1979 GNZS appends only non-zero stats unless forced (GUIREC.py:261–265)", () => {
	const svc = spySvc();
	const pc = actor({ [IE.IE_TURNUNDEADLEVEL]: 5, [IE.IE_LAYONHANDSAMOUNT]: 0 });
	const out = area();
	gnzs(svc, pc, 300, IE.IE_TURNUNDEADLEVEL, false, out);
	assert.deepEqual(out.parts, ["[p]str300: 5[/p]"], ":263–264");

	out.parts.length = 0;
	gnzs(svc, pc, 301, IE.IE_LAYONHANDSAMOUNT, false, out);
	assert.deepEqual(out.parts, [], "a zero stat is skipped");

	out.parts.length = 0;
	gnzs(svc, pc, 301, IE.IE_LAYONHANDSAMOUNT, true, out);
	assert.deepEqual(out.parts, ["[p]str301: 0[/p]"], "force prints the zero");
});

test("r1979 ColorDiff paints green up, red down, white level (GUIREC.py:116–133)", () => {
	const seen = [];
	const label = new Label(new Region(0, 0, 10, 10));
	label.setColors = ({ r, g, b }) => seen.push({ r, g, b });
	colorDiff(label, 2);
	colorDiff(label, -2);
	colorDiff(label, 0);
	assert.deepEqual(
		seen,
		[
			{ r: 0, g: 255, b: 0 },
			{ r: 255, g: 0, b: 0 },
			{ r: 255, g: 255, b: 255 },
		],
		":119–124",
	);

	seen.length = 0;
	colorDiff2(label, 1);
	colorDiff2(label, 0);
	assert.deepEqual(
		seen,
		[
			{ r: 255, g: 255, b: 0 },
			{ r: 255, g: 255, b: 255 },
		],
		":128–133",
	);
});

test("r1979 DisplaySavingThrows prints the heading and the three throws (GUIREC.py:248–258)", () => {
	const svc = spySvc();
	const pc = actor({
		[IE.IE_SAVEFORTITUDE]: 4,
		[IE.IE_SAVEREFLEX]: -1,
		[IE.IE_SAVEWILL]: 0,
	});
	const out = area();
	displaySavingThrows(svc, pc, out);
	assert.equal(out.parts[0], "\n[color=ffff00]str17379[/color]\n", ":249");
	assert.deepEqual(out.parts.slice(1), [
		"[p]str17380: +4[/p]",
		"[p]str17381: -1[/p]",
		"[p]str17382: +0[/p]",
	]);
});

test("r1979 HasClassFeatures covers turning, backstab, lay on hands and the monk (GUIREC.py:175–189)", () => {
	const svc = spySvc();
	assert.equal(hasClassFeatures(svc, actor({})), false);
	for (const stat of [
		IE.IE_TURNUNDEADLEVEL,
		IE.IE_BACKSTABDAMAGEMULTIPLIER,
		IE.IE_LAYONHANDSAMOUNT,
		IE.IE_LEVELMONK,
	]) {
		assert.equal(hasClassFeatures(svc, actor({ [stat]: 1 })), true, `stat ${stat} qualifies`);
	}
});

test("r1979 GetFavoredClass reads the right nibble (GUIREC.py:206–213)", () => {
	const svc = spySvc();
	// sex 1 (male) reads the low nibble; the result is the code minus one
	assert.equal(getFavoredClass(svc, actor({ [IE.IE_SEX]: 1 }), 0x0105), 5 - 1);
	// everyone else reads the second byte
	assert.equal(getFavoredClass(svc, actor({ [IE.IE_SEX]: 2 }), 0x0105), 1 - 1);
});

test("r1979 GetECL asks the race row for its ECL column (GUIREC.py:215–221)", () => {
	// on IWD2 RaceData is racetext itself (CommonTables.py:50–51), which is where ECL lives
	const racetext = table({ HUMAN: { ID: 1, ECL: -1 } });
	installTables({ racetext });
	const svc = spySvc();
	assert.equal(getECL(svc, actor({ [IE.IE_RACE]: 1 })), -1, ":221 — the ECL cell is signed");
	resetCommonTables();
});

test("r1979 GetNextLevelExp clamps the adjustment and answers 0 past the table (GUIREC.py:222–234)", () => {
	// xplevel rows are classes and its columns are levels; upstream reads row 4
	const row4 = {};
	for (let col = 1; col <= 20; col++) row4[col] = col * 1000;
	const nextLevel = table({ 0: {}, 1: {}, 2: {}, 3: {}, 4: row4 });
	installTables({ xplevel: nextLevel });
	const svc = spySvc();

	// GetColumnCount(4) is row 4's own width (21 with the header cell), so levels < 15 stay
	// inside the table
	assert.equal(getNextLevelExp(svc, 3, 0), 3000, ":229 row 4, column Level");
	assert.equal(getNextLevelExp(svc, 3, 2), 5000, ":225 the adjustment shifts the column");
	assert.equal(getNextLevelExp(svc, 3, 99), 8000, ":225–226 clamped to 5");
	assert.equal(getNextLevelExp(svc, 3, 0, 1), "3000", ":230 the string form");
	assert.equal(getNextLevelExp(svc, 16, 0), 0, ":234 past the table");
	assert.equal(getNextLevelExp(svc, 16, 0, 1), "str24342", ":232–233 godhood");
	resetCommonTables();
});

test("r1979 GetBonusSpells walks the classes with a casting stat (GUIREC.py:135–173)", () => {
	const classSkills = table({
		MAGE: { CASTING: IE.IE_INT, CLERICSPELL: "*", MAGESPELL: "mxsplwiz" },
		FIGHTER: { CASTING: "*" },
	});
	const mxsplwiz = table({
		3: { 1: 2, 2: 1 },
	});
	const mxsplbon = table({
		16: { 1: 1, 2: 0 },
		18: { 1: 1, 2: 1 },
	});
	// classes row 9 (0-based) is the mage row GetClassRowName(i, "index") reads
	const classes = table({
		a: {},
		b: {},
		c: {},
		d: {},
		e: {},
		f: {},
		g: {},
		h: {},
		i: {},
		MAGE: {},
	});
	installTables({ clskills: classSkills, classes });
	const svc = spySvc({ tables: { mxsplbon, mxsplwiz } });
	const stats = { [IE.IE_TITLE1]: 7000, [IE.IE_INT]: 18 };
	// sorcerer (LEVELS[9]) level 3 is the only class with any level
	stats[LEVELS[9]] = 3;
	const pc = actor(stats);

	const { bonusSpells, classes: rows } = getBonusSpells(svc, pc);
	assert.deepEqual(rows, [7000], "the casting class is listed by its title strref (:162)");
	assert.deepEqual(bonusSpells[7000], [1, 1], ":165–166 — two columns before the blank cell");
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "LoadTable").map((c) => c[1]),
		["mxsplbon", "haterace", "mxsplwiz"],
		"the class's own spell table, plus the two module tables",
	);
	resetCommonTables();
	resetRecordTables();
});

test("W17-S6-03: a `*` CASTING cell skips the class before any stat read (GUIREC.py:146–151)", () => {
	// The old guard ran after `Number(cell) || 0`, so "*" became 0 and every non-caster class
	// read IE_HITPOINTS (stat 0), logging a spurious error on every record redraw. The class
	// must drop out on the raw cell, exactly like `if Stat == "*": continue`.
	// every row carries the same columns: the 2DA stub derives its column list from row 0
	const classSkills = table({
		FIGHTER: { CASTING: "*", CLERICSPELL: "*", MAGESPELL: "*" },
		MAGE: { CASTING: IE.IE_INT, CLERICSPELL: "*", MAGESPELL: "mxsplwiz" },
	});
	const classes = table({
		FIGHTER: {},
		b: {},
		c: {},
		d: {},
		e: {},
		f: {},
		g: {},
		h: {},
		i: {},
		MAGE: {},
	});
	installTables({ clskills: classSkills, classes });
	const svc = spySvc({
		tables: { mxsplwiz: table({ 3: { 1: 2 } }), mxsplbon: table({ 16: { 1: 1 }, 18: { 1: 1 } }) },
	});
	const stats = { [IE.IE_TITLE1]: 7000, [IE.IE_INT]: 18 };
	stats[LEVELS[0]] = 1; // the fighter row is levelled, so the loop reaches its CASTING cell
	stats[LEVELS[9]] = 3; // and a real caster is present, so the matrix is not empty
	const { classes: rows } = getBonusSpells(svc, actor(stats));
	assert.deepEqual(rows, [7000], "only the caster class is listed");
	assert.equal(
		svc.calls.filter((c) => c[0] === "getPlayerStat" && c[1] === 0).length,
		0,
		"no class reads stat 0 (IE_HITPOINTS) — the `*` guard is live",
	);
	assert.ok(
		svc.calls.some((c) => c[0] === "getPlayerStat" && c[1] === IE.IE_INT),
		"the numeric CASTING cell is still read",
	);
	resetCommonTables();
	resetRecordTables();
});

test("r1979 DisplayFavouredEnemy names the race and weakens later picks (GUIREC.py:190–204)", () => {
	const hateRace = table({ DRAGON: { 0: 3001, 1: 5 }, GOBLIN: { 0: 3002, 1: 6 } });
	installTables();
	const svc = spySvc({ tables: { haterace: hateRace } });
	const pc = actor({ [IE.IE_HATEDRACE]: 5, [IE.IE_HATEDRACE2]: 6 });
	const out = area();

	// ranger level 6 → (6 + 4) // 5 = 2
	displayFavouredEnemy(svc, pc, 6, -1, out);
	assert.deepEqual(out.parts, ["[p]str3001: +2[/p]"], ":202 — the name is a strref (StrRefFromPy)");

	out.parts.length = 0;
	displayFavouredEnemy(svc, pc, 6, 0, out);
	assert.deepEqual(out.parts, ["[p]str3002: +1[/p]"], ":204 — one weaker for the second pick");

	out.parts.length = 0;
	displayFavouredEnemy(svc, actor({}), 6, -1, out);
	assert.deepEqual(out.parts, [], ":197 a race with no hated enemy prints nothing");
	resetCommonTables();
	resetRecordTables();
});

test("r1979 the record text area is a module global the panes share (GUIREC.py:27)", () => {
	const out = area();
	setRecordsTextArea(out);
	const svc = spySvc();
	gnzs(svc, actor({ [IE.IE_TURNUNDEADLEVEL]: 2 }), 400, IE.IE_TURNUNDEADLEVEL);
	assert.deepEqual(out.parts, ["[p]str400: 2[/p]"], "the default area is the module's");
	setRecordsTextArea(null);
});
