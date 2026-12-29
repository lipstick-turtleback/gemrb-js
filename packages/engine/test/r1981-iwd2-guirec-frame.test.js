// SPDX-License-Identifier: GPL-2.0-or-later
// r1981 — iwd2/GUIREC.py, slice 3: the record frame itself (UpdateRecordsWindow) and the two
// rows every page shows (DisplayCommon).

import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlType } from "../src/core/GUI/Control.js";
import { COLOR_TYPE } from "../src/core/GUI/TextArea.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	displayCommon,
	getRecordsTextArea,
	initRecordsWindow,
	updateRecordsWindow,
} from "../src/GUIScripts/iwd2/GUIREC.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

/* -------------------------------------------------------------------- stubs */

const SCORE_CONTROLS = [0x1000002f, 0x10000009, 0x1000000a, 0x1000000b, 0x1000000c, 0x1000000d];
const BONUS_CONTROLS = [0x10000035, 0x10000036, 0x10000037, 0x10000038, 0x10000039, 0x1000003a];
const OTHER_CONTROLS = [
	0x1000000e, 0x1000000f, 0x10000028, 0x10000029, 0x1000002a, 1, 2, 36, 37, 45, 50, 59, 60, 61, 62,
	63,
];

function control(id) {
	return {
		id,
		ControlType: id >= 0x10000000 ? ControlType.LABEL : ControlType.BUTTON,
		text: null,
		color: null,
		picture: undefined,
		state: undefined,
		flags: 0,
		actions: new Map(),
		setText(t) {
			this.text = t;
		},
		setColor(c, type) {
			this.color = [c, type];
		},
		// a label has these, and no setColor (Label.h:49)
		setColors(text) {
			this.color = text;
		},
		setPicture(p) {
			this.picture = p;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(v, op) {
			this.flags = op ? (this.flags | v) >>> 0 : v;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		bindDictVariable() {},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		appendText(v) {
			this.text = `${this.text ?? ""}${v}`;
		},
	};
}

function recordWindow() {
	const controls = new Map();
	for (const id of [...OTHER_CONTROLS, ...SCORE_CONTROLS, ...BONUS_CONTROLS]) {
		controls.set(id, control(id));
	}
	return {
		controls,
		proxy: undefined,
		disabled: null,
		getControl: (id) => controls.get(id) ?? null,
		setEventProxy(p) {
			this.proxy = p;
		},
		setDisabled(v) {
			this.disabled = v;
		},
	};
}

function actor(stats = {}) {
	return {
		stats,
		getStat: (id) => stats[id] ?? 0,
		getBase: (id) => stats[id] ?? 0,
	};
}

/** The facade: the upstream-named bindings are spied so the call law is what is pinned. */
function spySvc({ pc = null, vars = {}, tables = {} } = {}) {
	const calls = [];
	const varMap = new Map(Object.entries(vars));
	const svc = {
		// the real binding (GUIScript.cpp:1379–1395), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		calls,
		varMap,
		tables,
		strings: new Map(),
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, v) => varMap.set(name, v),
		GetString: (ref) => `str${ref}`,
		getString: (ref) => `str${ref}`,
		LoadTable: (name) => tables[name] ?? null,
		loadTable: (name) => tables[name] ?? null,
		GameGetSelectedPCSingle: () => pc,
		getPlayerStat: (who, stat, base = 0) =>
			base ? (who?.getBase?.(stat) ?? 0) : (who?.getStat?.(stat) ?? 0),
		GetPlayerName: (who, which) => {
			calls.push(["GetPlayerName", which]);
			return "Hero";
		},
		GetPlayerPortrait: () => ({ Sprite: { resref: "PORTRAIT" } }),
		Control_SetText: (ctrl, v) => {
			calls.push(["Control_SetText", ctrl?.id, v]);
			ctrl?.setText?.(String(v));
		},
		Control_SetColor: (ctrl, color, type) => {
			calls.push(["Control_SetColor", ctrl?.id, type]);
			ctrl?.setColor?.(color, type);
		},
		Button_SetState: (ctrl, state) => {
			calls.push(["Button_SetState", ctrl?.id, state]);
			ctrl?.setState?.(state);
		},
		Button_SetPicture: (ctrl, pic) => {
			calls.push(["Button_SetPicture", ctrl?.id, pic]);
			ctrl?.setPicture?.(pic);
		},
		View_SetTooltip: (ctrl, ref) => calls.push(["View_SetTooltip", ctrl?.id, ref]),
		View_SetEventProxy: (view, proxy) => {
			calls.push(["View_SetEventProxy", proxy?.id]);
			view?.setEventProxy?.(proxy);
		},
		View_SetFlags: (ctrl, flags, op) => ctrl?.setFlags?.(flags, op),
		Control_SetVarAssoc: (ctrl, name, value) => {
			if (ctrl) ctrl.assoc = [name, value];
		},
		Control_SetAction: () => {},
	};
	return svc;
}

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

/** The common tables GetECL/GetActorRaceTitle read; `overrides` stands in for the 2DAs. */
function installTables(overrides = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => overrides[name] ?? null,
	});
	return overrides;
}

/* -------------------------------------------------------------------- tests */

test("r1981 UpdateRecordsWindow fills the frame from the selected PC (GUIREC.py:909–926)", () => {
	const pc = actor({
		[IE.IE_ARMORCLASS]: 7,
		[IE.IE_HITPOINTS]: 33,
		[IE.IE_MAXHITPOINTS]: 40,
	});
	const svc = spySvc({ pc, vars: { SelectWindow: 4 } });
	const win = recordWindow();
	initRecordsWindow(svc, win);
	svc.calls.length = 0; // the furniture's own tooltips are r1980's
	updateRecordsWindow(svc, win);

	assert.equal(win.getControl(0x1000000e).text, "Hero", ":915 the name");
	assert.deepEqual(win.getControl(2).picture, { resref: "PORTRAIT" }, ":919 the portrait sprite");
	assert.equal(win.getControl(0x10000028).text, "7", ":922 AC");
	assert.equal(win.getControl(0x10000029).text, "33", ":924 hit points");
	assert.equal(win.getControl(0x1000002a).text, "40", ":926 max hit points");
	// the three tooltips are the upstream strrefs (:923, :925, :926)
	const tooltips = svc.calls.filter((c) => c[0] === "View_SetTooltip").map((c) => [c[1], c[2]]);
	assert.deepEqual(tooltips, [
		[0x10000028, 17183],
		[0x10000029, 17184],
		[0x1000002a, 17378],
	]);
});

test("r1981 the level-up button waits for the next level's xp (GUIREC.py:928–934)", () => {
	// xplevel is classes x levels: row 4's width is the level count, and column n is level n
	const row4 = {};
	for (let col = 1; col <= 20; col++) row4[col] = col * 1000;
	const xplevel = {
		getRowCount: () => 20,
		getColumnCount: () => 20,
		getRowIndex: () => 4,
		getColumnIndex: (name) => Number(name),
		getRowName: (i) => String(i),
		queryField: (row, col) => row4[col] ?? "",
	};
	installTables({ xplevel });

	const ready = spySvc({
		pc: actor({ [IE.IE_CLASSLEVELSUM]: 3, [IE.IE_XP]: 5000 }),
		vars: { SelectWindow: 4 },
	});
	updateRecordsWindow(ready, recordWindow());
	assert.equal(
		ready.calls.find((c) => c[0] === "Button_SetState" && c[1] === 37)[2],
		ButtonState.ENABLED,
		":931 3000 xp needed, 5000 held",
	);

	const notYet = spySvc({
		pc: actor({ [IE.IE_CLASSLEVELSUM]: 3, [IE.IE_XP]: 100 }),
		vars: { SelectWindow: 4 },
	});
	updateRecordsWindow(notYet, recordWindow());
	assert.equal(
		notYet.calls.find((c) => c[0] === "Button_SetState" && c[1] === 37)[2],
		ButtonState.DISABLED,
		":933 not enough xp yet",
	);
	resetCommonTables();
});

test("r1981 the six scores carry their difference and their bonus (GUIREC.py:936–1016)", () => {
	const pc = actor({
		[IE.IE_STR]: 18,
		[IE.IE_DEX]: 12,
		[IE.IE_CON]: 10,
		[IE.IE_INT]: 9,
		[IE.IE_WIS]: 14,
		[IE.IE_CHR]: 6,
	});
	const svc = spySvc({ pc, vars: { SelectWindow: 4 } });
	const win = recordWindow();
	updateRecordsWindow(svc, win);

	const scores = SCORE_CONTROLS.map((id) => win.getControl(id).text);
	assert.deepEqual(scores, ["18", "12", "10", "9", "14", "6"], ":950–1016 the six scores");
	for (const id of SCORE_CONTROLS) {
		assert.ok(win.getControl(id).color, `control ${id} is coloured by ColorDiff2`);
	}
	// the bonuses are GetAbilityBonus's signed values
	const bonuses = BONUS_CONTROLS.map((id) => win.getControl(id).text);
	assert.equal(bonuses.length, 6);
	for (const text of bonuses) assert.match(text, /^[+-]\d+$/, "PlusMinusStat gives a sign");
});

test("r1981 the text area is emptied, coloured and proxied (GUIREC.py:1018–1021)", () => {
	const svc = spySvc({ pc: actor(), vars: { SelectWindow: 4 } });
	const win = recordWindow();
	updateRecordsWindow(svc, win);
	const area = win.getControl(45);
	assert.equal(area.text, "", ':1019 SetText("")');
	assert.equal(area.color?.[1], COLOR_TYPE.INITIALS, ":1020 SetColor(..., TA_COLOR_INITIALS)");
	assert.equal(win.proxy, area, ":1021 SetEventProxy(RecordsTextArea)");
	assert.equal(getRecordsTextArea(), area, "and it becomes the module's text area");
});

test("r1981 SelectWindow chooses the page, and the unported ones name themselves (GUIREC.py:1027–1036)", () => {
	// 4 is the misc page, which is ported: it appends the favourites heading
	installTables();
	const misc = spySvc({ pc: actor(), vars: { SelectWindow: 4 } });
	misc.GetPCStats = () => ({
		FavouriteSpell: 1,
		FavouriteWeapon: 2,
		KillsTotalXP: 1,
		KillsTotalCount: 1,
	});
	misc.GetPartySize = () => 1;
	const miscWin = recordWindow();
	updateRecordsWindow(misc, miscWin);
	assert.match(miscWin.getControl(45).text, /str40320/, ":1034 → DisplayMisc");

	// 1 is the general page (r1982): it paints, and its first row is the level header
	installTables();
	const general = spySvc({ pc: actor(), vars: { SelectWindow: 1 } });
	const generalWin = recordWindow();
	updateRecordsWindow(general, generalWin);
	assert.match(generalWin.getControl(45).text, /str40308/, ":1030 → DisplayGeneral");

	// 2 is the weapons page (r1983): it paints from the combat report
	const weapons = spySvc({ pc: actor(), vars: { SelectWindow: 2 } });
	// a report-less hand still prints the AC heading and the saving throws
	weapons.GetCombatDetails = () => ({});
	weapons.IsDualWielding = () => false;
	const weaponsWin = recordWindow();
	updateRecordsWindow(weapons, weaponsWin);
	assert.match(weaponsWin.getControl(45).text, /str9457/, ":1032 → DisplayWeapons");

	// 3 is the skills page (r1984): with no table stubs it reports which table is missing
	// instead of claiming the page is unported (rule 12)
	const skills = spySvc({ pc: actor(), vars: { SelectWindow: 3 } });
	const lines = captureLogs(() => updateRecordsWindow(skills, recordWindow()));
	const messages = lines.map((l) => l.message);
	assert.equal(
		messages.filter((m) => m.includes("not ported yet")).length,
		0,
		"no page of the record is unported any more",
	);
	assert.ok(
		messages.some((m) => m.includes("DisplaySkills: skills is missing")),
		`page 3 paints from its tables — got ${JSON.stringify(messages)}`,
	);
});

test("r1981 DisplayCommon writes the race title and gates the export button (GUIREC.py:235–246)", () => {
	installTables();
	const svc = spySvc({ pc: actor({ [IE.IE_MC_FLAGS]: IE.MC_EXPORTABLE }) });
	const win = recordWindow();
	initRecordsWindow(svc, win);
	displayCommon(svc, actor({ [IE.IE_MC_FLAGS]: IE.MC_EXPORTABLE }));
	assert.equal(win.getControl(36).state, ButtonState.ENABLED, ":243 exportable");

	displayCommon(svc, actor({}));
	assert.equal(win.getControl(36).state, ButtonState.DISABLED, ":245 not exportable");
	assert.equal(typeof win.getControl(0x1000000f).text, "string", ":238–239 the race title");
});
