// SPDX-License-Identifier: GPL-2.0-or-later
// r1982 — iwd2/GUIREC.py:267–480, DisplayGeneral: the record's first page.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { displayGeneral, resetRecordTables } from "../src/GUIScripts/iwd2/GUIREC.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { EXTRASETTINGS, PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

/* ------------------------------------------------------------------ tables */

function table(rows) {
	const names = Object.keys(rows);
	const cols = Object.keys(rows[names[0]] ?? {});
	const stub = {
		names,
		rows,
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
		queryFieldSigned: (row, col) => Number(stub.queryField(row, col)) || 0,
		queryFieldUnsigned: (row, col) => Number(stub.queryField(row, col)) >>> 0,
		queryFieldAsStrRef: (row, col) => {
			const key = typeof row === "number" ? (names[row] ?? row) : row;
			const value = rows[key]?.[col];
			return value === undefined || value === "" ? -1 : Number(value);
		},
		findTableValue: (col, value, start = 0) => {
			for (let i = start; i < names.length; i++) if (rows[names[i]][col] === value) return i;
			return -1;
		},
	};
	return stub;
}

const empty = () => table({});

function installTables(overrides = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		// optional tables (aligns, kitlist, …) load only when HasResource says they exist
		hasResource: (name) => name in overrides,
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

function spySvc({ tables = {}, stats = null } = {}) {
	const calls = [];
	const tokens = new Map();
	const svc = {
		// the real binding (GUIScript.cpp:1381–1397), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		calls,
		tokens,
		tables,
		strings: new Map(),
		GetString: (ref) => `str${ref}`,
		getString: (ref) => `str${ref}`,
		LoadTable: (name) => {
			calls.push(["LoadTable", name]);
			return tables[name] ?? null;
		},
		loadTable: (name) => tables[name] ?? null,
		SetToken: (name, v) => tokens.set(name, String(v)),
		getPlayerStat: (who, stat, base = 0) => {
			if (typeof who === "object" && who) {
				return base ? (who.getBase?.(stat) ?? 0) : (who.getStat?.(stat) ?? 0);
			}
			// the 3-arg GetAbilityBonus form passes no actor: read the prepared map
			return stats?.[stat] ?? 0;
		},
		GetPlayerStat: (who, stat, base = 0) =>
			base ? (who?.getBase?.(stat) ?? 0) : (who?.getStat?.(stat) ?? 0),
		GetMultiClassPenalty: () => 0,
		GetPlayerStates: () => "",
		GetDamageReduction: () => -1,
	};
	return svc;
}

/* -------------------------------------------------------------------- tests */

test("r1982 DisplayGeneral prints the level block and the highest class (GUIREC.py:271–300)", () => {
	const racetext = table({ HUMAN: { ID: 1, UPPERCASE: 5001, ECL: 0, FAVORED_CLASS: -1 } });
	// classes.2da rows follow the LEVELS order, so row i is the class whose level stat is LEVELS[i]
	const classRows = {};
	for (let i = 0; i < 11; i++) classRows[`CLASS${i}`] = { LOWER: 6000 + i, CLASSID: i + 1 };
	// LEVELS[2] is the cleric slot and LEVELS[4] the fighter one; give them distinct titles
	classRows.CLASS2 = { LOWER: 6100, CLASSID: 3 };
	classRows.CLASS4 = { LOWER: 6200, CLASSID: 5 };
	const classes = table(classRows);
	installTables({ racetext, classes, clskills: empty() });
	const svc = spySvc();
	const stats = { [IE.IE_TITLE1]: 0, [IE.IE_CLASSLEVELSUM]: 4, [IE.IE_RACE]: 1, [IE.IE_XP]: 5000 };
	stats[LEVELS[4]] = 3;
	stats[LEVELS[2]] = 1;
	const out = area();
	displayGeneral(svc, actor(stats), out);
	const text = out.text();

	assert.ok(text.includes("str40308 - str40309: 4"), ":274–276 the summed level header");
	// :289 — one row per class that has a level, by its GetActorClassTitle strref
	assert.ok(text.includes("[p]str6100: 1[/p]"), "the LEVELS[2] class row");
	assert.ok(text.includes("[p]str6200: 3[/p]"), "the LEVELS[4] class row");
	assert.equal((text.match(/\[p\]str6[12]00: /g) ?? []).length, 2, "one row per levelled class");
	// :303–311 — FAVORED_CLASS -1 means "the highest class", i.e. the fighter row's LOWER cell
	assert.ok(text.includes("[p]str40310: str6200[/p]"), "the highest class is the favoured one");
	resetCommonTables();
	resetRecordTables();
});

test("r1982 DisplayGeneral shows xp, the next level and the multiclass penalty (:313–334)", () => {
	installTables({ racetext: table({ HUMAN: { ID: 1, ECL: 0, FAVORED_CLASS: -1 } }) });
	// xplevel: row 4 wide enough to stay inside the table
	const row4 = {};
	for (let col = 1; col <= 20; col++) row4[col] = col * 1000;
	const nextLevel = table({ 0: {}, 1: {}, 2: {}, 3: {}, 4: row4 });
	const common = getCommonTables();
	common.NextLevel = nextLevel;

	const svc = spySvc();
	svc.GetMultiClassPenalty = () => 20;
	const stats = { [IE.IE_CLASSLEVELSUM]: 3, [IE.IE_XP]: 5000, [IE.IE_RACE]: 1 };
	const out = area();
	displayGeneral(svc, actor(stats), out);
	const text = out.text();

	assert.ok(text.includes("str17089"), ":314 the experience heading");
	assert.ok(text.includes("[p]str369285000[/p]"), ":318–319 the xp itself (empty delimiter)");
	assert.ok(text.includes("[p]str17091: 3000[/p]"), ":320 the next level's cost (string form)");
	assert.equal(svc.tokens.get("XPPENALTY"), "20%", ":332 the penalty travels as a token");
	resetCommonTables();
	resetRecordTables();
});

test("r1982 DisplayGeneral renders each active state from statdesc (:336–344)", () => {
	const statdesc = table({ 10: { DESCRIPTION: 7001 }, 12: { DESCRIPTION: 7002 } });
	installTables({ racetext: table({ HUMAN: { ID: 1, ECL: 0, FAVORED_CLASS: -1 } }) });
	const svc = spySvc({ tables: { statdesc } });
	// states 76 and 78 → rows 10 and 12 (code - 66)
	svc.GetPlayerStates = () => String.fromCharCode(76, 78);
	const out = area();
	displayGeneral(svc, actor({ [IE.IE_RACE]: 1 }), out);
	const text = out.text();

	assert.ok(text.includes("str32052"), ":337 the states heading");
	assert.ok(text.includes("[cap][int=76]%[/cap][p]str7001[/p]"), ":341–344 state 76");
	assert.ok(text.includes("[cap][int=78]%[/cap][p]str7002[/p]"), "state 78");
	resetCommonTables();
	resetRecordTables();
});

test("r1982 DisplayGeneral names the modal feat and only levels two of them (:346–358)", () => {
	installTables({ racetext: table({ HUMAN: { ID: 1, ECL: 0, FAVORED_CLASS: -1 } }) });
	// power attack (EXTRASETTINGS + 4) at level 3
	const svc = spySvc();
	const stats = { [IE.IE_RACE]: 1, [EXTRASETTINGS + 4]: 3 };
	const out = area();
	displayGeneral(svc, actor(stats), out);
	assert.ok(
		out.text().includes("[p]str39817 3[/p]"),
		":308 power attack prints its level (space delimiter)",
	);

	// rapid shot (EXTRASETTINGS + 7) has no level: only the name
	const svc2 = spySvc();
	const out2 = area();
	displayGeneral(svc2, actor({ [IE.IE_RACE]: 1, [EXTRASETTINGS + 7]: 1 }), out2);
	assert.ok(out2.text().includes("[p]str39821 [/p]"), ":355–357 the unlevelled feat prints empty");
	resetCommonTables();
	resetRecordTables();
});

test("r1982 DisplayGeneral prints race, alignment, saves and class features (:360–393)", () => {
	const racetext = table({ HUMAN: { ID: 1, UPPERCASE: 5001, ECL: 0, FAVORED_CLASS: -1 } });
	const aligns = table({ LAWFUL_GOOD: { 2: 8100, 3: 1 } });
	installTables({ racetext, aligns });
	const svc = spySvc();
	const stats = {
		[IE.IE_RACE]: 1,
		[IE.IE_ALIGNMENT]: 1,
		[IE.IE_LEVELTHIEF]: 5,
		[IE.IE_TURNUNDEADLEVEL]: 4,
		[IE.IE_LAYONHANDSAMOUNT]: 8,
		[IE.IE_SAVEFORTITUDE]: 3,
		[IE.IE_SAVEREFLEX]: 2,
		[IE.IE_SAVEWILL]: 1,
	};
	const out = area();
	displayGeneral(svc, actor(stats), out);
	const text = out.text();

	assert.ok(text.includes("[p]str5001[/p]"), ":362 the race through its UPPERCASE strref");
	assert.ok(text.includes("[p]str8100[/p]"), ":368 the alignment's NAME column");
	assert.ok(text.includes("[p]str17380: +3[/p]"), ":373 the saving throws");
	assert.ok(text.includes("[p]str12126: 4[/p]"), ":379 turning level");
	assert.ok(text.includes("[p]str24898: 3d6[/p]"), ":383 (5 + 1) // 2 backstab dice");
	assert.ok(text.includes("[p]str12127: 8[/p]"), ":385 lay on hands");
	resetCommonTables();
	resetRecordTables();
});

test("r1982 DisplayGeneral prints the fourteen resistances and the damage reduction (:435–486)", () => {
	installTables({ racetext: table({ HUMAN: { ID: 1, ECL: 0, FAVORED_CLASS: -1 } }) });
	const svc = spySvc();
	svc.GetDamageReduction = (who, enchantment, type) => {
		if (type !== 0) return -1;
		if (enchantment === 10) return 2; // the "cheat" baseline
		return enchantment === 2 ? 5 : 2;
	};
	const stats = {
		[IE.IE_RACE]: 1,
		[IE.IE_RESISTMAGIC]: 0, // forced row: prints even at zero
		[IE.IE_RESISTFIRE]: 30,
	};
	const out = area();
	displayGeneral(svc, actor(stats), out);
	const text = out.text();

	assert.ok(text.includes("[p]str15581: 0[/p]"), ":442 magic always prints");
	assert.ok(text.includes("[p]str14012: 30[/p]"), ":444 fire");
	assert.equal(text.includes("str14014"), false, "an unset resistance is skipped");
	// 5 - 2 = 3, at enchantment 2 → prints "+3"
	assert.ok(text.includes("[p]str40316: 3/+3[/p]"), ":482–486 the reduction and its bypass level");
	assert.ok(text.includes("str39325"), ":479 the header appears once");
	resetCommonTables();
	resetRecordTables();
});

test("r1982 DisplayGeneral prints the ranger's favoured enemies with the right heading (:395–410)", () => {
	const racetext = table({ HUMAN: { ID: 1, ECL: 0, FAVORED_CLASS: -1 } });
	const clskills = empty();
	installTables({ racetext, clskills });
	const hateRace = table({ DRAGON: { 0: 3001, 1: 5 } });
	const svc = spySvc({ tables: { haterace: hateRace, mxsplbon: empty() } });
	const stats = { [IE.IE_RACE]: 1, [IE.IE_LEVELRANGER]: 6, [IE.IE_HATEDRACE]: 5 };

	const out = area();
	displayGeneral(svc, actor(stats), out);
	assert.ok(out.text().includes("str15982"), ":400 past level 5 the greater heading");
	assert.ok(out.text().includes("[p]str3001: +2[/p]"), ":404 the favoured enemy row");

	const low = area();
	displayGeneral(svc, actor({ ...stats, [IE.IE_LEVELRANGER]: 3 }), low);
	assert.ok(low.text().includes("str15897"), ":402 the lesser heading at level 3");
	resetCommonTables();
	resetRecordTables();
});
