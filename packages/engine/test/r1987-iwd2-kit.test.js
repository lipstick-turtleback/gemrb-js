// SPDX-License-Identifier: GPL-2.0-or-later
// r1987 — iwd2/GUIREC.py:1266–1428, the kit step: HandleSpecFlagExclusion, OpenLUKitWindow,
// LUKitPress and the head of LUNextPress.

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
import { getAbilityState, resetAbilityState } from "../src/GUIScripts/iwd2/Abilities.js";
import {
	handleSpecFlagExclusion,
	lukitPress,
	lunetPress,
	openLevelUpWindow,
	openLUKitWindow,
} from "../src/GUIScripts/iwd2/GUIREC.js";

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
		findTableValue: (col, value, start = 0) => {
			for (let i = start; i < names.length; i++) {
				if (String(rowsByName[names[i]][col]) === String(value)) return i;
			}
			return -1;
		},
	};
	return stub;
}

/** Kits first (they must be contiguous per class), then the primary classes with CLASS 7. */
const KITS = [
	["ILMATER", { CLASS: 6, CLASSID: 1 }],
	["HELM", { CLASS: 6, CLASSID: 2 }],
	["MYSTRA", { CLASS: 6, CLASSID: 4 }],
	["OLDORDER", { CLASS: 5, CLASSID: 8 }],
	["BROKEN", { CLASS: 5, CLASSID: 0x10 }],
	["DARKMOON", { CLASS: 5, CLASSID: 0x20 }],
];
const PRIMARIES = [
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
const PRIMARIES_OFFSET = KITS.length;
/** The classes.2da row index of a primary class (what `LUClass` holds). */
const classRow = (name) => PRIMARIES_OFFSET + PRIMARIES.indexOf(name);
const classIdOf = (name) => PRIMARIES.indexOf(name);

function classesTable(extraKits = []) {
	const rows = {};
	const kits = [...extraKits, ...KITS];
	for (const [name, cells] of kits) {
		rows[name] = { ...cells, LOWER: 700 + Object.keys(rows).length, DESCSTR: 750 };
	}
	PRIMARIES.forEach((name, i) => {
		rows[name] = { CLASS: 7, CLASSID: i, LOWER: 900 + i, DESCSTR: 950 + i };
	});
	return table(["CLASS", "CLASSID", "LOWER", "DESCSTR"], rows);
}

function installTables(extraKits = []) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => {
			if (name === "classes") return classesTable(extraKits);
			if (name === "xplevel") {
				const rows = {};
				for (const c of PRIMARIES) rows[c] = { 1: 0, 2: 2000, 3: 4000, 4: 8000 };
				return table(["0", "1", "2", "3", "4"], rows);
			}
			if (name === "racetext") {
				return table(["ID", "LOWER", "ECL", "FAVORED_CLASS"], {
					HUMAN: { ID: 5, LOWER: 800, ECL: 0, FAVORED_CLASS: -1 },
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
		state: undefined,
		assoc: undefined,
		flags: 0,
		actions: new Map(),
		defaulted: false,
		removed: false,
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		makeDefault() {
			this.defaulted = true;
		},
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
		close() {
			this.closed++;
		},
		setEventProxy(proxy) {
			this.proxy = proxy;
		},
	};
}

const STR = { 36789: "Next", 9894: "Choose a kit", 17242: "Class help" };

function fakeSvc({ stats = {}, kit = 0, windows = {}, vars = {}, pc = null } = {}) {
	const varMap = new Map(Object.entries(vars));
	const writes = [];
	const actor = pc ?? {
		Tag: "PC",
		getStat: (stat) => (stat === IE.IE_KIT ? kit : (stats[stat] ?? 0)),
	};
	const svc = {
		pc: actor,
		writes,
		varMap,
		modal: null,
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetPlayerStat: (who, stat) => who?.getStat?.(stat) ?? stats[stat] ?? 0,
		getPlayerStat: (who, stat, base = 0) =>
			base
				? (stats[stat] ?? who?.getStat?.(stat) ?? 0)
				: (stats[stat] ?? who?.getStat?.(stat) ?? 0),
		SetPlayerStat: (who, stat, value) => {
			writes.push([stat, value]);
			stats[stat] = value;
		},
		GameGetSelectedPCSingle: () => actor,
		LoadTable: () => null, // the chain's later steps ask for their own tables (iwd2/Skills.py)
		LoadWindow: (id, pack) => {
			const w = windows[`${pack}:${id}`];
			return w ?? null;
		},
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

/* --------------------------------------------------- HandleSpecFlagExclusion */

test("GUIREC.py:1269–1270 — a character with no monk/paladin levels is left alone", () => {
	installTables();
	const svc = fakeSvc();
	const lines = captureLogs(() => handleSpecFlagExclusion(svc, svc.pc, 0, 0));
	assert.equal(svc.writes.length, 0, "no spec-flag write");
	assert.deepEqual(lines, []);
});

test("GUIREC.py:1312–1315 — a monk that takes an unfavoured class stops monk progression", () => {
	installTables();
	const svc = fakeSvc({
		stats: { [IE.IE_LEVELMONK]: 3, [IE.IE_SPECFLAGS]: 1, [0 /* LEVELS[0] */]: 0 },
	});
	handleSpecFlagExclusion(svc, svc.pc, classIdOf("FIGHTER"), 0);
	assert.deepEqual(
		svc.writes,
		[[IE.IE_SPECFLAGS, 1 | IE.SPECF_MONKOFF]],
		"the existing flag survives, MONKOFF is added",
	);
});

test("GUIREC.py:1312–1315 — the paladin flag is the paladin's", () => {
	installTables();
	const svc = fakeSvc({ stats: { [IE.IE_LEVELPALADIN]: 2, [0]: 0 } });
	handleSpecFlagExclusion(svc, svc.pc, classIdOf("FIGHTER"), 0);
	assert.deepEqual(svc.writes, [[IE.IE_SPECFLAGS, IE.SPECF_PALADINOFF]]);
});

test("GUIREC.py:1285–1292 — levelling the same class is never an exclusion", () => {
	installTables();
	// lucls 6 → the same-class probe reads LEVELS[5] (IE_LEVELMONK), which the actor has
	const svc = fakeSvc({
		stats: { [IE.IE_LEVELMONK]: 3, [IE.IE_LEVELPALADIN]: 2 },
	});
	// kitless same-class level-up
	handleSpecFlagExclusion(svc, svc.pc, 6, 0);
	assert.equal(svc.writes.length, 0);
	// and the current kit is still fine
	const owned = fakeSvc({ stats: { [IE.IE_LEVELMONK]: 3 }, kit: 2 });
	handleSpecFlagExclusion(owned, owned.pc, 6, 2);
	assert.equal(owned.writes.length, 0, "a kit the actor already has is not a new one");
});

test("GUIREC.py:1293–1294 — a second kit of the same class is loud (ERROR + throw)", () => {
	installTables();
	const svc = fakeSvc({ stats: { [IE.IE_LEVELMONK]: 3 } });
	const lines = captureLogs(() => {
		assert.throws(
			() => handleSpecFlagExclusion(svc, svc.pc, 6, 4),
			/Picked second or non-existing kit \(4\) of same class \(6\)/,
		);
	});
	assert.ok(
		lines.some(
			(l) =>
				l.level === LogLevel.ERROR &&
				l.message.includes("picked second or non-existing kit (4) of same class (6)"),
		),
		`rule 12: the refusal is logged too — got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("GUIREC.py:1300–1310 — a new class is allowed when it is a current kit's favourite", () => {
	installTables();
	// the actor is a paladin with the HELM kit (bit 2), whose favourite class id is 5
	const svc = fakeSvc({ stats: { [IE.IE_LEVELPALADIN]: 2, [0]: 0 }, kit: 2 });
	handleSpecFlagExclusion(svc, svc.pc, 5, 0);
	assert.equal(svc.writes.length, 0, "fighter is HELM's favourite — no exclusion");

	// 0x8000 is a *kit id*, not a class index: it never matches lucls, but picking that kit
	// id is a match (:1308–1310)
	const ilmarter = fakeSvc({ stats: { [IE.IE_LEVELPALADIN]: 2, [0]: 0 }, kit: 1 });
	handleSpecFlagExclusion(ilmarter, ilmarter.pc, classIdOf("WIZARD"), 0);
	assert.deepEqual(
		ilmarter.writes,
		[[IE.IE_SPECFLAGS, IE.SPECF_PALADINOFF]],
		"0x8000 is not a class index, so a new class still excludes",
	);
	const picksTheMarker = fakeSvc({ stats: { [IE.IE_LEVELPALADIN]: 2, [0]: 0 }, kit: 1 });
	handleSpecFlagExclusion(picksTheMarker, picksTheMarker.pc, classIdOf("WIZARD"), 0x8000);
	assert.equal(picksTheMarker.writes.length, 0, "picking kit 0x8000 matches :1308");

	// nothing matches → the flag goes on
	const blocked = fakeSvc({ stats: { [IE.IE_LEVELPALADIN]: 2, [0]: 0 }, kit: 2 });
	handleSpecFlagExclusion(blocked, blocked.pc, classIdOf("WIZARD"), 0);
	assert.deepEqual(blocked.writes, [[IE.IE_SPECFLAGS, IE.SPECF_PALADINOFF]]);
});

/* ----------------------------------------------------------- OpenLUKitWindow */

test("GUIREC.py:1326–1338 — a class with no kit rows goes straight on to LUNextPress", () => {
	installTables();
	const lu = win();
	const svc = fakeSvc({
		stats: { [IE.IE_XP]: 5000, [IE.IE_CLASSLEVELSUM]: 2 },
		windows: { "GUIREC:54": lu },
	});
	openLevelUpWindow(svc);
	svc.SetVar("LUClass", classRow("FIGHTER")); // FIGHTER has no kit rows in this fixture
	const lines = captureLogs(() => openLUKitWindow(svc));
	assert.equal(svc.modal, 0, "no kit window was shown");
	assert.equal(lu.closed, 1, "the class frame closed (LUNextPress)");
	assert.equal(svc.varMap.get("LevelDiff"), 2, ":1410 the level difference is published");
	// levelSum 2 with LevelDiff 2 → rankDiff 1, so the ability window is the chain's next step;
	// this stub has no window 7 and the miss is reported (rule 12)
	assert.ok(
		lines.some((l) => l.message.includes("OpenAbilitiesWindow: the GUIREC:7 window is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("GUIREC.py:1340–1391 — the kit window shows the class's own kits and locks the rest", () => {
	installTables();
	const lu = win();
	const kitWin = win();
	const svc = fakeSvc({
		stats: { [IE.IE_XP]: 5000, [IE.IE_CLASSLEVELSUM]: 2 },
		windows: { "GUIREC:54": lu, "GUIREC:6": kitWin },
	});
	openLevelUpWindow(svc);
	svc.SetVar("LUClass", classRow("PALADIN")); // three kits: ILMATER, HELM, MYSTRA
	openLUKitWindow(svc);

	assert.equal(kitWin.getControl(0x10000000).text, "Choose a kit", ":1351 strref 9894");
	const next = kitWin.getControl(0);
	assert.equal(next.text, "Next", ":1355");
	assert.equal(next.state, ButtonState.DISABLED, ":1357");
	assert.equal(next.defaulted, true, ":1358");
	assert.equal(kitWin.getControl(12).removed, true, ":1360 DeleteControl(12)");
	assert.equal(kitWin.getControl(13).text, "", ":1364 the description starts empty");
	assert.equal(kitWin.proxy, kitWin.getControl(13), ":1365 SetEventProxy");
	assert.equal(svc.varMap.get("LUKit"), null, ":1371 no kit chosen yet");
	assert.equal(svc.modal, 0, ":1391 MODAL_SHADOW_NONE");

	// the first three rows are this class's kits: enabled, titled, radio, pressable
	for (let i = 0; i < 3; i++) {
		const button = kitWin.getControl(i + 2);
		assert.equal(button.state, ButtonState.ENABLED, `kit button ${i} enabled`);
		assert.equal(button.text, `str${700 + i}`, `kit button ${i} carries its LOWER strref`);
		assert.deepEqual(button.assoc, ["LUKit", i], `:1387`);
		assert.equal(button.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, ":1389");
		assert.equal(typeof button.actions.get("press"), "function", ":1388");
	}
	// the next rows belong to other classes (and then the primaries): disabled, no title
	assert.equal(kitWin.getControl(5).state, ButtonState.DISABLED, "OLDORDER belongs to MONK");
	assert.equal(kitWin.getControl(5).text, undefined, "a foreign kit keeps its authored text");
	assert.equal(
		kitWin.getControl(8).state,
		ButtonState.DISABLED,
		"a primary class row is not a kit",
	);
});

test("GUIREC.py:1393–1412 — a kit press shows its description and stores the kit twice", () => {
	installTables();
	const lu = win();
	const kitWin = win();
	const svc = fakeSvc({
		stats: { [IE.IE_XP]: 5000, [IE.IE_CLASSLEVELSUM]: 2 },
		windows: { "GUIREC:54": lu, "GUIREC:6": kitWin },
	});
	openLevelUpWindow(svc);
	svc.SetVar("LUClass", classRow("PALADIN"));
	openLUKitWindow(svc);

	svc.SetVar("LUKit", 1); // HELM
	lukitPress(svc);
	assert.equal(kitWin.getControl(0).state, ButtonState.ENABLED, ":1395–1396 Next enabled");
	assert.equal(kitWin.getControl(13).text, "str750", ":1407 DESCSTR of HELM");
	// HELM's CLASSID is 2 → LUKit becomes 2, and the class it was picked for is remembered
	assert.equal(svc.varMap.get("LUKit"), 2, ":1410 the kit value replaces the index");
	assert.equal(svc.varMap.get("LUKitJustSet"), classIdOf("PALADIN"), ":1411 the class id");
});

/* --------------------------------------------------------------- LUNextPress */

test("GUIREC.py:1414–1428 — a just-picked kit is added to IE_KIT and the flag is cleared", () => {
	installTables();
	const lu = win();
	const kitWin = win();
	const stats = { [IE.IE_XP]: 5000, [IE.IE_CLASSLEVELSUM]: 2 };
	const svc = fakeSvc({ stats, kit: 1, windows: { "GUIREC:54": lu, "GUIREC:6": kitWin } });
	openLevelUpWindow(svc);
	svc.SetVar("LUClass", classRow("PALADIN"));
	svc.SetVar("LUKitJustSet", classIdOf("PALADIN"));
	svc.SetVar("LUKit", 2); // HELM
	resetAbilityState();
	const lines = captureLogs(() => lunetPress(svc));

	assert.ok(
		svc.writes.some(([stat, value]) => stat === IE.IE_KIT && value === (1 | 2)),
		`the old kit bits survive: ${JSON.stringify(svc.writes)}`,
	);
	assert.equal(svc.varMap.get("LUKitJustSet"), 0, ":1421 the marker is consumed");
	assert.equal(svc.varMap.get("LevelDiff"), 2, ":1410 published before the chain");
	// rankDiff 2//4=0, (2+2)//4=1 → the ability window opens with one point to spend
	assert.equal(getAbilityState().pointsLeft, 1, ":1427 the ability point reaches its window");
	assert.ok(
		lines.some((l) => l.message.includes("GUIREC:7 window is missing")),
		`the stub has no window 7, and the miss is reported — got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("GUIREC.py:1424–1428 — without an ability point the chain continues in the enemy window", () => {
	installTables();
	const svc = fakeSvc({ stats: { [IE.IE_XP]: 5000, [IE.IE_CLASSLEVELSUM]: 0 } });
	// levelSum 0, LevelDiff 2 → 2//4 - 0 = 0 → the enemy window
	openLevelUpWindow(svc);
	svc.SetVar("LUClass", classRow("FIGHTER"));
	const lines = captureLogs(() => lunetPress(svc));
	// :1429 `import Enemy; Enemy.OpenEnemyWindow ()` — the ported picker runs and, at fighter level
	// 0, takes its own "every 5th level" skip into iwd2/Skills (wave-17 S6-02: this used to be a
	// "not ported yet" log with the chain dropping there).
	assert.ok(
		lines.some((l) =>
			l.message.includes("Skipping Racial enemies: iwd2 gives them every 5th level!"),
		),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.ok(
		!lines.some((l) => l.message.includes("not ported")),
		"no refusal is left on this path",
	);
});
