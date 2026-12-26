// SPDX-License-Identifier: GPL-2.0-or-later
// r2043 — PST's level-up page (`GUIScripts/pst/GUIREC.py:890–1183`) and the two shared helpers it
// needs (`LUCommon.py:27–59` GetNextLevels, `:61–78` GetLevelDiff).
//
// The page is pure layout over state the helpers already decide, so the pins drive it with a stub
// GUIREC:4 and check what it puts on the controls, what it writes through the facade, and that
// every refusal path says why (rule 12). The table stand-ins are the ones r2042 built, widened to
// the 30 columns a real xplevel.2da has (the page counts levels until the table's end).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getLevelDiff, getNextLevels } from "../src/GUIScripts/LUCommon.js";
import {
	getAvatarHeader,
	getCharacterHeader,
	getLevelUpState,
	openLevelUpWindow,
	resetRecordsWindow,
} from "../src/GUIScripts/pst/GUIREC.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

function captureLogs(fn) {
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`), flush() {} };
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	toggleLogging(true);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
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
		queryFieldSigned(row, col) {
			const value = this.queryField(row, col);
			return value === null ? 0 : Number(value);
		},
		getRowCount: () => rows.length,
		getColumnCount: () => cols.length,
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

const LOWER_TLK = {
	9001: "fighter",
	9002: "mage",
	9003: "cleric",
	9004: "thief",
	9007: "fighter_mage",
};

const CLASS_ROWS = [
	["FIGHTER", { ID: 1, LOWER: 9001, CLASSID: 1, SAVE: "SAVEWAR", MULTI: "*" }],
	["MAGE", { ID: 2, LOWER: 9002, CLASSID: 2, SAVE: "SAVEWIZ", MULTI: "*" }],
	["CLERIC", { ID: 3, LOWER: 9003, CLASSID: 3, SAVE: "SAVEWAR", MULTI: "*" }],
	["THIEF", { ID: 4, LOWER: 9004, CLASSID: 4, SAVE: "SAVEROG", MULTI: "*" }],
	// PST's own multi-class rows: 7 is fighter/mage (MULTI 3), 8 is fighter/thief (MULTI 5)
	["FIGHTER_MAGE", { ID: 7, LOWER: 9007, CLASSID: 7, SAVE: "SAVEWAR", MULTI: 3 }],
];

const LEVEL_COLUMNS = Array.from({ length: 30 }, (_, i) => String(i + 1));

/** A 30-level XP row: column k holds the threshold of level k+1 (`xplevel.2da`'s shape). */
function xpRow(base) {
	const cells = { 1: 0 };
	for (let k = 2; k <= 30; k++) cells[k] = base * 2 ** (k - 2);
	return cells;
}

/** A 30-level save row, one point better every two levels from 14. */
function saveRow() {
	const cells = {};
	for (let k = 1; k <= 30; k++) cells[k] = Math.max(0, 14 - Math.floor((k - 1) / 2));
	return cells;
}

/** Every table CommonTables requires, plus the level-up page's own six. */
function tables({ flatGap = false } = {}) {
	const empty = () => makeTable(["A"], []);
	const nextLevel = makeTable(LEVEL_COLUMNS, [
		["FIGHTER", xpRow(2000)],
		["MAGE", xpRow(2500)],
		["THIEF", xpRow(1250)],
		["CLERIC", xpRow(1500)],
	]);
	const saves = (name) => makeTable(LEVEL_COLUMNS, [[name, saveRow()]]);
	return {
		// CommonTables' required set
		classes: makeTable(["ID", "LOWER", "CLASSID", "SAVE", "MULTI"], CLASS_ROWS),
		clastext: makeTable(["CLASSID", "LOWER"], CLASS_ROWS),
		clskills: makeTable(["FIGHTER"], [["OPEN_LOCKS", { FIGHTER: 1 }]]),
		racetext: empty(),
		racedata: empty(),
		xplevel: nextLevel,
		strmod: empty(),
		strmodex: empty(),
		spldisp: empty(),
		itemtype: empty(),
		ability: empty(),
		// the page's own
		nextlevel: nextLevel,
		weapprof: makeTable(
			["NAME_REF", "NAMELESS"],
			[
				["Bastard Sword", { NAME_REF: 30805, NAMELESS: 1 }],
				["Long Sword", { NAME_REF: 30806, NAMELESS: 0 }],
			],
		),
		hpclass: makeTable(
			["TABLE"],
			[
				["FIGHTER", { TABLE: "hp_fighter" }],
				["MAGE", { TABLE: "hp_mage" }],
			],
		),
		hp_fighter: makeTable(
			["SIDES", "ROLLS", "MODIFIER"],
			Array.from({ length: 20 }, (_, i) => [String(i + 1), { SIDES: 10, ROLLS: 1, MODIFIER: 0 }]),
		),
		hp_mage: makeTable(
			["SIDES", "ROLLS", "MODIFIER"],
			Array.from({ length: 20 }, (_, i) => [String(i + 1), { SIDES: 4, ROLLS: 1, MODIFIER: 0 }]),
		),
		HPCONBON: makeTable(["WARRIOR", "OTHER"], [["16", { WARRIOR: 2, OTHER: 1 }]]),
		THAC0: makeTable(LEVEL_COLUMNS, [
			["FIGHTER", Object.fromEntries(LEVEL_COLUMNS.map((k) => [k, Math.max(0, 21 - Number(k))]))],
			[
				"MAGE",
				Object.fromEntries(
					LEVEL_COLUMNS.map((k) => [k, Math.max(0, 21 - Math.floor(Number(k) / 2))]),
				),
			],
			[
				"THIEF",
				Object.fromEntries(
					LEVEL_COLUMNS.map((k) => [k, Math.max(0, 21 - Math.floor(Number(k) / 2))]),
				),
			],
		]),
		SAVEWAR: saves("SAVEWAR"),
		SAVEWIZ: saves("SAVEWIZ"),
		SAVEROG: saves("SAVEROG"),
		bios: makeTable(
			["BIO"],
			[
				["NALESS", { BIO: "<naless>" }],
				["NAMELESS", { BIO: "<nameless>" }],
				["DAKKON", { BIO: "<dakkon>" }],
			],
		),
		LVL21PLS: makeTable(
			["XPGAP"],
			[
				["FIGHTER", { XPGAP: flatGap ? 0 : 50000 }],
				["MAGE", { XPGAP: flatGap ? 0 : 75000 }],
				["THIEF", { XPGAP: flatGap ? 0 : 25000 }],
			],
		),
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
		getLongName: () => "Nameless",
	};
}

/** One control of the stub window: text, state and the click handler the page installs. */
function makeControl() {
	const control = {
		text: "",
		state: 0,
		handler: null,
		actions: [],
		setText(value) {
			control.text = String(value);
		},
		queryText: () => control.text,
		setAction(action, fn) {
			control.actions.push(action);
			if (action === ControlAction.Click) control.handler = fn;
		},
		makeDefault() {
			control.default = true;
		},
		setState(value) {
			control.state = value;
		},
		click() {
			return control.handler?.();
		},
	};
	return control;
}

function makeWindow() {
	const controls = new Map();
	const window = {
		controls,
		modals: [],
		closed: 0,
		getControl(id) {
			if (!controls.has(id)) controls.set(id, makeControl());
			return controls.get(id);
		},
		// LUSkillsSelection's PST branch creates its own text area (:84–97)
		addSubview() {},
		setEventProxy() {},
		setVisible() {},
		update() {},
		displayModal(shadow) {
			window.modals.push(shadow);
		},
		close() {
			window.closed++;
		},
	};
	return window;
}

function makeSvc({ pc = makePc(), window = makeWindow(), data = tables(), roll = 5 } = {}) {
	const lookup = (name) => data[String(name)] ?? data[String(name).toLowerCase()] ?? null;
	const svc = {
		gameType: "pst",
		pc,
		window,
		writes: [],
		vars: new Map(),
		rolled: [],
		loadWindow: (id, pack) => (id === 4 && pack === "GUIREC" ? window : null),
		loadTable: lookup,
		gameData: { loadTable: lookup },
		// PST's clastext LOWER cells are strrefs whose TLK text is the lowercase name (CHU-63).
		getString: (ref) => LOWER_TLK[ref] ?? `STR:${ref}`,
		// Control_SetText through the real binding: a number is a strref (CHU-52).
		Control_SetText: (ctrl, text) => PY_BINDINGS.Control_SetText(svc, ctrl, text),
		getFont: () => null,
		getBackgroundSprite: () => null,
		getVar: (name) => svc.vars.get(name) ?? null,
		setVar: (name, value) => svc.vars.set(name, value),
		setPlayerStat: (who, statID, value) => {
			svc.writes.push([statID, value]);
			who.values.set(statID, value);
		},
		getPlayerStat: (who, statID, base = 0) => (base ? who.getBase(statID) : who.getStat(statID)),
		GetPlayerStat: (who, statID, base = 0) => (base ? who.getBase(statID) : who.getStat(statID)),
		gameGetSelectedPCSingle: () => pc,
		hasResource: (name) => String(name).toLowerCase() === "clastext",
		roll: (rolls, sides, modifier) => {
			svc.rolled.push([rolls, sides, modifier]);
			return roll;
		},
	};
	return svc;
}

function fresh(opts = {}) {
	resetRecordsWindow();
	resetCommonTables();
	const svc = makeSvc(opts);
	loadCommonTables(svc);
	// The records window always ran first upstream (:896 — "since we get called from NewLife");
	// it is what fills avatar_header, the levels this page counts from.
	getCharacterHeader(svc, svc.pc);
	return svc;
}

test("GetNextLevels reads the XP table per class and GetLevelDiff subtracts the current levels (:27–78)", () => {
	const pc = makePc({ [IE.IE_XP]: 12000, [IE.IE_LEVEL]: 2 });
	const svc = fresh({ pc });
	assert.deepEqual(getNextLevels(pc, [1], svc), [4, 0, 0], "12000 xp buys a fighter level 4");
	assert.deepEqual(getLevelDiff(pc, [4, 0, 0], svc), [2, 0, 0], "two levels past the second");
});

test("GetNextLevels divides XP by the class count unless the actor is TNO (:32–57)", () => {
	const multi = makePc({ [IE.IE_XP]: 12000, [IE.IE_LEVEL]: 2, [IE.IE_LEVEL2]: 1 });
	const svc = fresh({ pc: multi });
	// 12000/2 = 6000 -> fighter 3, mage 3 (the MULTI bit is "*" here, so the class count comes
	// from the list the caller passes)
	assert.deepEqual(getNextLevels(multi, [1, 2], svc), [3, 3, 0]);
	const tno = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_XP]: 12000,
		[IE.IE_XP_MAGE]: 5000,
		[IE.IE_XP_THIEF]: 3000,
	});
	const tnoSvc = fresh({ pc: tno });
	// TNO keeps three separate pools (:52–54): fighter 4, mage 3, thief 3
	assert.deepEqual(getNextLevels(tno, [1, 2, 4], tnoSvc), [4, 3, 3]);
});

test("the page puts the avatar, its class and its AC on the window (:949–962)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_CLASS]: 2,
		[IE.IE_LEVEL2]: 2,
		[IE.IE_XP]: 5000,
		[IE.IE_XP_MAGE]: 5000,
		[IE.IE_ARMORCLASS]: 6,
	});
	const svc = fresh({ pc });
	openLevelUpWindow(svc);
	const w = svc.window;
	assert.equal(
		w.getControl(0x10000000).queryText(),
		"Nameless",
		"the long name, GetPlayerName(pc, 1)",
	);
	assert.equal(w.getControl(0x10000001).queryText(), "mage", "the clastext LOWER cell");
	assert.equal(w.getControl(0x10000023).queryText(), "6");
	assert.equal(
		w.getControl(0).queryText(),
		"STR:4192",
		"Accept is the window's zero control, labelled by strref (CHU-52)",
	);
	assert.deepEqual(w.modals, [ModalShadow.Gray]);
});

test("the five saving throws and both HP pools reach their labels (:1021–1126)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_CLASS]: 2,
		[IE.IE_LEVEL]: 1,
		[IE.IE_LEVEL3]: 1,
		[IE.IE_LEVEL2]: 2,
		[IE.IE_XP_MAGE]: 5000,
		[IE.IE_SAVEVSDEATH]: 13,
		[IE.IE_SAVEVSWANDS]: 13,
		[IE.IE_SAVEVSPOLY]: 13,
		[IE.IE_SAVEVSBREATH]: 13,
		[IE.IE_SAVEVSSPELL]: 13,
		[IE.IE_HITPOINTS]: 10,
		[IE.IE_MAXHITPOINTS]: 12,
	});
	const svc = fresh({ pc, roll: 3 });
	openLevelUpWindow(svc);
	const w = svc.window;
	// TNO takes the best save of SAVEWAR/SAVEWIZ/SAVEROG at the new mage level (3 -> column 3,
	// one point better every two levels: 13 -> 12 is not better, so level 4's 13 stays; the
	// helper only *improves* a save)
	assert.equal(w.getControl(0x10000019).queryText(), "13", "a save never gets worse");
	// one new mage level rolled a 3, both pools grow by it
	assert.equal(w.getControl(0x10000025).queryText(), "13");
	assert.equal(w.getControl(0x10000027).queryText(), "15");
	assert.deepEqual(svc.rolled, [[1, 4, 0]], "hp_mage's one d4 for the single new level");
});

test("the overview lists the HP, the CON bonus and the specialist lines (:1128–1177)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_CLASS]: 1,
		[IE.IE_LEVEL]: 6,
		[IE.IE_LEVEL2]: 1,
		[IE.IE_LEVEL3]: 1,
		[IE.IE_XP]: 64000, // fighter level 7
		[IE.IE_CON]: 16,
		[IE.IE_HITPOINTS]: 30,
		[IE.IE_MAXHITPOINTS]: 40,
		[IE.IE_TOHIT]: 12,
	});
	const svc = fresh({ pc, roll: 4 });
	openLevelUpWindow(svc);
	const text = svc.window.getControl(3).queryText();
	// one d10 roll of 4 and a +2 CON bonus (warrior column at CON 16)
	assert.ok(text.includes(`4 ${svc.getString(38713)}`), text);
	assert.ok(text.includes(`2 ${svc.getString(38727)}`), text);
	// THAC0 for a fighter at 7 is 14, better than the 12? no — 14 > 12, so it is not announced
	assert.equal(text.includes(svc.getString(38718)), false, "a worse THAC0 is not announced");
	assert.equal(new Map(svc.writes).has(IE.IE_TOHIT), false);
	// TNO's level-7 fighter specialisation: STR +1 and its floating message
	assert.ok(text.includes("STR:41274"), text);
	// GR-2: `GainedWeapProfs` compares the lowercased PrimClass with "FIGHTER", so a TNO never
	// gains proficiency points and the generic line never appears — mirrored on purpose.
	assert.equal(text.includes("STR:38715"), false, "GR-2: no proficiency line for TNO");
});

test("a better THAC0 is written on open and announced (:1015–1019)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_CLASS]: 1,
		[IE.IE_LEVEL]: 6,
		[IE.IE_LEVEL2]: 1,
		[IE.IE_LEVEL3]: 1,
		[IE.IE_XP]: 64000,
		[IE.IE_TOHIT]: 18, // worse than the table's 14 at level 7
	});
	const svc = fresh({ pc });
	openLevelUpWindow(svc);
	assert.equal(new Map(svc.writes).get(IE.IE_TOHIT), 14);
	assert.ok(svc.window.getControl(3).queryText().includes(svc.getString(38718)));
});

test("the multiclass arm halves each class's HP and reads both save tables (:1038–1097)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 1,
		[IE.IE_CLASS]: 7, // Fighter/Mage (Dak'kon)
		[IE.IE_LEVEL]: 3,
		[IE.IE_LEVEL2]: 2,
		[IE.IE_XP]: 16000,
		[IE.IE_HITPOINTS]: 20,
		[IE.IE_MAXHITPOINTS]: 24,
	});
	const svc = fresh({ pc, roll: 6 });
	openLevelUpWindow(svc);
	const state = getLevelUpState();
	assert.equal(state.numOfPrimLevUp, 1, "16000 xp, halved to 8000, is fighter 4");
	assert.equal(state.numOfSecoLevUp, 1, "and mage 3");
	// (6 for the fighter)/2 + (6 for the mage)/2 = 6
	assert.equal(svc.window.getControl(0x10000027).queryText(), String(24 + 6));
	assert.equal(new Set(svc.rolled.map(([, sides]) => sides)).size, 2, "one roll per class die");
});

test("the page refuses without a selected PC and without GUIREC:4 (:899–907)", () => {
	const svc = fresh();
	svc.gameGetSelectedPCSingle = () => null;
	const lines = captureLogs(() => openLevelUpWindow(svc));
	assert.ok(
		lines.some((line) => line.includes("no selected PC")),
		lines.join("\n"),
	);
	const noWindow = fresh();
	noWindow.loadWindow = () => null;
	const refused = captureLogs(() => openLevelUpWindow(noWindow));
	assert.ok(
		refused.some((line) => line.includes("GUIREC:4 is unavailable")),
		refused.join("\n"),
	);
});

test("a flat XP gap stops the level count and says why (rule 21)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_CLASS]: 2,
		[IE.IE_LEVEL2]: 20,
		[IE.IE_XP_MAGE]: 700_000_000,
	});
	const svc = fresh({ pc, data: tables({ flatGap: true }) });
	const lines = captureLogs(() => openLevelUpWindow(svc));
	assert.ok(
		lines.some((line) => line.includes("does not rise past level")),
		lines.join("\n"),
	);
	assert.equal(getLevelUpState().numOfPrimLevUp, 0, "it stopped instead of spinning");
});

test("Accept is wired to the accept press and the done gate follows the skill budget (:902–905, :992)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_CLASS]: 2,
		[IE.IE_LEVEL]: 1,
		[IE.IE_LEVEL2]: 2,
		[IE.IE_LEVEL3]: 1,
		[IE.IE_XP_MAGE]: 5000,
	});
	const svc = fresh({ pc });
	openLevelUpWindow(svc);
	const accept = svc.window.getControl(0);
	assert.equal(typeof accept.handler, "function");
	assert.equal(accept.default, true);
	// LUSkillsSelection resets the budget on setup (:66), so a fresh page has Done enabled
	assert.equal(svc.vars.get("SkillPointsLeft"), 0);
	assert.equal(accept.state, 0, "no unspent skill points, so Done is enabled");
	accept.click();
	assert.equal(svc.window.closed, 1, "Accept closes the page");
});

test("the page leaves the module's shared state for the accept press (:964–982)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2,
		[IE.IE_CLASS]: 2,
		[IE.IE_LEVEL]: 1,
		[IE.IE_LEVEL3]: 1,
		[IE.IE_LEVEL2]: 2,
		[IE.IE_XP]: 5000,
		[IE.IE_XP_MAGE]: 5000,
	});
	const svc = fresh({ pc });
	openLevelUpWindow(svc);
	const state = getLevelUpState();
	assert.deepEqual(state.level, [3, 3, 1], "fighter, mage and the thief pool");
	assert.deepEqual(state.levelDiff, [2, 1, 0], "Level - current, per level stat");
	assert.equal(state.numClasses, 3);
	// GetCharacterHeader stores the *lowercased* row name (:420–421) — the quirk GR-2 rests on
	assert.equal(getAvatarHeader().PrimClass, "mage");
});
