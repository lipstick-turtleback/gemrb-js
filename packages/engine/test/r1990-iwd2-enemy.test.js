// SPDX-License-Identifier: GPL-2.0-or-later
// r1990 — iwd2/Enemy.py: the racial-enemy picker (GUICG15 in chargen, GUIREC:16 on a level-up).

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
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import {
	backPress,
	displayRaces,
	generateHateLists,
	getEnemyState,
	nextPress,
	openEnemyWindow,
	racePress,
	resetEnemyState,
} from "../src/GUIScripts/iwd2/Enemy.js";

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

/** 14 hate rows: `i === 5` is an empty slot (strref 0), row 2's race is already picked. */
function hateTable() {
	const rows = {};
	for (let i = 0; i < 14; i++) {
		rows[`RACE${i}`] = { 0: i === 5 ? 0 : 1000 + i, 1: i + 1, 2: 5000 + i };
	}
	return table(["0", "1", "2"], rows);
}

function installTables({ hate = "*" } = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => {
			if (name === "classes") {
				return table(["CLASS", "CLASSID"], {
					FIGHTER: { CLASS: 7, CLASSID: 4 },
				});
			}
			if (name === "clskills") {
				return table(["HATERACE"], { FIGHTER: { HATERACE: hate } });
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
		state: undefined,
		value: undefined,
		varAssoc: null,
		flags: [],
		actions: new Map(),
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setFlags(flags) {
			this.flags.push(flags);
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
		focusCount: 0,
		close() {
			this.closed++;
		},
		focus() {
			this.focusCount++;
		},
	};
}

const STR = { 11973: "Done", 15416: "Back", 17256: "Hated race help" };

/** A facade with the dictionary, the window packs, the hate table and the actor. */
function fakeSvc({ windows = {}, vars = {}, base = {}, tableName = "haterace" } = {}) {
	const varMap = new Map(Object.entries(vars));
	const writes = [];
	const actor = { Tag: "PC" };
	const svc = {
		actor,
		writes,
		varMap,
		scripts: [],
		modal: null,
		hate: hateTable(),
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (base[stat] ?? 0)),
		// The real camelCase seam takes an actor only (boot.js getPlayerStat → GetCreatureStat):
		// a party id reaches `actor.getBase` and throws. The fake does the same (CHU-33).
		getPlayerStat: (who, stat, b = 0) => {
			if (typeof who !== "object" || who === null)
				throw new TypeError("actor.getBase is not a function");
			return b ? (base[stat] ?? 0) : (base[stat] ?? 0);
		},
		SetPlayerStat: (who, stat, value) => writes.push([stat, value]),
		GameGetSelectedPCSingle: () => actor,
		LoadWindow: (id, pack) => windows[`${pack}:${id}`] ?? null,
		LoadTable: (name) => (name === tableName ? svc.hate : null),
		SetNextScript: (name) => svc.scripts.push(name),
		Control_SetText: (ctrl, text) => {
			if (!ctrl) return;
			ctrl.text = typeof text === "number" ? (STR[text] ?? `str${text}`) : String(text ?? "");
		},
		Button_SetState: (ctrl, state) => {
			if (ctrl) ctrl.state = state;
		},
		Control_SetAction: (ctrl, fn) => ctrl?.setAction("press", fn),
		Control_SetVarAssoc: (ctrl, name, value) => {
			if (ctrl) ctrl.varAssoc = [name, value];
		},
		View_SetFlags: (ctrl, flags, op) => ctrl?.setFlags([flags, op]),
		Window_ShowModal: (_win, shadow) => {
			svc.modal = shadow;
		},
	};
	return svc;
}

/** A level-up that crosses a fifth ranger level: 4 + 1 → rankDiff 1. */
function levelUpSvc(over = {}) {
	const window = win();
	const base = {
		[IE.IE_CLASS]: 4,
		[IE.IE_LEVELRANGER]: 4,
		[IE.IE_HATEDRACE]: 3,
		...(over.base ?? {}),
	};
	const svc = fakeSvc({
		windows: { "GUIREC:16": window },
		vars: { LUClass: 3, LevelDiff: 1 },
		base,
	});
	svc.window = window;
	return svc;
}

/* --------------------------------------------------------------- the rows */

test("Enemy.py:28–45 — DisplayRaces paints eleven rows: empty, already picked, free", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	captureLogs(() => openEnemyWindow(svc, 0));
	const { window } = getEnemyState();

	// :33–37 — row 5's strref is 0, so the button is blanked and disabled
	assert.equal(window.getControl(27).text, "", "row 5 is empty");
	assert.equal(window.getControl(27).state, ButtonState.DISABLED);
	// :38–41 — race 3 (row 2) is already one of the actor's racial enemies
	assert.equal(window.getControl(24).text, "str1002", "row 2 shows, but locked");
	assert.equal(window.getControl(24).state, ButtonState.DISABLED);
	// :42–46 — a free row binds HatedRace to the row's race id
	assert.equal(window.getControl(22).text, "str1000");
	assert.equal(window.getControl(22).state, ButtonState.ENABLED);
	assert.deepEqual(window.getControl(22).varAssoc, ["HatedRace", 1]);
	assert.equal(typeof window.getControl(22).actions.get("press"), "function");
	assert.equal(window.getControl(32).text, "str1010", "the eleventh visible row");
});

test("Enemy.py:88–95 — RaceCount is the surplus rows, and the eleven rows are radio buttons", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	const window = openEnemyWindow(svc, 0);

	assert.equal(getEnemyState().raceCount, 3, "rows - 11");
	for (let i = 0; i < 11; i++) {
		const flags = window.getControl(i + 22).flags;
		assert.equal(flags.length, 1);
		assert.equal(flags[0][0], ButtonFlags.RADIOBUTTON);
	}
});

test("Enemy.py:88–90 — a table shorter than the window leaves RaceCount at 0", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	svc.hate = table(["0", "1", "2"], {
		A: { 0: 1, 1: 1, 2: 1 },
		B: { 0: 2, 1: 2, 2: 2 },
	});
	openEnemyWindow(svc, 0);
	assert.equal(getEnemyState().raceCount, 0, "negative clamps to 0");
});

/* ------------------------------------------------------------- the window */

test("Enemy.py:50–123 — the level-up window: GUIREC:16, no Back, Done disabled, scrollbar bound", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	const window = openEnemyWindow(svc, 0);

	assert.equal(window, svc.window);
	const state = getEnemyState();
	assert.equal(state.charGen, 0);
	// :102–103 — a level-up has no Back button
	assert.equal(window.getControl(10).removed, true);
	// :105–108 — done, default, disabled until a race is picked
	assert.equal(window.getControl(11).text, "Done");
	assert.equal(window.getControl(11).state, ButtonState.DISABLED);
	// :110–114 — the help text and the scroll dictionary
	assert.equal(window.getControl(8).text, "Hated race help");
	assert.equal(svc.varMap.get("TopIndex"), 0);
	assert.deepEqual(window.getControl(1).varAssoc, ["TopIndex", 3]);
	assert.equal(typeof window.getControl(1).actions.get(ControlAction.ValueChange), "function");
	// :120 — modally, with the reserved grey shadow
	assert.equal(svc.modal, 1);
	assert.equal(window.focusCount, 0);
	assert.equal(state.doneButton, window.getControl(11));
});

test("Enemy.py:97–101, :122 — chargen builds on GUICG:15 with its Back button and a focus", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:15": window },
		vars: { Slot: 1 },
		base: { [IE.IE_CLASS]: 4 },
	});
	const lines = captureLogs(() => openEnemyWindow(svc, 1));

	assert.equal(getEnemyState().charGen, 1);
	// the chargen frame is absent here, and PositionCharGenWin says so (rule 12)
	assert.ok(
		lines.some((l) => l.message.includes("PositionCharGenWin before the frame exists")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.equal(window.getControl(10).text, "Back");
	assert.equal(typeof window.getControl(10).actions.get("press"), "function");
	assert.equal(window.focusCount, 1, ":122 focus instead of a modal");
	assert.equal(svc.modal, null);
});

test("Enemy.py:76–79 — a class with no haterace table skips the window", () => {
	installTables({ hate: "*" });
	resetEnemyState();
	const svc = fakeSvc({ vars: { Slot: 1 }, base: { [IE.IE_CLASS]: 4 } });
	const lines = captureLogs(() => openEnemyWindow(svc, 1));

	assert.ok(
		lines.some((l) => l.message.includes("chosen class doesn't know the concept")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	// :78 — NextPress (0) in chargen: the skills page, no stat written
	assert.deepEqual(svc.scripts, ["Skills"]);
	assert.equal(svc.writes.length, 0);
	assert.equal(getEnemyState().raceCount, 0);
});

test("Enemy.py:82–85 — a level-up that crosses no fifth ranger level skips", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const window = win();
	const svc = fakeSvc({
		windows: { "GUIREC:16": window },
		vars: { LUClass: 3, LevelDiff: 0 },
		base: { [IE.IE_LEVELRANGER]: 4, [IE.IE_HATEDRACE]: 3 },
	});
	const lines = captureLogs(() => openEnemyWindow(svc, 0));

	assert.ok(
		lines.some((l) => l.message.includes("iwd2 gives them every 5th level")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.equal(window.closed, 1, ":151–152 — the loaded window is closed again");
	assert.equal(window.getControl(11).text, undefined, "nothing was wired");
	assert.equal(svc.writes.length, 0, "no save on the skip path");
	// :164–165 — the chain hands over to iwd2/Skills.py, whose own stub misses its tables (r1991)
	assert.ok(
		lines.some((l) => l.message.includes("skillpts is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("Enemy.py:87 — a missing hate table is reported, not thrown", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	svc.hate = null;
	const lines = captureLogs(() => openEnemyWindow(svc, 0));
	assert.ok(
		lines.some(
			(l) =>
				l.level === LogLevel.ERROR &&
				l.message.includes('the hate table "haterace" of class FIGHTER'),
		),
		`got ${JSON.stringify(lines)}`,
	);
});

/* ------------------------------------------------------------ the hate list */

test("Enemy.py:125–133 — GenerateHateLists: slot 0 raw, 1..7 modulo 255, slot 8 never filled", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc({
		base: {
			[IE.IE_HATEDRACE]: 7,
			[IE.IE_HATEDRACE2]: 5,
			[IE.IE_HATEDRACE3]: 300,
			[IE.IE_HATEDRACE8]: 9,
		},
	});
	generateHateLists(svc, svc.actor);

	const { racialEnemies, racialStats } = getEnemyState();
	assert.deepEqual(
		racialEnemies,
		[7, 5, 45, 0, 0, 0, 0, 9, 255],
		"300 % 255 = 45, and the ninth slot stays 255",
	);
	assert.deepEqual(racialStats, [
		IE.IE_HATEDRACE,
		IE.IE_HATEDRACE2,
		IE.IE_HATEDRACE3,
		IE.IE_HATEDRACE4,
		IE.IE_HATEDRACE5,
		IE.IE_HATEDRACE6,
		IE.IE_HATEDRACE7,
		IE.IE_HATEDRACE8,
		0,
	]);
});

/* -------------------------------------------------------------- the presses */

test("Enemy.py:135–141 — RacePress shows column 2 and enables Done", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	const window = openEnemyWindow(svc, 0);

	svc.SetVar("HatedRace", 4);
	racePress(svc);
	assert.equal(window.getControl(8).text, "str5003", "row 3's description");
	assert.equal(window.getControl(11).state, ButtonState.ENABLED);
});

test("Enemy.py:137 — a race outside the table is logged, and Done stays shut", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	const window = openEnemyWindow(svc, 0);

	svc.SetVar("HatedRace", 999);
	const lines = captureLogs(() => racePress(svc));
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && l.message.includes("not in the hate table")),
		`got ${JSON.stringify(lines)}`,
	);
	assert.equal(window.getControl(11).state, ButtonState.DISABLED);
});

test("Enemy.py:143–148 — BackPress closes, scraps the pick and returns a page", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:15": window },
		vars: { Slot: 1 },
		base: { [IE.IE_CLASS]: 4 },
	});
	captureLogs(() => openEnemyWindow(svc, 1));
	assert.equal(window.getControl(10).text, "Back", "the window really opened");
	svc.SetVar("HatedRace", 6);

	backPress(svc);
	assert.equal(window.closed, 1);
	assert.equal(svc.varMap.get("HatedRace"), 0);
	assert.deepEqual(svc.scripts, ["CharGen6"]);
});

test("Enemy.py:150–155 — NextPress in chargen moves on to the skills page", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:15": window },
		vars: { Slot: 1 },
		base: { [IE.IE_CLASS]: 4 },
	});
	captureLogs(() => openEnemyWindow(svc, 1));
	assert.equal(getEnemyState().charGen, 1, "the window really opened");
	nextPress(svc);
	assert.equal(window.closed, 1);
	assert.deepEqual(svc.scripts, ["Skills"]);
	assert.equal(svc.writes.length, 0, "chargen writes no racial enemy");
});

test("Enemy.py:157–163 — NextPress writes the first free slot's stat and opens the skills window", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc();
	const window = openEnemyWindow(svc, 0);
	svc.SetVar("HatedRace", 6);

	const lines = captureLogs(() => nextPress(svc));
	assert.equal(window.closed, 1);
	// the actor hates race 3 in slot 0, so slot 1 (IE_HATEDRACE2) takes the pick
	assert.deepEqual(svc.writes, [[IE.IE_HATEDRACE2, 6]]);
	// :164–165 — the tail opens the skills window; this stub has no skillpts for it
	assert.ok(
		lines.some((l) => l.message.includes("skillpts is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("Enemy.py:157 — a full hate list is an error, not an exception", () => {
	installTables({ hate: "haterace" });
	resetEnemyState();
	const svc = levelUpSvc({
		base: {
			[IE.IE_HATEDRACE]: 1,
			[IE.IE_HATEDRACE2]: 2,
			[IE.IE_HATEDRACE3]: 3,
			[IE.IE_HATEDRACE4]: 4,
			[IE.IE_HATEDRACE5]: 5,
			[IE.IE_HATEDRACE6]: 6,
			[IE.IE_HATEDRACE7]: 7,
			[IE.IE_HATEDRACE8]: 8,
		},
	});
	openEnemyWindow(svc, 0);
	svc.SetVar("HatedRace", 9);

	const lines = captureLogs(() => nextPress(svc));
	assert.equal(svc.writes.length, 0, "nothing is overwritten");
	assert.ok(
		lines.some(
			(l) => l.level === LogLevel.ERROR && l.message.includes("no free racial-enemy slot"),
		),
		`got ${JSON.stringify(lines)}`,
	);
});
