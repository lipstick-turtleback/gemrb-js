// SPDX-License-Identifier: GPL-2.0-or-later
// r2041 — PST's level-up helpers (`GUIScripts/pst/GUIREC.py:1184–1297`) and `RedrawSkills`.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	gainedWeapProfs,
	getAvatarHeader,
	getConHPBonus,
	getNewTNOSaves,
	getSingleClassHP,
	getThac0,
	isNewMaxTNOLevel,
	redrawSkills,
	resetRecordsWindow,
	setLevelUpState,
	setLevelUpWindow,
} from "../src/GUIScripts/pst/GUIREC.js";

function captureLogs(fn) {
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`), flush() {} };
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

/** A 2DA stand-in: rows and columns resolve by name or by index. */
function makeTable(cols, rows) {
	const rowIndex = new Map(rows.map(([name], i) => [String(name), i]));
	const colIndex = new Map(cols.map((col, i) => [String(col), i]));
	const rowOf = (row) =>
		typeof row === "number" ? (rows[row] ? row : -1) : (rowIndex.get(String(row)) ?? -1);
	const colOf = (col) =>
		typeof col === "number"
			? cols[col] !== undefined
				? col
				: -1
			: (colIndex.get(String(col)) ?? -1);
	const field = (row, col) => {
		const r = rowOf(row);
		const c = colOf(col);
		if (r < 0 || c < 0) return null;
		const value = rows[r][1]?.[cols[c]];
		return value === undefined ? null : value;
	};
	return {
		queryField: field,
		getRowIndex: rowOf,
		getColumnIndex: colOf,
		getRowName: (r) => rows[rowOf(r)]?.[0] ?? "",
	};
}

/** The three save tables share a shape: five rows, one column per 0-based level. */
function saveTable(base) {
	const cols = Array.from({ length: 25 }, (_, i) => String(i));
	const rows = [0, 1, 2, 3, 4].map((i) => [
		`ROW${i}`,
		Object.fromEntries(cols.map((c) => [c, base + i * 2 + Number(c)])),
	]);
	return makeTable(cols, rows);
}

function makePc(stats = {}) {
	const values = new Map(Object.entries(stats).map(([id, value]) => [Number(id), value]));
	return {
		values,
		getStat(id) {
			return this.values.get(id) ?? 0;
		},
	};
}

function makeSvc({ tables = {}, pc = makePc(), vars = new Map() } = {}) {
	const lookups = (name) =>
		tables[String(name).toUpperCase()] ?? tables[String(name).toLowerCase()] ?? null;
	return {
		gameType: "pst",
		pc,
		vars,
		roll: (rolls, sides, modifier) => rolls * sides + modifier,
		loadTable: lookups,
		getVar: (name) => (vars.has(name) ? vars.get(name) : null),
		gameGetSelectedPCSingle: () => pc,
	};
}

function tables() {
	return {
		SAVEWAR: saveTable(10),
		SAVEWIZ: saveTable(13),
		SAVEROG: saveTable(11),
		hpclass: makeTable(
			["TABLE"],
			[
				["FIGHTER", { TABLE: "hpwar" }],
				["MAGE", { TABLE: "hpmag" }],
				["THIEF", { TABLE: "hprog" }],
			],
		),
		hpwar: makeTable(
			["SIDES", "ROLLS", "MODIFIER"],
			Array.from({ length: 21 }, (_, i) => [
				String(i),
				{ SIDES: 10, ROLLS: 1, MODIFIER: i === 20 ? 3 : 1 },
			]),
		),
		HPCONBON: makeTable(
			["WARRIOR", "OTHER"],
			[
				["16", { WARRIOR: 2, OTHER: 1 }],
				["18", { WARRIOR: 3, OTHER: 1 }],
			],
		),
		THAC0: makeTable(
			["1", "10", "20", "60", "61"],
			[
				["FIGHTER", { 1: 20, 10: 11, 20: 1, 60: 1, 61: 0 }],
				["MAGE", { 1: 20, 10: 14, 20: 8, 60: 8, 61: 7 }],
			],
		),
	};
}

function fresh() {
	resetRecordsWindow();
	resetCommonTables();
	setLevelUpWindow(null);
}

test("GetNewTNOSaves reads every class table at its own level (:1184–1217)", () => {
	fresh();
	const pc = makePc({ [IE.IE_LEVEL]: 2, [IE.IE_LEVEL2]: 3, [IE.IE_LEVEL3]: 1 });
	const svc = makeSvc({ tables: tables(), pc });
	// fighter level 2 → column 1, mage 3 → column 2, thief 1 → column 0; the mage climbs to 4
	const saves = [99, 99, 99, 99, 99];
	assert.equal(getNewTNOSaves(svc, pc, "MAGE", saves, 4), true);
	// every class table contributes: SAVEWAR col 1 = 11 + 2i, SAVEWIZ col 3 = 16 + 2i and
	// SAVEROG col 0 = 11 + 2i, so the fighter/thief rows win
	assert.deepEqual(saves, [11, 13, 15, 17, 19]);
});

test("GetNewTNOSaves keeps the better save and skips classes past level 21 (:1202–1216)", () => {
	fresh();
	const pc = makePc({ [IE.IE_LEVEL]: 2, [IE.IE_LEVEL2]: 2, [IE.IE_LEVEL3]: 2 });
	const svc = makeSvc({ tables: tables(), pc });
	const saves = [16, 5, 20, 22, 24]; // rows 0 and 2 are already better than the tables
	assert.equal(getNewTNOSaves(svc, pc, "FIGHTER", saves, 3), true);
	// the fighter's col 2 (12 + 2i) beats the mage's (15 + 2i) and the thief's (13 + 2i)
	assert.deepEqual(saves, [12, 5, 16, 18, 20]);

	// a level-22 fighter's column is past the table (level >= 21), so only mage/thief move
	const high = makePc({ [IE.IE_LEVEL]: 22, [IE.IE_LEVEL2]: 2, [IE.IE_LEVEL3]: 2 });
	const untouched = [99, 99, 99, 99, 99];
	assert.equal(
		getNewTNOSaves(makeSvc({ tables: tables(), pc: high }), high, "MAGE", untouched, 22),
		true,
	);
	// SAVEWIZ column 1 = 14 + 2i, SAVEROG column 1 = 12 + 2i → the thief's are better
	assert.deepEqual(untouched, [12, 14, 16, 18, 20]);
});

test("a missing SAVE table is a logged refusal (:1186–1188)", () => {
	fresh();
	const lines = captureLogs(() =>
		getNewTNOSaves(makeSvc({ tables: {} }), makePc(), "FIGHTER", [9, 9, 9, 9, 9], 2),
	);
	assert.ok(
		lines.some((line) => line.includes("a SAVE table is missing")),
		lines.join("\n"),
	);
});

test("IsNewMaxTNOLevel measures only genuinely new ground (:1220–1224)", () => {
	fresh();
	setLevelUpState({ level: [2, 3, 1], levelDiff: [1, 1, 0] });
	getAvatarHeader().PrimLevel = 3;
	// old levels are 1, 2 and 1 → the previous best is 2; 3 + 1 gained = 4 → two new levels
	assert.equal(isNewMaxTNOLevel(1), 2);
	// a gain that stays under the old best is no new ground at all
	resetRecordsWindow();
	setLevelUpState({ level: [1, 1, 1], levelDiff: [0, 0, 0] });
	assert.equal(isNewMaxTNOLevel(1), 0); // 0 + 1 gained < the old best of 1
});

test("GetSingleClassHP rolls the class table once per level, clamped at 20 (:1226–1251)", () => {
	fresh();
	const svc = makeSvc({ tables: tables() });
	// levels 5 and 6 of hpwar are SIDES 10, ROLLS 1, MODIFIER 1 → 11 each
	assert.equal(getSingleClassHP(svc, makePc(), "FIGHTER", 5, 2), 22);
	// the row clamps at 20 (MODIFIER 3 there → 13) while the level itself does not
	assert.equal(getSingleClassHP(svc, makePc(), "FIGHTER", 21, 2), 26);
});

test("TNO's HP is flat on repeat levels and rolled only for new ones (:1229–1234)", () => {
	fresh();
	setLevelUpState({ level: [2, 1, 1], levelDiff: [0, 0, 0] });
	getAvatarHeader().PrimLevel = 2;
	const svc = makeSvc({ tables: tables() });
	const tno = makePc({ [IE.IE_SPECIFIC]: 2 });
	// one level gained, which is new ground (2 + 1 > the old best 2) → one roll
	assert.equal(getSingleClassHP(svc, tno, "FIGHTER", 2, 1), 11);
	// starting below the old best (2), two gained levels give one new one
	getAvatarHeader().PrimLevel = 1;
	assert.equal(getSingleClassHP(svc, tno, "FIGHTER", 1, 2), 1 + 11);
	// nothing new at all → the flat 1 HP per level
	getAvatarHeader().PrimLevel = 0;
	assert.equal(getSingleClassHP(svc, tno, "FIGHTER", 0, 2), 2);
});

test("a class with no hpclass row is a logged refusal (:1236–1237)", () => {
	fresh();
	const lines = captureLogs(() =>
		getSingleClassHP(makeSvc({ tables: {} }), makePc(), "FIGHTER", 1, 1),
	);
	assert.ok(
		lines.some((line) => line.includes("no hpclass table for FIGHTER")),
		lines.join("\n"),
	);
});

test("GetConHPBonus picks the warrior or other column, half-rate for a pair (:1253–1269)", () => {
	fresh();
	const svc = makeSvc({ tables: tables() });
	const pc = makePc({ [IE.IE_CON]: 18 });
	assert.equal(getConHPBonus(svc, pc, 2, 0, 0), 6); // 3 per fighter level
	assert.equal(getConHPBonus(svc, pc, 2, 0, 1), 2); // 1 per other level
	// the pair: each half floored separately
	assert.equal(getConHPBonus(svc, pc, 3, 3, 2), Math.trunc((3 * 3) / 2) + Math.trunc((1 * 3) / 2));
});

test("TNO's CON bonus only counts new ground, and a missing table logs (:1255–1260)", () => {
	fresh();
	const svc = makeSvc({ tables: tables() });
	const tno = makePc({ [IE.IE_SPECIFIC]: 2, [IE.IE_CON]: 16 });
	// the old best is 1 and PrimLevel 0 + 1 gained reaches it, so nothing is new
	setLevelUpState({ level: [2], levelDiff: [1] });
	assert.equal(getConHPBonus(svc, tno, 1, 0, 0), 0);
	const lines = captureLogs(() => getConHPBonus(makeSvc({ tables: {} }), makePc(), 1, 0, 0));
	assert.ok(
		lines.some((line) => line.includes("HPCONBON is missing")),
		lines.join("\n"),
	);
});

test("GetThac0 clamps at level 60 (:1271–1279)", () => {
	fresh();
	const svc = makeSvc({ tables: tables() });
	assert.equal(getThac0(svc, "FIGHTER", 10), 11);
	assert.equal(getThac0(svc, "MAGE", 20), 8);
	assert.equal(getThac0(svc, "MAGE", 99), 8); // the 60 column, not 61
	const lines = captureLogs(() => getThac0(makeSvc({ tables: {} }), "MAGE", 3));
	assert.ok(
		lines.some((line) => line.includes("THAC0 table is missing")),
		lines.join("\n"),
	);
});

test("GainedWeapProfs reads the charprof row of the next level (:1281–1297)", () => {
	fresh();
	const charprof = makeTable(
		["MORTE", "NAMELESS"],
		[
			["2", { MORTE: 4, NAMELESS: 4 }],
			["3", { MORTE: 6, NAMELESS: 6 }],
		],
	);
	const svc = makeSvc({ tables: { ...tables(), charprof } });
	// the level-up to 3 raises Morte's cap from 4 to 6, so two points arrive
	assert.equal(gainedWeapProfs(svc, makePc(), 2, 2, "MORTE"), 4);
});

test("TNO gains no points because upstream compares the lowercased class (:1282–1283)", () => {
	fresh();
	const charprof = makeTable(["NAMELESS"], [["2", { NAMELESS: 9 }]]);
	const svc = makeSvc({ tables: { ...tables(), charprof } });
	const tno = makePc({ [IE.IE_SPECIFIC]: 2 });
	assert.equal(gainedWeapProfs(svc, tno, 1, 2, "NAMELESS"), 0);
});

test("past level 20 only TNO keeps gaining, one point per three levels (:1294–1296)", () => {
	fresh();
	const svc = makeSvc({ tables: tables() });
	const tno = makePc({ [IE.IE_SPECIFIC]: 2 });
	// currProf - 3 <= nextLevel // 3 → 3 - 3 <= 7
	assert.equal(gainedWeapProfs(svc, tno, 3, 20, "MORTE"), 1);
	assert.equal(gainedWeapProfs(svc, tno, 11, 20, "MORTE"), 0); // 11 - 3 > 7
	assert.equal(gainedWeapProfs(svc, makePc(), 1, 20, "MORTE"), 0); // not TNO
});

test("RedrawSkills unlocks Done only when the skill pool is empty (:881–888)", () => {
	fresh();
	const states = [];
	const win = { getControl: (id) => (id === 0 ? { setState: (s) => states.push(s) } : null) };
	setLevelUpWindow(win);

	redrawSkills(makeSvc({ vars: new Map([["SkillPointsLeft", 0]]) }));
	assert.deepEqual(states, [ButtonState.ENABLED]);
	redrawSkills(makeSvc({ vars: new Map([["SkillPointsLeft", 4]]) }));
	assert.equal(states[1], ButtonState.DISABLED);
	// an unset variable is None upstream, and None != 0 keeps Done locked
	redrawSkills(makeSvc());
	assert.equal(states[2], ButtonState.DISABLED);

	setLevelUpWindow(null);
	const lines = captureLogs(() => redrawSkills(makeSvc()));
	assert.ok(
		lines.some((line) => line.includes("no level-up window to redraw")),
		lines.join("\n"),
	);
});
