// SPDX-License-Identifier: GPL-2.0-or-later
// r1992 — iwd2/Feats.py: the feat window (GUICG:55 in chargen, GUIREC:56 on a level-up) and the seven
// custom requirement callbacks GemRB.CheckFeatCondition resolves by name.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { DiffMode } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import {
	backPress,
	Check_AllOfThreeGE,
	Check_AnyOfThree,
	Check_AnyOfThreeGE,
	Check_Cleave,
	Check_IsCaster,
	Check_MaximizedAttacks,
	getBaseValue,
	getFeatState,
	isFeatUsable,
	leftPress,
	multiLevelFeat,
	nextPress,
	openFeatsWindow,
	redrawFeats,
	resetFeatState,
	rightPress,
	scrollBarPress,
} from "../src/GUIScripts/iwd2/Feats.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { FEAT } from "../src/includes/ie_feats.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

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

const STR = { 36789: "Done", 15416: "Back", 36476: "Feats help" };
for (let i = 0; i < 8; i++) {
	STR[5000 + i] = `Feat${i}`; // the name column
	STR[6000 + i] = `Feat${i} description`; // the description column
}

/**
 * Five feats. `F0` is untaken and usable (STR 13), `F1` is untaken but needs STR 20, `F2` needs a
 * callback (`Check_AnyOfThree`, A_VALUE -1), `F3` is a two-level feat (MAX_LEVEL 2), `F4` is untaken
 * and unusable.
 */
function featBag({ rows = 5 } = {}) {
	const feats = {};
	const featreq = {};
	for (let i = 0; i < rows; i++) {
		// 0 = unused, 1 = name strref, 2 = description strref, 3 = class column (granted levels),
		// 4 = race column, 5 = the "C_FIGHTER" kit column
		feats[`F${i}`] = {
			0: 0,
			1: 5000 + i,
			2: 6000 + i,
			CLASS: i === 3 ? 1 : 0,
			FIGHTER: 0,
			RACE: 0,
		};
		featreq[`F${i}`] = {
			A_STAT: IE.IE_STR,
			A_VALUE: 13,
			B_STAT: 0,
			B_VALUE: 0,
			C_STAT: 0,
			C_VALUE: 0,
			D_STAT: 0,
			D_VALUE: 0,
			A_OP: 0,
			B_OP: 0,
			C_OP: 0,
			D_OP: 0,
			MAX_LEVEL: 1,
		};
	}
	featreq.F1.A_VALUE = 20;
	featreq.F2.A_STAT = "Check_AnyOfThree";
	featreq.F2.A_VALUE = -1;
	featreq.F2.B_STAT = 1; // MAXHITPOINTS
	featreq.F2.B_VALUE = 1;
	featreq.F3.MAX_LEVEL = 2;
	featreq.F4.A_VALUE = 99;
	return {
		feats: table(["0", "1", "2", "CLASS", "FIGHTER", "RACE"], feats),
		featreq: table(
			[
				"A_STAT",
				"A_VALUE",
				"B_STAT",
				"B_VALUE",
				"C_STAT",
				"C_VALUE",
				"D_STAT",
				"D_VALUE",
				"A_OP",
				"B_OP",
				"C_OP",
				"D_OP",
				"MAX_LEVEL",
			],
			featreq,
		),
		// featlvl["5"] = 3 and featclas[4][0] = 1 → a level-up at 5 has four points (:273–274)
		featlvl: table(["FEATS"], {
			1: { FEATS: 3 },
			2: { FEATS: 1 },
			3: { FEATS: 1 },
			4: { FEATS: 1 },
			5: { FEATS: 3 },
			6: { FEATS: 1 },
		}),
		featclas: table(["0", "1"], {
			L1: { 0: 1, 1: 0 },
			L2: { 0: 1, 1: 0 },
			L3: { 0: 1, 1: 0 },
			L4: { 0: 1, 1: 0 },
			L5: { 0: 1, 1: 0 },
			L6: { 0: 1, 1: 0 },
		}),
	};
}

function installTables() {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => {
			if (name === "classes") {
				// `CLASS` is the base-class index a kit points at; the base rows carry 0, which makes
				// `ClassColumn - 1` negative and takes upstream's "already a base class" branch (:239)
				return table(["CLASS", "CLASSID", "TOHIT"], {
					FIGHTER: { CLASS: 0, CLASSID: 4, TOHIT: "BAATMK" },
					MONK: { CLASS: 0, CLASSID: 8, TOHIT: "BAATMKU" },
					CLERIC: { CLASS: 0, CLASSID: 2, TOHIT: "BAATMK" },
					KIT_FIGHTER: { CLASS: 2, CLASSID: 40, TOHIT: "BAATMK" },
				});
			}
			if (name === "clskills") {
				// iwd2/Spells.py reads MAGESPELL/CLERICSPELL/SPLTYPE/BOOKTYPE off this row; a
				// fighter has no spellbook at all, which is the "*" upstream checks for.
				const noBook = { MAGESPELL: "*", CLERICSPELL: "*", SPLTYPE: 0, BOOKTYPE: 0 };
				return table(["HATERACE", "MAGESPELL", "CLERICSPELL", "SPLTYPE", "BOOKTYPE"], {
					FIGHTER: { HATERACE: "*", ...noBook },
					MONK: { HATERACE: "*", ...noBook },
					CLERIC: { HATERACE: "*", ...noBook },
					KIT_FIGHTER: { HATERACE: "*", ...noBook },
				});
			}
			if (name === "racetext") {
				// feats.2da's race column IS SKILL_COLUMN (skills.2da's is one past it)
				return table(["ID", "SKILL_COLUMN", "FEATBONUS"], {
					HUMAN: { ID: 5, SKILL_COLUMN: 5, FEATBONUS: 2 },
				});
			}
			return table(["X"], { ROW: { X: 0 } });
		},
	});
	return getCommonTables();
}

function control(id) {
	return {
		id,
		text: undefined,
		color: undefined,
		state: undefined,
		varAssoc: null,
		picture: null,
		flags: [],
		actions: new Map(),
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setActionInterval(ms) {
			this.interval = ms;
		},
		setFlags(flags, op) {
			this.flags.push([flags, op]);
		},
		setPicture(sprite) {
			this.picture = sprite;
		},
		makeDefault() {},
		makeEscape() {},
		removed: false,
		removeFromSuperview() {
			this.removed = true;
		},
		clearScriptingRefs() {},
	};
}

function win() {
	const controls = new Map();
	return {
		controls,
		getControl: (id) => {
			if (!controls.has(id)) controls.set(id, control(id));
			return controls.get(id);
		},
		closed: 0,
		proxy: null,
		focusCount: 0,
		close() {
			this.closed++;
		},
		setEventProxy(proxy) {
			this.proxy = proxy;
		},
		focus() {
			this.focusCount++;
		},
	};
}

/** A facade with the dictionary, the window packs, the feat tables and the actor. */
function fakeSvc({ windows = {}, vars = {}, base = {}, tables = featBag() } = {}) {
	const varMap = new Map(Object.entries(vars));
	const writes = [];
	const tokens = new Map();
	const feats = [];
	const innates = [];
	const checks = [];
	let checkAnswer = 1;
	const actor = {
		Tag: "PC",
		getStat: (stat) => base[stat] ?? 0,
		getBase: (stat) => base[stat] ?? 0,
		// `setupHP`/`setCreatureStat` write the base value through the actor itself
		// FinishLevelUp's stat plumbing (iwd2/GUIREC.py:1430+) recomputes the derived stats
		createDerivedStats: () => {},
		setBase: (stat, value) => {
			base[stat] = value;
		},
		setStat: (stat, value) => {
			base[stat] = value;
		},
	};
	const svc = {
		actor,
		writes,
		tokens,
		feats,
		innates,
		checks,
		varMap,
		scripts: [],
		modal: null,
		tables,
		gameData: {
			// iwd2/Spells.py hands over to Spellbook/IDLUCommon, which load their MXSPLxxx tables
			// through the 2DA loader; a class with no spellbook never gets that far, but the port
			// still asks, so the stub answers like any other missing table.
			loadTable: (name) => tables?.[name] ?? table(["X"], { ROW: { X: 0 } }),
			getAnySprite: (resref, cycle, frame) => ({
				resref,
				cycle,
				frame,
				copy() {
					return this;
				},
				getPalette: () => null,
			}),
		},
		game: { findPC: (id) => (id === 1 ? actor : null) },
		setCheckAnswer: (value) => {
			checkAnswer = value;
		},
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		SetToken: (name, value) => tokens.set(name, value),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (base[stat] ?? 0)),
		getPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (base[stat] ?? 0)),
		SetPlayerStat: (who, stat, value, pcf = 1) => writes.push([stat, value, pcf]),
		HasFeat: (_who, feat) => base[`feat${feat}`] ?? 0,
		// the spellbook seams iwd2/Spells.py's hand-off walks into
		GetMemorizableSpellsCount: () => 0,
		SetMemorizableSpellsCount: () => {},
		MemorizeSpell: () => {},
		SetFeat: (who, feat, value) => feats.push([feat, value]),
		CheckFeatCondition: (
			pc,
			aStat,
			aValue,
			bStat,
			bValue,
			cStat,
			cValue,
			dStat,
			dValue,
			aOp,
			bOp,
			cOp,
			dOp,
		) => {
			checks.push([
				pc,
				aStat,
				aValue,
				bStat,
				bValue,
				cStat,
				cValue,
				dStat,
				dValue,
				aOp,
				bOp,
				cOp,
				dOp,
			]);
			// the callback path is the engine's (Check_<name>); this stub answers with the flag
			if (typeof aStat === "string") return checkAnswer;
			// GUIScript.cpp:10255–10277 — (a|b) & (c|d), each pair optional, and a 0 operator is
			// "not given" (the C++ truthy test), so LESS_OR_EQUALS can never be selected here
			const mode = (op) => op || DiffMode.GREATER_OR_EQUALS;
			const pass = (stat, value, op) => {
				const have = base[stat] ?? 0;
				switch (mode(op)) {
					case DiffMode.LESS_OR_EQUALS:
						return have <= value;
					case DiffMode.LESS_THAN:
						return have < value;
					case DiffMode.GREATER_THAN:
						return have > value;
					case DiffMode.EQUALS:
						return have === value;
					case DiffMode.NOT_EQUALS:
						return have !== value;
					default:
						return have >= value;
				}
			};
			let ret = true;
			if (aStat || aValue) ret = pass(aStat, aValue, aOp);
			if (bStat || bValue) ret = ret || pass(bStat, bValue, bOp);
			if (!ret) return 0;
			if (cStat || cValue) ret = pass(cStat, cValue, cOp);
			if (dStat || dValue) ret = ret || pass(dStat, dValue, dOp);
			return ret ? 1 : 0;
		},
		GameGetSelectedPCSingle: () => actor,
		LoadWindow: (id, pack) => windows[`${pack}:${id}`] ?? null,
		LoadTable: (name) => svc.tables[name] ?? null,
		SetNextScript: (name) => svc.scripts.push(name),
		Control_SetText: (ctrl, text) => {
			if (!ctrl) return;
			ctrl.text = typeof text === "number" ? (STR[text] ?? `str${text}`) : String(text ?? "");
		},
		Control_SetColor: (ctrl, color) => {
			if (ctrl) ctrl.color = color;
		},
		Control_SetAction: (ctrl, fn, type = ControlAction.Click) => ctrl?.setAction(type, fn),
		Control_SetVarAssoc: (ctrl, name, value, min, max) => {
			if (ctrl) ctrl.varAssoc = [name, value, min, max];
		},
		Button_SetState: (ctrl, state) => {
			if (ctrl) ctrl.state = state;
		},
		View_SetFlags: (ctrl, flags, op) => ctrl?.setFlags(flags, op),
		Window_ShowModal: (_win, shadow) => {
			svc.modal = shadow;
		},
	};
	return svc;
}

/** A level-up: class row 0 (FIGHTER), one level gained, class level sum 4 → Level 5. */
function levelUpSvc(over = {}) {
	const { base: overBase, ...rest } = over;
	const window = win();
	const svc = fakeSvc({
		windows: { "GUIREC:56": window },
		vars: { LUClass: 0, LUKit: 0, LevelDiff: 1 },
		...rest,
		base: { [IE.IE_CLASSLEVELSUM]: 4, [IE.IE_RACE]: 5, [IE.IE_STR]: 14, ...overBase },
	});
	svc.window = window;
	return svc;
}

/** Chargen: slot 1, class row 0 (Class 1 → index 0), level 1. */
function chargenSvc(over = {}) {
	const { base: overBase, ...rest } = over;
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:55": window },
		vars: { Slot: 1, Class: 1, Race: 5 },
		...rest,
		base: { [IE.IE_RACE]: 5, [IE.IE_STR]: 14, ...overBase },
	});
	svc.window = window;
	return svc;
}

/* ------------------------------------------------------------ featreq laws */

test("Feats.py:30–32 — MultiLevelFeat is the featreq MAX_LEVEL", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc();
	openFeatsWindow(svc, 0);
	assert.equal(multiLevelFeat("F0"), 1);
	assert.equal(multiLevelFeat("F3"), 2);
});

test("Feats.py:34–76 — IsFeatUsable passes the four pairs and the operators to the engine", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc();
	openFeatsWindow(svc, 0);
	svc.setCheckAnswer(1);
	svc.checks.length = 0; // the open's redraw already asked for every row
	isFeatUsable(svc, "F0");

	const [call] = svc.checks;
	// pc, a_stat, a_value, b_stat, b_value, c_stat, c_value, d_stat, d_value, a_op..d_op (:76)
	assert.equal(call[0], svc.actor, "the level-up path passes the actor");
	assert.equal(call[1], IE.IE_STR);
	assert.equal(call[2], 13);
	assert.deepEqual(call.slice(3), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("Feats.py:38–43 — a negative A_VALUE makes A_STAT the callback's name", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc();
	openFeatsWindow(svc, 0);
	svc.checks.length = 0;
	isFeatUsable(svc, "F2");
	const [call] = svc.checks;
	assert.equal(call[1], "Check_AnyOfThree", "read as text (GTV_STR)");
	assert.equal(call[2], -1);
	assert.equal(call[3], IE.IE_MAXHITPOINTS);
	assert.equal(call[4], 1);
});

test("Feats.py:63–75 — a level-up feigns the level it grants on the class stat", () => {
	installTables();
	resetFeatState();
	// LEVELS[0] is the fighter's class-level stat; the row needs level 5 and the actor is at 4
	const svc = levelUpSvc({ vars: { LUClass: 0, LUKit: 0, LevelDiff: 2 } });
	svc.tables.featreq = table(
		[
			"A_STAT",
			"A_VALUE",
			"B_STAT",
			"B_VALUE",
			"C_STAT",
			"C_VALUE",
			"D_STAT",
			"D_VALUE",
			"A_OP",
			"B_OP",
			"C_OP",
			"D_OP",
			"MAX_LEVEL",
		],
		{
			F0: {
				A_STAT: LEVELS[0],
				A_VALUE: 5,
				B_STAT: 0,
				B_VALUE: 0,
				C_STAT: 0,
				C_VALUE: 0,
				D_STAT: 0,
				D_VALUE: 0,
				MAX_LEVEL: 1,
			},
		},
	);
	openFeatsWindow(svc, 0);
	isFeatUsable(svc, "F0");
	assert.equal(svc.checks.at(-1)[1], LEVELS[0]);
	assert.equal(svc.checks.at(-1)[2], 3, "5 − LevelDiff 2");
});

test("the feats of casters ask for what their texts say, not for what featreq.2da says (FEATREQ-1)", () => {
	const usable = (feat, base) => {
		resetFeatState();
		const svc = fakeSvc({ base: { [IE.IE_SPELLCRAFT]: 10, [IE.IE_TOHIT]: 4, ...base } });
		const answer = isFeatUsable(svc, feat);
		assert.equal(svc.checks.length, 0, "the table is not asked");
		return answer;
	};
	// "You must be able to cast 4th level spells and have a Spellcraft of 10 or higher."
	for (const feat of ["AEGIS_OF_RIME", "AQUA_MORTIS", "SCION_OF_STORMS", "SPIRIT_OF_FLAME"]) {
		assert.equal(usable(feat, { [IE.IE_LEVELCLERIC]: 7 }), true, feat);
		assert.equal(usable(feat, { [IE.IE_LEVELCLERIC]: 6 }), false, feat);
		assert.equal(usable(feat, { [IE.IE_LEVELSORCERER]: 7 }), false, "sorcerers a level later");
		assert.equal(usable(feat, { [IE.IE_LEVELBARD]: 11 }), true, feat);
		assert.equal(usable(feat, { [IE.IE_LEVEL2]: 7, [IE.IE_SPELLCRAFT]: 9 }), false, feat);
	}
	assert.equal(usable("ARMORED_ARCANA", { [IE.IE_LEVELBARD]: 1 }), true);
	assert.equal(usable("ARMORED_ARCANA", { [IE.IE_LEVELCLERIC]: 9 }), false);
	assert.equal(usable("COMBAT_CASTING", { [IE.IE_LEVEL]: 9 }), false, "not for a fighter");
	assert.equal(usable("COMBAT_CASTING", { [IE.IE_LEVELRANGER]: 1 }), true);
	assert.equal(usable("HERETICS_BANE", { [IE.IE_LEVELDRUID]: 5 }), true);
	assert.equal(usable("HERETICS_BANE", { [IE.IE_LEVELDRUID]: 5, [IE.IE_TOHIT]: 3 }), false);
});

test("Feats.py:68–69 — the feigned requirement never goes below zero", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({ vars: { LUClass: 0, LUKit: 0, LevelDiff: 9 } });
	svc.tables.featreq = table(
		[
			"A_STAT",
			"A_VALUE",
			"B_STAT",
			"B_VALUE",
			"C_STAT",
			"C_VALUE",
			"D_STAT",
			"D_VALUE",
			"A_OP",
			"B_OP",
			"C_OP",
			"D_OP",
			"MAX_LEVEL",
		],
		{
			F0: {
				A_STAT: LEVELS[0],
				A_VALUE: 5,
				B_STAT: 0,
				B_VALUE: 0,
				C_STAT: 0,
				C_VALUE: 0,
				D_STAT: 0,
				D_VALUE: 0,
				MAX_LEVEL: 1,
			},
		},
	);
	openFeatsWindow(svc, 0);
	isFeatUsable(svc, "F0");
	assert.equal(svc.checks.at(-1)[2], 0, "max(0, 5 − 9)");
});

test("Feats.py:79–101 — GetBaseValue takes the better of class, race and kit in chargen", () => {
	installTables();
	// class column 3 grants one level of F3 and the race column (SKILL_COLUMN = 5) grants none
	resetFeatState();
	const base = chargenSvc();
	openFeatsWindow(base, 1);
	assert.equal(getBaseValue(base, "F3"), 1);

	// the race column wins when it is higher
	resetFeatState();
	const raced = chargenSvc({
		tables: {
			...featBag(),
			feats: table(["0", "1", "2", "CLASS", "FIGHTER", "RACE"], {
				F0: { 0: 0, 1: 5000, 2: 6000, CLASS: 0, FIGHTER: 0, RACE: 0 },
				F1: { 0: 0, 1: 5001, 2: 6001, CLASS: 0, FIGHTER: 0, RACE: 0 },
				F2: { 0: 0, 1: 5002, 2: 6002, CLASS: 0, FIGHTER: 0, RACE: 0 },
				F3: { 0: 0, 1: 5003, 2: 6003, CLASS: 0, FIGHTER: 0, RACE: 2 },
				F4: { 0: 0, 1: 5004, 2: 6004, CLASS: 0, FIGHTER: 0, RACE: 0 },
			}),
		},
	});
	openFeatsWindow(raced, 1);
	assert.equal(getBaseValue(raced, "F3"), 2);

	// and the class/kit column (FIGHTER = 4) beats both
	resetFeatState();
	const kitted = chargenSvc({
		tables: {
			...featBag(),
			feats: table(["0", "1", "2", "CLASS", "FIGHTER", "RACE"], {
				F0: { 0: 0, 1: 5000, 2: 6000, CLASS: 0, FIGHTER: 0, RACE: 0 },
				F1: { 0: 0, 1: 5001, 2: 6001, CLASS: 0, FIGHTER: 0, RACE: 0 },
				F2: { 0: 0, 1: 5002, 2: 6002, CLASS: 0, FIGHTER: 0, RACE: 0 },
				F3: { 0: 0, 1: 5003, 2: 6003, CLASS: 1, FIGHTER: 3, RACE: 2 },
				F4: { 0: 0, 1: 5004, 2: 6004, CLASS: 0, FIGHTER: 0, RACE: 0 },
			}),
		},
	});
	openFeatsWindow(kitted, 1);
	assert.equal(getBaseValue(kitted, "F3"), 3);
});

test("Feats.py:91–93 — in a level-up GetBaseValue is HasFeat's count", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({ base: { feat3: 2 } });
	openFeatsWindow(svc, 0);
	assert.equal(getBaseValue(svc, 3), 2);
});

test("Feats.py:95–99 — the kit column is looked up with CLERIC_ shortened to C_", () => {
	installTables();
	resetFeatState();
	const svc = chargenSvc({ vars: { Slot: 1, Class: 1, Race: 5, "Class Kit": 0 } });
	openFeatsWindow(svc, 1);
	// kitName is the class row (FIGHTER) → "C_FIGHTER" is absent, so the kit adds nothing
	assert.equal(getFeatState().kitName, "FIGHTER");
	assert.equal(getBaseValue(svc, "F0"), 0);
});

/* -------------------------------------------------------------- the window */

test("Feats.py:192–338 — the level-up window builds on GUIREC:56 with nine rows", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({ base: { feat3: 1 } });
	const window = openFeatsWindow(svc, 0);

	assert.equal(window, svc.window);
	const state = getFeatState();
	assert.equal(state.buttonCount, 9, ":221");
	assert.equal(state.charGen, 0);
	assert.equal(state.luStat, LEVELS[0], ":215 — the class-advancement stat");
	assert.equal(window.getControl(105).removed, true, ":316 — no Back in a level-up");
	assert.equal(window.getControl(0).text, "Done");
	assert.equal(window.getControl(92).text, "Feats help", ":322–323");
	assert.equal(window.proxy, window.getControl(104), ":332");
	assert.deepEqual(window.getControl(104).varAssoc, ["TopIndex", 0, 0, 0], ":331, LASTROW-1");
	assert.equal(svc.modal, 1, ":337");
	assert.equal(svc.tokens.get("number"), "4", ":281 — (3 + 1)");
	// :253–254 — every row's value and base start at the granted count
	assert.equal(svc.varMap.get("Feat 3"), 1);
	assert.equal(svc.varMap.get("BaseFeatValue 3"), 1);
	assert.equal(svc.varMap.get("Feat 0"), 0);
});

test("Feats.py:201–211 — chargen builds on GUICG:55 with ten rows and a Back button", () => {
	installTables();
	resetFeatState();
	const svc = chargenSvc();
	const window = openFeatsWindow(svc, 1);
	const lines = captureLogs(() => {});

	assert.equal(getFeatState().buttonCount, 10, ":205");
	assert.equal(getFeatState().luStat, 0, ":206");
	assert.equal(window.getControl(105).text, "Back");
	assert.equal(typeof window.getControl(105).actions.get(ControlAction.Click), "function");
	assert.equal(window.focusCount, 1, ":338");
	assert.equal(svc.modal, null);
	// :256–257 — chargen nullifies every feat before handing out the picks
	assert.deepEqual(
		svc.feats.map(([feat]) => feat),
		[0, 1, 2, 3, 4],
	);
	assert.ok(lines.length === 0);
});

test("Feats.py:272–275 — the pool is featlvl + featclas per level, plus the race bonus in chargen", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({
		vars: { LUClass: 0, LUKit: 0, LevelDiff: 2 },
		tables: { ...featBag(), featlvl: table(["FEATS"], { 5: { FEATS: 0 } }), featclas: null },
	});
	openFeatsWindow(svc, 0);
	// featlvl["5"] is 0 and featclas is gone, so the pool is empty and the window is skipped
	assert.equal(getFeatState().pointsLeft, 0, ":277–280");

	resetFeatState();
	const svc2 = chargenSvc();
	openFeatsWindow(svc2, 1);
	// featlvl["1"] = 3, featclas[0][0] = 1, race FEATBONUS 2
	assert.equal(getFeatState().pointsLeft, 6);
});

test("Feats.py:224–229 — a monk crossing level 9 gets improved evasion for free", () => {
	installTables();
	resetFeatState();
	// class row 1 is MONK (TOHIT BAATMKU); class level sum 8 + 1 = 9 crosses 9
	const svc = levelUpSvc({
		vars: { LUClass: 1, LUKit: 0, LevelDiff: 1 },
		base: { [IE.IE_CLASSLEVELSUM]: 8, [IE.IE_RACE]: 5, [IE.IE_STR]: 14 },
	});
	openFeatsWindow(svc, 0);
	assert.deepEqual(
		svc.feats.filter(([feat]) => feat === FEAT.FEAT_IMPROVED_EVASION),
		[[FEAT.FEAT_IMPROVED_EVASION, 1]],
	);
});

test("Feats.py:224–229 — a monk that is already past 9 gets nothing", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({
		vars: { LUClass: 1, LUKit: 0, LevelDiff: 1 },
		base: { [IE.IE_CLASSLEVELSUM]: 10, [IE.IE_RACE]: 5, [IE.IE_STR]: 14 },
	});
	openFeatsWindow(svc, 0);
	assert.equal(svc.feats.length, 0);
});

test("Feats.py:277–281 — an empty pool skips the window without saving", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({
		tables: {
			...featBag(),
			featlvl: table(["FEATS"], { 5: { FEATS: 0 } }),
			featclas: table(["0"], { L5: { 0: 0 } }),
		},
	});
	const lines = captureLogs(() => openFeatsWindow(svc, 0));
	assert.equal(getFeatState().window, null, "no window");
	// :277–280 → NextPress(0) → iwd2/Spells.py:19–61. A fighter has no spellbook, so the spell
	// step takes the "nothing to pick" branch (Spells.py:53–57) and completes the level-up
	// itself: FinishLevelUp is the observable end of the hand-off.
	assert.ok(
		lines.some((l) => l.message.includes("FinishLevelUp")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

/* ---------------------------------------------------------------- the rows */

test("Feats.py:105–180 — RedrawFeats gates Done on the pool and paints the three row states", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({ base: { feat3: 1 } });
	const window = openFeatsWindow(svc, 0);

	// :107–114 — a non-empty pool: Done shut, the sum label yellow
	assert.equal(window.getControl(0).state, ButtonState.DISABLED);
	assert.equal(window.getControl(0x1000000c).text, "4");
	assert.deepEqual(window.getControl(0x1000000c).color, { r: 255, g: 255, b: 0 });

	// :118–120 — the row label is the name strref
	assert.equal(window.getControl(0x10000001).text, "Feat0");
	// :127–130 — untaken and usable: the minus is dead, the plus open
	assert.equal(window.getControl(15).state, ButtonState.DISABLED, "row 0's minus");
	assert.equal(window.getControl(14).state, ButtonState.ENABLED, "row 0's plus");
	assert.equal(window.getControl(0x10000001).color.r, 255);
	// :127–133 — untaken but unusable (needs STR 99): both shut, the label grey
	assert.equal(window.getControl(4 * 2 + 14).state, ButtonState.DISABLED, "row 4's plus");
	assert.equal(window.getControl(0x10000005).color.r, 150);
	// :134–149 — taken: the plus reopens only while MAX_LEVEL allows (F3) and the minus only above
	// the granted base
	assert.equal(window.getControl(3 * 2 + 14).state, ButtonState.ENABLED, "row 3 can reach 2");
	assert.equal(window.getControl(3 * 2 + 15).state, ButtonState.DISABLED, "but not below its base");
});

test("Feats.py:155–179 — each row paints five stars: full, empty, or none", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({ base: { feat3: 1 } });
	const window = openFeatsWindow(svc, 0);

	// row 3 has one level of a two-level feat: reading the controls back-to-front, the first star
	// (j = 4) is inside `5 - j - 1 < levels`, so it is the one that shows the taken level
	const control = (row, j) => window.getControl(row * 5 + j + 36);
	const star4 = control(3, 4);
	assert.equal(star4.state, ButtonState.LOCKED);
	assert.deepEqual([star4.picture.cycle, star4.picture.frame], [0, 0], "GUIPFC full star");
	// the open blanked every star with NO_IMAGE (:307) and the redraw only ever adds PICTURE —
	// upstream never clears the blank flag in script
	assert.deepEqual(star4.flags, [
		[ButtonFlags.NO_IMAGE, BitOp.OR],
		[ButtonFlags.PICTURE, BitOp.OR],
	]);

	const star3 = control(3, 3);
	assert.deepEqual([star3.picture.cycle, star3.picture.frame], [0, 1], "the empty star");
	assert.deepEqual(star3.flags.at(-1), [ButtonFlags.PICTURE, BitOp.OR]);

	// a one-level feat: the other four stars have no image at all
	const other = control(3, 2);
	assert.equal(other.state, ButtonState.DISABLED);
	// the open's blank, the redraw's blank again, and the PICTURE flag taken back off
	assert.deepEqual(other.flags.slice(-2), [
		[ButtonFlags.NO_IMAGE, BitOp.OR],
		[ButtonFlags.PICTURE, BitOp.NAND],
	]);
});

test("Feats.py:151–153 — an empty pool shuts every plus and opens Done", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc();
	const window = openFeatsWindow(svc, 0);

	svc.SetVar("Feat", 0);
	leftPress(svc); // spend one of the four
	assert.equal(svc.varMap.get("Feat 0"), 1);
	assert.equal(getFeatState().pointsLeft, 3);
	// a taken feat with MAX_LEVEL 1 cannot go higher
	assert.equal(window.getControl(14).state, ButtonState.DISABLED, "the plus is shut again");

	// drain the pool through row 3, which has two levels available
	svc.SetVar("Feat", 3);
	leftPress(svc);
	leftPress(svc);
	leftPress(svc);
	assert.equal(getFeatState().pointsLeft, 0);
	assert.equal(window.getControl(0).state, ButtonState.ENABLED, ":109");
	assert.equal(window.getControl(0x1000000c).color.r, 255, ":110 — white again");
	assert.equal(window.getControl(14).state, ButtonState.DISABLED, ":151–153 — no plus at all");
});

test("Feats.py:182–187 — the scrollbar adopts the dictionary's top index", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({ tables: { ...featBag({ rows: 14 }) } });
	openFeatsWindow(svc, 0);
	svc.SetVar("TopIndex", 4);
	scrollBarPress(svc);
	assert.equal(getFeatState().topIndex, 4);
	// the first visible row is now feat 4, so its label follows
	assert.equal(getFeatState().window.getControl(0x10000001).text, "Feat4");
});

/* -------------------------------------------------------------- the presses */

test("Feats.py:340–372 — a row shows its description; the pair spends and refunds", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({ base: { feat3: 1 } });
	const window = openFeatsWindow(svc, 0);

	svc.SetVar("Feat", 3);
	leftPress(svc);
	assert.equal(svc.varMap.get("Feat 3"), 2, ":369");
	assert.equal(getFeatState().pointsLeft, 3);
	assert.equal(window.getControl(92).text, "Feat3 description", ":365");

	rightPress(svc);
	assert.equal(svc.varMap.get("Feat 3"), 1, ":355");
	assert.equal(getFeatState().pointsLeft, 4);
});

test("Feats.py:353–354 — RightPress will not drop below the granted base", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc();
	openFeatsWindow(svc, 0);

	svc.SetVar("Feat", 0);
	rightPress(svc);
	assert.equal(svc.varMap.get("Feat 0"), 0, "nothing taken, nothing to give back");
	assert.equal(getFeatState().pointsLeft, 4);
});

test("Feats.py:366–367 — LeftPress stops on an empty pool", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({
		tables: {
			...featBag(),
			featlvl: table(["FEATS"], { 5: { FEATS: 1 } }),
			featclas: table(["0"], { L5: { 0: 0 } }),
		},
	});
	openFeatsWindow(svc, 0);
	svc.SetVar("Feat", 0);
	leftPress(svc); // the only point
	assert.equal(getFeatState().pointsLeft, 0);
	svc.SetVar("Feat 3", 1);
	svc.SetVar("Feat", 3);
	leftPress(svc); // no pool left
	assert.equal(svc.varMap.get("Feat 3"), 1, "unchanged");
});

test("Feats.py:374–381 — BackPress closes, zeroes the picks and returns to Skills", () => {
	installTables();
	resetFeatState();
	const svc = chargenSvc();
	const window = openFeatsWindow(svc, 1);
	svc.SetVar("Feat 0", 2);
	backPress(svc);
	assert.equal(window.closed, 1);
	assert.equal(svc.varMap.get("Feat 0"), 0);
	assert.deepEqual(svc.scripts, ["Skills"]);
});

test("Feats.py:383–399 — NextPress in chargen saves every feat and goes to Spells", () => {
	installTables();
	resetFeatState();
	const svc = chargenSvc();
	const window = openFeatsWindow(svc, 1);
	svc.SetVar("Feat 2", 1);

	const saved = svc.feats.length; // the chargen zeroing from the open
	nextPress(svc);
	assert.equal(window.closed, 1);
	assert.deepEqual(svc.scripts, ["Spells"]);
	const writes = svc.feats.slice(saved);
	assert.equal(writes.length, 5, "every featreq row is written back");
	assert.deepEqual(writes[2], [2, 1]);
});

test("Feats.py:401–413 — NextPress pays Toughness out before handing over to Spells", () => {
	installTables();
	resetFeatState();
	const svc = levelUpSvc({
		base: {
			[IE.IE_CLASSLEVELSUM]: 4,
			[IE.IE_RACE]: 5,
			[IE.IE_STR]: 14,
			[IE.IE_HITPOINTS]: 10,
			[IE.IE_MAXHITPOINTS]: 12,
		},
	});
	const window = openFeatsWindow(svc, 0);
	svc.SetVar("Feat 69", 2); // Toughness, twice
	svc.SetVar("BaseFeatValue 69", 1);

	const lines = captureLogs(() => nextPress(svc));
	assert.equal(window.closed, 1);
	// :405–406 — three hit points per extra level, written onto the base
	// The subject here is the ordering: Toughness pays out first (:401–406). The chain then
	// finishes the level-up through Spells.py's no-spellbook arm, and GUIREC.FinishLevelUp
	// writes the class level (:1483–1484, hoisted out of the BAB arm by W18-S6-09) — that
	// write's stat is `LEVELS[lucls-1]`, which this fake leaves at 0, so its value is
	// pinned where the fixture has a real class (`r1988-iwd2-finish-levelup.test.js`).
	assert.deepEqual(svc.writes.slice(0, 2), [
		[IE.IE_MAXHITPOINTS, 15, 0],
		[IE.IE_HITPOINTS, 13, 0],
	]);
	assert.ok(
		svc.writes.length >= 3,
		`the chain finished the level-up after the Toughness payout (got ${JSON.stringify(svc.writes)})`,
	);
	// :412–413 — the page hands over to iwd2/Spells.py, whose "no spellbook" branch finishes the
	// level-up. (The feats page itself is why the Toughness points were paid first.)
	assert.ok(
		lines.some((l) => l.message.includes("FinishLevelUp")),
		`got ${JSON.stringify(lines)}`,
	);
});

/* -------------------------------------------------------------- the tables */

test("Feats.py:246–260 — the missing tables are reported, not thrown", () => {
	installTables();
	for (const [missing, name] of [
		["feats", "feats"],
		["featreq", "featreq"],
		["featlvl", "featlvl"],
		["featclas", "featclas"],
	]) {
		resetFeatState();
		const svc = levelUpSvc({ tables: { ...featBag(), [missing]: null } });
		const lines = captureLogs(() => openFeatsWindow(svc, 0));
		assert.ok(
			lines.some((l) => l.level === LogLevel.ERROR && l.message.includes(`${name} is missing`)),
			`${missing}: got ${JSON.stringify(lines.map((l) => l.message))}`,
		);
	}
});

/* ------------------------------------------------------------ the callbacks */

test("Feats.py:417–437 — the three stat-triple callbacks", () => {
	const svc = fakeSvc({ base: { 10: 5, 11: 6, 12: 7 } });
	assert.equal(Check_AnyOfThree(svc, 7, 10, 5, 11, 6, 12, 9), true, "the first pair matches");
	assert.equal(Check_AnyOfThree(svc, 7, 10, 4, 11, 6, 12, 9), true, "the second pair matches");
	assert.equal(Check_AnyOfThree(svc, 7, 10, 4, 11, 3, 12, 9), false);
	assert.equal(Check_AnyOfThreeGE(svc, 7, 10, 4, 11, 6, 12, 9), true, "6 >= 6");
	assert.equal(Check_AnyOfThreeGE(svc, 7, 10, 6, 11, 7, 12, 8), false);
	assert.equal(Check_AllOfThreeGE(svc, 7, 10, 5, 11, 6, 12, 7), true);
	assert.equal(Check_AllOfThreeGE(svc, 7, 10, 5, 11, 7, 12, 7), false);
});

test("Feats.py:439–452 — IsCaster counts any caster class level, paladins and rangers included", () => {
	const empty = fakeSvc({ base: {} });
	assert.equal(Check_IsCaster(empty, 7), false);
	const paladin = fakeSvc({ base: { [IE.IE_LEVELPALADIN]: 1 } });
	assert.equal(Check_IsCaster(paladin, 7), true);
	const ranger = fakeSvc({ base: { [IE.IE_LEVELRANGER]: 3 } });
	assert.equal(Check_IsCaster(ranger, 7), true);
	const mage = fakeSvc({ base: { [IE.IE_LEVEL2]: 1 } });
	assert.equal(Check_IsCaster(mage, 7), true);
});

test("Feats.py:454–466 — MaximizedAttacks needs the stat and two specialisations", () => {
	const svc = fakeSvc({
		base: { 20: 5, [IE.IE_FEAT_AXE]: 3, [IE.IE_FEAT_BOW]: 3 },
	});
	assert.equal(Check_MaximizedAttacks(svc, 7, 1, 20), true);
	const one = fakeSvc({ base: { 20: 5, [IE.IE_FEAT_AXE]: 3, [IE.IE_FEAT_BOW]: 2 } });
	assert.equal(Check_MaximizedAttacks(one, 7, 1, 20), false, "only one at exactly 3");
	const low = fakeSvc({ base: { 20: 0, [IE.IE_FEAT_AXE]: 3, [IE.IE_FEAT_BOW]: 3 } });
	assert.equal(Check_MaximizedAttacks(low, 7, 1, 20), false, "the stat check comes first");
});

test("Feats.py:468–482 — Cleave: STR 13 + Power Attack, then base THAC0 4", () => {
	// level 1 with Power Attack already learned
	const learned = fakeSvc({ base: { [IE.IE_STR]: 13, feat: 1 } });
	learned.HasFeat = () => 1;
	assert.equal(Check_Cleave(learned, 7), true);
	// STR too low
	const weak = fakeSvc({ base: { [IE.IE_STR]: 12 } });
	assert.equal(Check_Cleave(weak, 7), false);
	// no Power Attack learned, but selected in this window (Feat 47)
	const selected = fakeSvc({ base: { [IE.IE_STR]: 13 } });
	selected.varMap.set("Feat 47", 1);
	assert.equal(Check_Cleave(selected, 7), true);
	// second level: base THAC0 4, whatever STR says
	const great = fakeSvc({ base: { [IE.IE_FEAT_CLEAVE]: 1, [IE.IE_TOHIT]: 4 } });
	assert.equal(Check_Cleave(great, 7), true);
	const early = fakeSvc({ base: { [IE.IE_FEAT_CLEAVE]: 1, [IE.IE_TOHIT]: 3 } });
	assert.equal(Check_Cleave(early, 7), false);
	// Cleave selected in this window counts as "taken" (Feat 8)
	const picked = fakeSvc({ base: { [IE.IE_TOHIT]: 4 } });
	picked.varMap.set("Feat 8", 1);
	assert.equal(Check_Cleave(picked, 7), true);
});

test("r1992 — the Feats callbacks resolve game-aware, and the flat table stays clear of them", () => {
	installTables();
	// BG2 ships no Feats.py, so the shared table must not answer for IWD2's module
	assert.equal(resolveGUIScriptFunction("Feats", "Check_Cleave"), undefined);
	for (const name of [
		"Check_AnyOfThree",
		"Check_AnyOfThreeGE",
		"Check_AllOfThreeGE",
		"Check_IsCaster",
		"Check_MaximizedAttacks",
		"Check_Cleave",
	]) {
		assert.equal(
			typeof resolveGUIScriptFunction("Feats", name, "iwd2"),
			"function",
			`${name} resolves for iwd2`,
		);
	}
});
