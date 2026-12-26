// SPDX-License-Identifier: GPL-2.0-or-later
// r1989 — iwd2/Abilities.py: the ability-point window (GUICG4 in chargen, GUIREC:7 on a level-up).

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
import { ButtonState } from "../src/core/GUI/Button.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import {
	backPress,
	getAbilityState,
	getModColor,
	leftPress,
	nextPress,
	openAbilitiesWindow,
	resetAbilityState,
	rightPress,
	STATS,
} from "../src/GUIScripts/iwd2/Abilities.js";

/* ---------------------------------------------------------------- fixtures */

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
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

/** The tables the window reads; `ability` carries the per-row help strrefs. */
const ABILITY_ROWS = ["STR", "DEX", "CON", "INT", "WIS", "CHR"];

function installTables() {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => {
			if (name === "classes") {
				return table(["CLASS", "CLASSID", "LOWER", "DESCSTR"], {
					FIGHTER: { CLASS: 7, CLASSID: 4, LOWER: 904, DESCSTR: 954 },
				});
			}
			if (name === "racetext") {
				return table(["ID", "LOWER", "ECL", "FAVORED_CLASS"], {
					HUMAN: { ID: 5, LOWER: 800, ECL: 0, FAVORED_CLASS: -1 },
				});
			}
			if (name === "ability") {
				const rows = {};
				ABILITY_ROWS.forEach((row, i) => {
					rows[row] = { 0: 1000 + i, 1: 2000 + i };
				});
				return table(["0", "1", "2", "3", "4", "5"], rows);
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
		value: undefined,
		interval: undefined,
		actions: new Map(),
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setActionInterval(ms) {
			this.interval = ms;
		},
		makeDefault() {},
		makeEscape() {},
		focus() {},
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

const STR = { 15416: "Back", 36789: "Done", 17247: "Ability help" };

/** A facade with the dictionary, the window packs and the actor. */
function fakeSvc({ windows = {}, vars = {}, base = {}, bag = {} } = {}) {
	const varMap = new Map(Object.entries(vars));
	const writes = [];
	const tokens = new Map();
	const actor = {
		Tag: "PC",
		getStat: (stat) => base[stat] ?? 0,
		getBase: (stat) => base[stat] ?? 0,
	};
	const svc = {
		actor,
		writes,
		tokens,
		varMap,
		scripts: [],
		modal: null,
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		SetToken: (name, value) => tokens.set(name, value),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (base[stat] ?? 0)),
		getPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (base[stat] ?? 0)),
		SetPlayerStat: (who, stat, value) => writes.push([stat, value]),
		GameGetSelectedPCSingle: () => actor,
		LoadWindow: (id, pack) => windows[`${pack}:${id}`] ?? null,
		LoadTable: (name) => bag.tables?.[name] ?? null,
		SetNextScript: (name) => svc.scripts.push(name),
		Control_SetText: (ctrl, text) => {
			if (!ctrl) return;
			ctrl.text = typeof text === "number" ? (STR[text] ?? `str${text}`) : String(text ?? "");
		},
		Control_SetColor: (ctrl, color) => {
			if (ctrl) ctrl.color = color;
		},
		Control_SetValue: (ctrl, value) => {
			if (ctrl) ctrl.value = value;
		},
		Control_SetAction: (ctrl, fn) => ctrl?.setAction("press", fn),
		Button_SetState: (ctrl, state) => {
			if (ctrl) ctrl.state = state;
		},
		Window_ShowModal: (_win, shadow) => {
			svc.modal = shadow;
		},
	};
	return svc;
}

/** The level-up mode on a window 7 stub, with the six base scores of 12. */
function levelUpSvc(over = {}) {
	const window = win();
	const base = { [IE.IE_STR]: 12, [IE.IE_DEX]: 12, [IE.IE_CON]: 12 };
	const svc = fakeSvc({
		windows: { "GUIREC:7": window },
		base,
		...over,
	});
	svc.window = window;
	return svc;
}

/* ------------------------------------------------------------------ limits */

test("Abilities.py:66–72 — GetModColor is red down, green up, white flat", () => {
	assert.deepEqual(getModColor(-1), { r: 255, g: 0, b: 0 });
	assert.deepEqual(getModColor(1), { r: 0, g: 255, b: 0 });
	assert.deepEqual(getModColor(0), { r: 255, g: 255, b: 255 });
});

/* -------------------------------------------------------------- level-up mode */

test("Abilities.py:98–163 — the level-up window builds on GUIREC:7 and shows its six rows", () => {
	installTables();
	resetAbilityState();
	const svc = levelUpSvc();
	const window = openAbilitiesWindow(svc, 0, 0);

	assert.equal(window, svc.window, "window 7 of GUIREC");
	const state = getAbilityState();
	assert.equal(state.charGen, 0);
	assert.equal(state.pointsLeft, 0);
	// :150 — a level-up has no Back button
	assert.equal(svc.window.getControl(36).removed, true);
	// :152–155 — done is present but disabled until points are spent
	assert.equal(svc.window.getControl(0).text, "Done");
	assert.equal(svc.window.getControl(0).state, ButtonState.DISABLED);
	// :157–159 — the description area is the event proxy
	assert.equal(svc.window.getControl(29).text, "Ability help");
	assert.equal(svc.window.proxy, svc.window.getControl(29));
	// :161 — modal with a grey shadow
	assert.equal(svc.modal, 1);
	// :82–94 — RollPress wrote the six scores and their bonuses
	for (let i = 0; i < 6; i++) {
		const score = svc.varMap.get(`Ability ${i}`);
		assert.equal(score, i < 3 ? 12 : 0, `Ability ${i} starts at the base score`);
		assert.equal(svc.window.getControl(0x10000003 + i).text, String(score));
		// 12 // 2 - 5 = 1 → green "+1"; 0 // 2 - 5 = -5 → red
		const bonus = svc.window.getControl(0x10000024 + i);
		assert.equal(bonus.text, i < 3 ? "+1" : "-5");
		assert.deepEqual(
			[bonus.color.r, bonus.color.g],
			i < 3 ? [0, 255] : [255, 0],
			"the bonus colour follows GetModColor",
		);
	}
});

test("Abilities.py:196–225 — LeftPress spends a point, and the pool empties Done into service", () => {
	installTables();
	resetAbilityState();
	const svc = levelUpSvc();
	openAbilitiesWindow(svc, 0, 1);

	leftPress(svc, 0); // STR 12 → 13, one point spent
	assert.equal(svc.varMap.get("Ability 0"), 13);
	assert.equal(getAbilityState().pointsLeft, 0);
	assert.equal(svc.window.getControl(0x10000002).text, "0");
	assert.deepEqual(svc.window.getControl(0x10000002).color, { r: 255, g: 255, b: 255 }, ":213–214");
	assert.equal(svc.window.getControl(0).state, ButtonState.ENABLED, ":221–222");

	// no points left: a further press does nothing
	leftPress(svc, 1);
	assert.equal(svc.varMap.get("Ability 1"), 12);
});

test("Abilities.py:207–208 — LeftPress stops at the maximum", () => {
	installTables();
	resetAbilityState();
	const svc = levelUpSvc({ base: { [IE.IE_STR]: 25 } });
	openAbilitiesWindow(svc, 0, 3);
	leftPress(svc, 0);
	assert.equal(svc.varMap.get("Ability 0"), 25, "the 25 cap holds");
	assert.equal(getAbilityState().pointsLeft, 3, "and no point was spent");
});

test("Abilities.py:149–185 — RightPress takes a point back and re-disables Done", () => {
	installTables();
	resetAbilityState();
	const svc = levelUpSvc();
	openAbilitiesWindow(svc, 0, 0);

	// raise STR first so there is something to give back
	svc.SetVar("Ability 0", 13);
	rightPress(svc, 0);
	assert.equal(svc.varMap.get("Ability 0"), 12);
	assert.equal(getAbilityState().pointsLeft, 1);
	assert.deepEqual(
		svc.window.getControl(0x10000002).color,
		{ r: 255, g: 255, b: 0 },
		":179 the sum label goes yellow",
	);
	assert.equal(svc.window.getControl(0).state, ButtonState.DISABLED, ":185");
});

test("Abilities.py:172–173 — RightPress will not go below the base score", () => {
	installTables();
	resetAbilityState();
	const svc = levelUpSvc();
	openAbilitiesWindow(svc, 0, 2);
	rightPress(svc, 0); // already at the base 12
	assert.equal(svc.varMap.get("Ability 0"), 12);
	assert.equal(getAbilityState().pointsLeft, 2, "no refund past the floor");
});

test("Abilities.py:187–194 — a row press only shows its help text", () => {
	installTables();
	resetAbilityState();
	const svc = levelUpSvc();
	const window = openAbilitiesWindow(svc, 0, 1);
	window.getControl(30).actions.get("press")(); // the STR row
	assert.equal(svc.window.getControl(29).text, "str2000", "CommonTables.Ability's help strref");
	assert.deepEqual(svc.tokens.get("MINIMUM"), "12");
	assert.deepEqual(svc.tokens.get("MAXIMUM"), "25");
});

test("Abilities.py:235–250 — NextPress writes the scores and hands over to the enemy window", () => {
	installTables();
	resetAbilityState();
	const svc = levelUpSvc();
	openAbilitiesWindow(svc, 0, 0);
	svc.SetVar("Ability 0", 15);
	svc.SetVar("Ability 4", 9);
	const lines = captureLogs(() => nextPress(svc));

	assert.equal(svc.window.closed, 1, ":236–237");
	assert.deepEqual(
		svc.writes.filter(([stat]) => STATS.includes(stat)),
		[
			[IE.IE_STR, 15],
			[IE.IE_DEX, 12],
			[IE.IE_CON, 12],
			[IE.IE_INT, 0],
			[IE.IE_WIS, 9],
			[IE.IE_CHR, 0],
		],
		"every score is written, including the untouched ones",
	);
	// :246–248 — the chain hands over to iwd2/Enemy.py (r1990); the stub's ranger is level 0, so the
	// enemy window takes its own skip path and hands over to iwd2/Skills.py (r1991), whose own stub
	// misses its tables
	assert.ok(
		lines.some((l) => l.message.includes("skillpts is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

/* ------------------------------------------------------------------ chargen mode */

test("Abilities.py:114–124 — chargen builds on GUICG:4 and gets its Back button", () => {
	installTables();
	resetAbilityState();
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:4": window },
		vars: { "Class Kit": 0, Slot: 1, Race: 5, DefaultCharGenPointsPool: 16 },
	});
	const lines = captureLogs(() => openAbilitiesWindow(svc, 1, 16));

	assert.equal(getAbilityState().charGen, 1);
	// the chargen frame is missing in this stub, and PositionCharGenWin says so (rule 12)
	assert.ok(
		lines.some((l) => l.message.includes("PositionCharGenWin before the frame exists")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	// :144–148 — Back is present, carries its strref and is wired
	const back = window.getControl(36);
	assert.equal(back.text, "Back");
	assert.equal(typeof back.actions.get("press"), "function");
	// :163 — chargen focuses instead of showing modally
	assert.equal(window.focusCount, 1);
	assert.equal(svc.modal, null);
	// :129–142 — every row button carries its index and the +/- pair repeats
	assert.equal(window.getControl(30).value, 0);
	assert.equal(window.getControl(16).interval, 200);
	assert.equal(window.getControl(17).interval, 200);
});

test("Abilities.py:227–233 — BackPress closes, returns a page and scraps the scores", () => {
	installTables();
	resetAbilityState();
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:4": window },
		vars: { "Class Kit": 0, Slot: 1, Race: 5 },
	});
	captureLogs(() => openAbilitiesWindow(svc, 1, 16));
	backPress(svc);
	assert.equal(window.closed, 1);
	assert.deepEqual(svc.scripts, ["CharGen5"]);
	for (let i = 0; i < 6; i++) assert.equal(svc.varMap.get(`Ability ${i}`), 0);
});

test("Abilities.py:235–239 — NextPress in chargen moves on to the skills page", () => {
	installTables();
	resetAbilityState();
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:4": window },
		vars: { "Class Kit": 0, Slot: 1, Race: 5 },
	});
	captureLogs(() => openAbilitiesWindow(svc, 1, 16));
	nextPress(svc);
	assert.equal(window.closed, 1);
	assert.deepEqual(svc.scripts, ["CharGen6"]);
	assert.equal(svc.writes.length, 0, "chargen does not write the actor");
});

test("Abilities.py:98–112 — a missing window is reported, not thrown", () => {
	installTables();
	resetAbilityState();
	const svc = fakeSvc({ windows: {} });
	const lines = captureLogs(() => openAbilitiesWindow(svc, 0, 0));
	assert.ok(
		lines.some((l) => l.message.includes("GUIREC:7 window is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.ok(lines.every((l) => l.level === LogLevel.ERROR));
});
