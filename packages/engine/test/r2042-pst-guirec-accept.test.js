// SPDX-License-Identifier: GPL-2.0-or-later
// r2042 — PST's level-up accept press and the specialisation bonuses
// (`GUIScripts/pst/GUIREC.py:741–783` and `:785–879`).

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	acceptLevelUp,
	getAvatarHeader,
	getLevelUpState,
	handleSpecializationBonuses,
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
	return {
		queryField(row, col) {
			const r = rowOf(row);
			const c = colOf(col);
			if (r < 0 || c < 0) return null;
			const value = rows[r][1]?.[cols[c]];
			return value === undefined ? null : value;
		},
		getRowCount: () => rows.length,
		getRowName: (r) => rows[rowOf(r)]?.[0] ?? "",
		getRowIndex: (row) => rowOf(row),
		getColumnIndex: (col) => colOf(col),
		findTableValue(col, value) {
			const c = colOf(col);
			return rows.findIndex(([, cells]) => (cells[cols[c]] ?? null) === value);
		},
		queryDefault: () => "*",
	};
}

/** Every table CommonTables requires, with the four PST class rows (:369). */
function classTables() {
	const empty = () => makeTable(["A"], []);
	const classRows = [
		["FIGHTER", { ID: 1, LOWER: "fighter", CLASSID: 1 }],
		["MAGE", { ID: 2, LOWER: "mage", CLASSID: 2 }],
		["CLERIC", { ID: 3, LOWER: "cleric", CLASSID: 3 }],
		["THIEF", { ID: 4, LOWER: "thief", CLASSID: 4 }],
	];
	return {
		classes: makeTable(["ID"], classRows),
		clastext: makeTable(["CLASSID", "LOWER"], classRows),
		clskills: makeTable(["FIGHTER"], [["OPEN_LOCKS", { FIGHTER: 1 }]]),
		racetext: empty(),
		racedata: empty(),
		xplevel: empty(),
		strmod: empty(),
		strmodex: empty(),
		spldisp: empty(),
		itemtype: empty(),
		ability: empty(),
	};
}

function makePc(stats = {}) {
	const values = new Map(Object.entries(stats).map(([id, value]) => [Number(id), value]));
	return {
		values,
		getGlobalID: () => 42,
		getStat(id) {
			return this.values.get(id) ?? 0;
		},
		getBase(id) {
			return this.getStat(id);
		},
	};
}

/** The facade both functions read, recording every stat write, global and action string. */
function makeSvc({ pc = makePc(), gameVar = 0 } = {}) {
	const writes = [];
	const globals = [];
	const actions = [];
	const tables = classTables();
	const lookup = (name) => tables[String(name).toLowerCase()] ?? null;
	const svc = {
		gameType: "pst",
		pc,
		writes,
		globals,
		actions,
		setPlayerStat: (who, statID, value) => {
			writes.push([statID, value]);
			who.values.set(statID, value);
		},
		getPlayerStat: (who, statID, base = 0) => (base ? who.getBase(statID) : who.getStat(statID)),
		getString: (ref) => `STR:${ref}`,
		GetGameVar: (name) => (name === "Specialist" ? gameVar : 0),
		SetGlobal: (name, context, value) => {
			globals.push([name, context, value]);
		},
		executeString: (text, sender) => {
			actions.push([text, sender]);
		},
		gameGetSelectedPCSingle: () => pc,
		game: { getSelectedPCSingle: () => pc, services: { getTokenDictionary: () => new Map() } },
		gameData: { loadTable: lookup },
		loadTable: lookup,
		loadWindow: () => null,
		// clastext is optional-but-present for the class row lookup (CommonTables.py:50–51)
		hasResource: (name) => String(name).toLowerCase() === "clastext",
		getVar: () => null,
	};
	return svc;
}

/** A facade with the shared tables loaded, like a live boot would have them. */
function fresh({ pc = makePc(), gameVar = 0 } = {}) {
	resetRecordsWindow();
	resetCommonTables();
	const svc = makeSvc({ pc, gameVar });
	loadCommonTables(svc);
	setLevelUpWindow(null);
	return svc;
}

test("AcceptLevelUp writes the five saves and both HP pools (:744–752)", () => {
	const svc = fresh();
	const pc = svc.pc;
	pc.values.set(IE.IE_MAXHITPOINTS, 20);
	pc.values.set(IE.IE_HITPOINTS, 12);
	setLevelUpState({ savThrows: [1, 2, 3, 4, 5], hpGained: 7, numOfPrimLevUp: 1 });
	const lines = captureLogs(() => acceptLevelUp(svc));
	const writes = new Map(svc.writes);
	assert.equal(writes.get(IE.IE_SAVEVSDEATH), 1);
	assert.equal(writes.get(IE.IE_SAVEVSWANDS), 2);
	assert.equal(writes.get(IE.IE_SAVEVSPOLY), 3);
	assert.equal(writes.get(IE.IE_SAVEVSBREATH), 4);
	assert.equal(writes.get(IE.IE_SAVEVSSPELL), 5);
	assert.equal(writes.get(IE.IE_MAXHITPOINTS), 27);
	assert.equal(writes.get(IE.IE_HITPOINTS), 19);
	assert.equal(writes.get(IE.IE_LEVEL), 1); // 0 + one primary level
	assert.ok(
		lines.some((line) => line.includes("no skill window to save")),
		lines.join("\n"),
	);
	assert.ok(
		lines.some((line) => line.includes("no new-spell state to save")),
		lines.join("\n"),
	);
});

test("a companion's proficiency point goes into its chosen weapon (:754–757)", () => {
	const svc = fresh();
	setLevelUpState({ weapProfType: 2, currWeapProf: 3, weapProfGained: 2, numOfPrimLevUp: 1 });
	acceptLevelUp(svc);
	const writes = new Map(svc.writes);
	assert.equal(writes.get(IE.IE_PROFICIENCYBASTARDSWORD + 2), 5);
	assert.equal(writes.has(IE.IE_FREESLOTS), false);
});

test("TNO's point goes into the free slots and his level into the current class stat (:758–771)", () => {
	const pc = makePc({ [IE.IE_SPECIFIC]: 2, [IE.IE_FREESLOTS]: 4, [IE.IE_CLASS]: 2 });
	const svc = fresh({ pc });
	setLevelUpState({ weapProfType: -1, weapProfGained: 1, numOfPrimLevUp: 2, numOfSecoLevUp: 0 });
	getAvatarHeader().PrimLevel = 5;
	acceptLevelUp(svc);
	const writes = new Map(svc.writes);
	assert.equal(writes.get(IE.IE_FREESLOTS), 5);
	// PST class 2 is the mage, so his level lands in IE_LEVEL2
	assert.equal(writes.get(IE.IE_LEVEL2), 7);
	assert.equal(writes.has(IE.IE_LEVEL), false);
});

test("a multiclass pair raises both levels (:768–771)", () => {
	const pc = makePc({ [IE.IE_SPECIFIC]: 1, [IE.IE_CLASS]: 1 });
	const svc = fresh({ pc });
	pc.values.set(IE.IE_LEVEL, 3);
	pc.values.set(IE.IE_LEVEL2, 1);
	setLevelUpState({ numOfPrimLevUp: 2, numOfSecoLevUp: 1 });
	getAvatarHeader().SecoLevel = 2;
	acceptLevelUp(svc);
	const writes = new Map(svc.writes);
	assert.equal(writes.get(IE.IE_LEVEL), 5);
	assert.equal(writes.get(IE.IE_LEVEL2), 2);
});

test("AcceptLevelUp saves the skills and the new spells, then closes the page (:773–783)", () => {
	// TNO, so NewLife's own stats page is reached and logs its missing GUICG window
	const svc = fresh({ pc: makePc({ [IE.IE_SPECIFIC]: 2, [IE.IE_CLASS]: 1 }) });
	let savedSkills = 0;
	const closed = [];
	setLevelUpWindow({ close: () => closed.push(true) });
	setLevelUpState({
		numOfPrimLevUp: 1,
		newCharacteristicPts: 2, // non-zero, or NewLife returns before loading
		skills: {
			save: () => {
				savedSkills += 1;
			},
		},
		spells: { deltaW: 0, deltaD: 0, newW: [], newD: [], oldW: [], oldD: [], casterFlags: [] },
	});
	const lines = captureLogs(() => acceptLevelUp(svc));
	assert.equal(savedSkills, 1);
	assert.equal(closed.length, 1);
	assert.ok(
		lines.some((line) => line.includes("GUICG")),
		lines.join("\n"),
	);
});

test("AcceptLevelUp without a selection is a logged refusal (:743)", () => {
	fresh();
	const svc = makeSvc();
	svc.gameGetSelectedPCSingle = () => null;
	const lines = captureLogs(() => acceptLevelUp(svc));
	assert.ok(
		lines.some((line) => line.includes("AcceptLevelUp: no selected PC")),
		lines.join("\n"),
	);
});

test("HandleSpecializationBonuses returns nothing once every upgrade is spent (:810–813)", () => {
	const pc = makePc();
	const svc = fresh({ pc, gameVar: 4 });
	assert.equal(handleSpecializationBonuses(svc, pc, "FIGHTER", 9, 12), "");
	assert.equal(svc.writes.length, 0);
	assert.equal(svc.globals.length, 0);
});

test("the level-7 grant sets the class's stat and GLOBAL Specialist (:835–849)", () => {
	const fighter = makePc({ [IE.IE_STR]: 15 });
	const svc = fresh({ pc: fighter });
	const text = handleSpecializationBonuses(svc, fighter, "FIGHTER", 6, 7);
	assert.equal(fighter.getStat(IE.IE_STR), 16);
	assert.deepEqual(svc.globals, [["Specialist", "GLOBAL", 1]]);
	assert.equal(text, "STR:41274 "); // the buff's own floating message, trailing space and all
	assert.deepEqual(svc.actions, [["FloatMessage(42, 1041274)", fighter]]);

	const thief = makePc();
	const svcT = fresh({ pc: thief });
	handleSpecializationBonuses(svcT, thief, "THIEF", 6, 7);
	assert.equal(thief.getStat(IE.IE_DEX), 1);
	assert.deepEqual(svcT.globals, [["Specialist", "GLOBAL", 2]]);

	const mage = makePc();
	const svcM = fresh({ pc: mage });
	handleSpecializationBonuses(svcM, mage, "MAGE", 6, 7);
	assert.equal(mage.getStat(IE.IE_INT), 1);
	assert.deepEqual(svcM.globals, [["Specialist", "GLOBAL", 3]]);
});

test("no grant before level 7, and none again before 12 (:851–862)", () => {
	const pc = makePc();
	const svc = fresh({ pc });
	assert.equal(handleSpecializationBonuses(svc, pc, "FIGHTER", 5, 6), "");
	assert.equal(svc.writes.length, 0);

	const veteran = makeSvc({ pc, gameVar: 1 });
	assert.equal(handleSpecializationBonuses(veteran, pc, "FIGHTER", 10, 11), "");
	assert.equal(veteran.writes.length, 0);
});

test("the level-12 fighter upgrade bumps STR, CON and both HP pools (:864–871)", () => {
	const pc = makePc({
		[IE.IE_STR]: 16,
		[IE.IE_CON]: 15,
		[IE.IE_MAXHITPOINTS]: 40,
		[IE.IE_HITPOINTS]: 30,
	});
	const svc = fresh({ pc, gameVar: 1 }); // the fighter took the level-7 grant
	const text = handleSpecializationBonuses(svc, pc, "FIGHTER", 11, 12);
	assert.equal(pc.getStat(IE.IE_STR), 17);
	assert.equal(pc.getStat(IE.IE_CON), 16);
	assert.equal(pc.getStat(IE.IE_MAXHITPOINTS), 43);
	assert.equal(pc.getStat(IE.IE_HITPOINTS), 33);
	assert.deepEqual(svc.globals, [["Specialist", "GLOBAL", 4]]);
	// STR, CON and the HP pool float their message; MAXHITPOINTS has none
	assert.equal(svc.actions.length, 3);
	assert.equal(text, "STR:41274 STR:41273 STR:39438 ");
});

test("a thief's level-12 upgrade is DEX +1 and luck +1 (:872–876)", () => {
	const pc = makePc();
	const svc = fresh({ pc, gameVar: 2 });
	const text = handleSpecializationBonuses(svc, pc, "THIEF", 11, 12);
	assert.equal(pc.getStat(IE.IE_DEX), 2);
	assert.equal(pc.getStat(IE.IE_LUCK), 1);
	assert.deepEqual(svc.globals, [["Specialist", "GLOBAL", 5]]);
	assert.equal(text, "STR:41276 STR:41272 ");
});

test("a mage's level-12 upgrade is INT +2, WIS +1 and lore +5 (:877–879)", () => {
	const pc = makePc();
	const svc = fresh({ pc, gameVar: 3 });
	const text = handleSpecializationBonuses(svc, pc, "MAGE", 11, 12);
	assert.equal(pc.getStat(IE.IE_INT), 2);
	assert.equal(pc.getStat(IE.IE_WIS), 1);
	assert.equal(pc.getStat(IE.IE_LORE), 5);
	assert.deepEqual(svc.globals, [["Specialist", "GLOBAL", 6]]);
	assert.equal(text, "STR:39440 STR:41271 STR:39439 ");
});

test("another class reaching 12 first grants the 6-offset first bonus (:869, :874, :878)", () => {
	// a thief at 12 while the fighter's level-7 grant is recorded
	const thief = makePc();
	const svcT = fresh({ pc: thief, gameVar: 1 });
	handleSpecializationBonuses(svcT, thief, "THIEF", 11, 12);
	assert.equal(thief.getStat(IE.IE_DEX), 1);
	assert.deepEqual(svcT.globals, [["Specialist", "GLOBAL", 8]]);

	// a fighter at 12 while the thief's grant is recorded
	const fighter = makePc();
	const svcF = fresh({ pc: fighter, gameVar: 2 });
	handleSpecializationBonuses(svcF, fighter, "FIGHTER", 11, 12);
	assert.equal(fighter.getStat(IE.IE_STR), 1);
	assert.deepEqual(svcF.globals, [["Specialist", "GLOBAL", 7]]);

	// a mage at 12 while the thief's grant is recorded
	const mage = makePc();
	const svcM = fresh({ pc: mage, gameVar: 2 });
	handleSpecializationBonuses(svcM, mage, "MAGE", 11, 12);
	assert.equal(mage.getStat(IE.IE_INT), 1);
	assert.deepEqual(svcM.globals, [["Specialist", "GLOBAL", 9]]);
});

test("the page state round-trips and reset drops it", () => {
	fresh();
	setLevelUpState({
		savThrows: [9, 8, 7, 6, 5],
		hpGained: 4,
		weapProfType: 1,
		currWeapProf: 2,
		weapProfGained: 1,
		numOfPrimLevUp: 3,
		numOfSecoLevUp: 1,
	});
	const state = getLevelUpState();
	assert.deepEqual(state.savThrows, [9, 8, 7, 6, 5]);
	assert.equal(state.hpGained, 4);
	assert.equal(state.weapProfType, 1);
	assert.equal(state.numOfPrimLevUp, 3);
	assert.equal(state.numOfSecoLevUp, 1);
	resetRecordsWindow();
	const cleared = getLevelUpState();
	assert.deepEqual(cleared.savThrows, [0, 0, 0, 0, 0]);
	assert.equal(cleared.hpGained, 0);
	assert.equal(cleared.weapProfType, -1);
	assert.equal(cleared.skills, null);
	assert.equal(cleared.spells, null);
});
