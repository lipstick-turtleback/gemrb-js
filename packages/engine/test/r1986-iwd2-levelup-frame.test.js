// SPDX-License-Identifier: GPL-2.0-or-later
// r1986 — iwd2/GUIREC.py:1166–1264, the level-up frame: CloseLUWindow, OpenLevelUpWindow and
// LUClassPress (the level difference, the class buttons and their labels).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import {
	closeLevelUpWindow,
	luClassPress,
	openLevelUpWindow,
} from "../src/GUIScripts/iwd2/GUIREC.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";

/* ---------------------------------------------------------------- fixtures */

/** Collect the engine's log lines while `fn` runs (rule 12: refusals must be visible). */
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

/** A 2DA stand-in: rows keyed by name, columns by name or index. */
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
		queryFieldAsStrRef: (row, col) => Number(stub.queryField(row, col)),
		findTableValue: (col, value, start = 0) => {
			for (let i = start; i < names.length; i++) {
				if (String(rowsByName[names[i]][col]) === String(value)) return i;
			}
			return -1;
		},
	};
	return stub;
}

const CLASS_NAMES = [
	"BARBARIAN",
	"BARD",
	"CLERIC",
	"DRUID",
	"FIGHTER",
	"MONK",
	"PALADIN",
	"RANGER",
	"ROGUE",
	"SORCERER",
	"WIZARD",
];

/** classes.2da (CLASSID, LOWER, DESCSTR) — clastext IS classes.2da on iwd2. */
function classesTable() {
	const rows = {};
	CLASS_NAMES.forEach((name, i) => {
		rows[name] = { CLASSID: i, LOWER: 900 + i, DESCSTR: 950 + i, MULTI: 0 };
	});
	return table(["CLASSID", "LOWER", "DESCSTR", "MULTI"], rows);
}

/** xplevel.2da — every class the same thresholds, so the fighter-row lookup is visible. */
function xpTable() {
	const rows = {};
	for (const name of CLASS_NAMES) rows[name] = { 1: 0, 2: 2000, 3: 4000, 4: 8000 };
	return table(["0", "1", "2", "3", "4"], rows);
}

/** racetext.2da — ID/ECL, which is what GetECL reads on iwd2. */
function raceTable() {
	return table(["ID", "LOWER", "ECL", "FAVORED_CLASS"], {
		HUMAN: { ID: 5, LOWER: 800, ECL: 0, FAVORED_CLASS: -1 },
	});
}

function installTables() {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => {
			if (name === "classes") return classesTable();
			if (name === "xplevel") return xpTable();
			if (name === "racetext") return raceTable();
			return table(["X"], { ROW: { X: 0 } });
		},
	});
	return getCommonTables();
}

/** One window control: the few calls the level-up frame makes. */
function control(id) {
	return {
		id,
		text: undefined,
		state: undefined,
		assoc: undefined,
		flags: 0,
		actions: new Map(),
		defaulted: false,
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		makeDefault() {
			this.defaulted = true;
		},
	};
}

function levelUpWindow() {
	const controls = new Map();
	return {
		controls,
		getControl: (id) => {
			if (!controls.has(id)) controls.set(id, control(id));
			return controls.get(id);
		},
		closed: 0,
		proxy: null,
		close() {
			this.closed++;
		},
		setEventProxy(proxy) {
			this.proxy = proxy;
		},
	};
}

const STR = { 36789: "Next", 13727: "Cancel", 17242: "Class help" };

function fakeSvc({
	stats = {},
	specs = 0,
	window = levelUpWindow(),
	// GetKitIndex (reached through the kit step) reads IE_KIT from the actor itself
	pc = { Tag: "PC", getStat: () => 0 },
} = {}) {
	const vars = new Map();
	const svc = {
		pc,
		window,
		vars,
		modal: null,
		GetVar: (name) => vars.get(name) ?? null,
		SetVar: (name, value) => vars.set(name, value),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		// IDLUCommon.GetRace reads the raw stat ids through the upstream-named binding
		GetPlayerStat: (actor, stat) => {
			if (stat === IE.IE_RACE) return 5;
			if (stat === IE.IE_SUBRACE) return 0;
			return stats[stat] ?? 0;
		},
		getPlayerStat: (actor, stat) => (stat === IE.IE_SPECFLAGS ? specs : (stats[stat] ?? 0)),
		GameGetSelectedPCSingle: () => pc,
		LoadWindow: (id, pack) => (id === 54 && pack === "GUIREC" ? window : null),
		Control_SetText: (ctrl, text) => {
			if (!ctrl) return;
			ctrl.text = typeof text === "number" ? (STR[text] ?? `str${text}`) : String(text ?? "");
		},
		Button_SetState: (ctrl, state) => {
			if (ctrl) ctrl.state = state;
		},
		Control_SetVarAssoc: (ctrl, name, value) => {
			if (ctrl) ctrl.assoc = [name, value];
		},
		Control_SetAction: (ctrl, fn) => ctrl?.setAction("press", fn),
		View_SetFlags: (ctrl, flags, op) => {
			if (!ctrl) return;
			ctrl.flags = op === BitOp.OR ? ctrl.flags | flags : flags;
		},
		Window_ShowModal: (_win, shadow) => {
			svc.modal = shadow;
		},
	};
	return svc;
}

/** A party member with levels in the first two classes and xp at level 2's threshold. */
function leveledStats({ xp = 5000, levelSum = 2, levels = { 1: 1, 2: 1 } } = {}) {
	const stats = { [IE.IE_XP]: xp, [IE.IE_CLASSLEVELSUM]: levelSum };
	for (let i = 0; i < LEVELS.length; i++) stats[LEVELS[i]] = levels[i + 1] ?? 0;
	return stats;
}

/* ------------------------------------------------------- OpenLevelUpWindow */

test("GUIREC.py:1181–1197 — the frame computes LevelDiff from the fighter row and disables Next", () => {
	installTables();
	// xp 5000 → the first threshold not reached is 8000, i.e. level 3; levelSum 2, ECL 0 → diff 1
	const svc = fakeSvc({ stats: leveledStats() });
	openLevelUpWindow(svc);

	const next = svc.window.getControl(0);
	assert.equal(next.text, "Next", ":1194 strref 36789");
	assert.equal(next.state, ButtonState.DISABLED, ":1196");
	assert.equal(next.defaulted, true, ":1197 MakeDefault");
	assert.equal(typeof next.actions.get("press"), "function", ":1195 OpenLUKitWindow");
	assert.equal(svc.vars.get("LUClass"), null, ":1203 a new frame has no class chosen");
	assert.equal(svc.modal, 0, ":1239 MODAL_SHADOW_NONE");
});

test("GUIREC.py:1203–1224 — the eleven class buttons carry their titles, levels and radio flag", () => {
	installTables();
	const svc = fakeSvc({ stats: leveledStats() });
	openLevelUpWindow(svc);

	for (let i = 2; i <= 12; i++) {
		const button = svc.window.getControl(i);
		// :1211 — classes.2da's row name, lowercased through clastext (= classes on iwd2)
		assert.equal(button.text, `str${900 + i - 2}`, `button ${i} carries its LOWER strref`);
		assert.deepEqual(button.assoc, ["LUClass", i - 2], ":1222");
		assert.equal(button.state, ButtonState.ENABLED, ":1221");
		assert.equal(button.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, ":1224");
		assert.equal(typeof button.actions.get("press"), "function", ":1223 LUClassPress");
	}
	// the level labels only print when the actor has levels in that class (:1213–1214)
	assert.equal(svc.window.getControl(0x10000000 + 2 + 13).text, "1", "the first class shows 1");
	assert.equal(svc.window.getControl(0x10000000 + 3 + 13).text, "1", "the second class shows 1");
	assert.equal(
		svc.window.getControl(0x10000000 + 4 + 13).text,
		undefined,
		"a class without levels keeps its authored text",
	);
});

test("GUIREC.py:1216–1221 — the order restrictions disable monks and paladins", () => {
	installTables();
	const monkOff = fakeSvc({ stats: leveledStats(), specs: IE.SPECF_MONKOFF });
	openLevelUpWindow(monkOff);
	assert.equal(monkOff.window.getControl(7).state, ButtonState.DISABLED, "monk locked out");
	assert.equal(monkOff.window.getControl(8).state, ButtonState.ENABLED, "paladin still allowed");

	const paladinOff = fakeSvc({ stats: leveledStats(), specs: IE.SPECF_PALADINOFF });
	openLevelUpWindow(paladinOff);
	assert.equal(paladinOff.window.getControl(7).state, ButtonState.ENABLED);
	assert.equal(paladinOff.window.getControl(8).state, ButtonState.DISABLED, "paladin locked out");
});

test("GUIREC.py:1226–1237 — the description area is the event proxy and Cancel closes", () => {
	installTables();
	const svc = fakeSvc({ stats: leveledStats() });
	openLevelUpWindow(svc);
	assert.equal(svc.window.getControl(13).text, "Class help", ":1227 strref 17242");
	assert.equal(svc.window.proxy, svc.window.getControl(13), ":1228 SetEventProxy");
	assert.equal(svc.window.getControl(27).text, "Cancel", ":1236 strref 13727");
	const cancel = svc.window.getControl(27).actions.get("press");
	cancel();
	assert.equal(svc.window.closed, 1, ":1237 CloseLUWindow");
});

test("GUIREC.py:1179–1185 — a missing window or PC is reported, not thrown", () => {
	installTables();
	const noWindow = fakeSvc({ stats: leveledStats(), window: null });
	const missing = captureLogs(() => openLevelUpWindow(noWindow));
	assert.ok(
		missing.some((l) => l.message.includes("window 54 of pack GUIREC is missing")),
		`got ${JSON.stringify(missing.map((l) => l.message))}`,
	);

	const window = levelUpWindow();
	const noPc = fakeSvc({ stats: leveledStats(), window, pc: null });
	const noPcLines = captureLogs(() => openLevelUpWindow(noPc));
	assert.ok(
		noPcLines.some((l) => l.message.includes("no selected PC for the level-up window")),
		`got ${JSON.stringify(noPcLines.map((l) => l.message))}`,
	);
	assert.equal(window.closed, 1, "the half-built frame closes again");
	assert.ok(noPcLines.every((l) => l.level === LogLevel.ERROR));
});

/* ------------------------------------------------------------- LUClassPress */

test("GUIREC.py:1242–1264 — a class press enables Next and moves only that class's label", () => {
	installTables();
	const svc = fakeSvc({ stats: leveledStats() });
	openLevelUpWindow(svc);
	svc.window.getControl(0).state = ButtonState.DISABLED;

	// xp 5000 → nextLevel 4, levelSum 2, ECL 0 → LevelDiff 2
	svc.SetVar("LUClass", 0); // the first class (BARBARIAN), currently level 1
	luClassPress(svc);

	assert.equal(svc.window.getControl(0).state, ButtonState.ENABLED, ":1244–1245 Next enabled");
	// the chosen class's help text (:1249–1252)
	assert.equal(svc.window.getControl(13).text, "str950", "DESCSTR of the chosen class");
	// :1258–1264 — the chosen row moves by LevelDiff, the rest keep their level
	const label = (cb) => svc.window.getControl(0x10000000 + cb + 15).text;
	assert.equal(label(0), "3", "1 + LevelDiff 2");
	assert.equal(label(1), "1", "a class with a level keeps it");
	assert.equal(label(2), "", "a class without levels is blank");
});

test("GUIREC.py:1260 — LevelDiff comes from the xp the actor actually has", () => {
	installTables();
	// xp 9000 is past the last threshold → nextLevel = the column count (5); levelSum 2 → diff 3
	const svc = fakeSvc({ stats: leveledStats({ xp: 9000 }) });
	openLevelUpWindow(svc);
	svc.SetVar("LUClass", 1); // BARD, currently level 1
	luClassPress(svc);
	assert.equal(
		svc.window.getControl(0x10000000 + 1 + 15).text,
		"4",
		"1 + the computed LevelDiff 3",
	);
});

/* -------------------------------------------------------- CloseLUWindow */

test("GUIREC.py:1166–1174 — CloseLUWindow closes the kit window before the class frame", () => {
	installTables();
	const svc = fakeSvc({ stats: leveledStats() });
	openLevelUpWindow(svc);
	closeLevelUpWindow();
	assert.equal(svc.window.closed, 1, "the class frame is closed");
	// a second close is a no-op
	closeLevelUpWindow();
	assert.equal(svc.window.closed, 1);
});

test("GUIREC.py:1195 — Next opens the kit step, which runs the chain (r1987)", () => {
	installTables();
	const svc = fakeSvc({ stats: leveledStats() });
	openLevelUpWindow(svc);
	// a class with no kit rows goes straight through to LUNextPress; the ability/enemy
	// windows are the chain's next slices, so the step names that gap (rule 12)
	svc.SetVar("LUClass", 4); // FIGHTER
	const lines = captureLogs(() => svc.window.getControl(0).actions.get("press")());
	// the chain's next window is the ability pane (r1989); this stub has no window 7, so the
	// miss is reported instead of the step no-oping (rule 12)
	assert.ok(
		lines.some((l) => l.message.includes("OpenAbilitiesWindow: the GUIREC:7 window is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.equal(svc.vars.get("LevelDiff"), 2, ":1410 the difference is published for the chain");
});
