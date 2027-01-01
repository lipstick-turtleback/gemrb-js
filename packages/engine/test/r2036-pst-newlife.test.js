// SPDX-License-Identifier: GPL-2.0-or-later
// r2036 — PST's character generation page (`GUIScripts/pst/NewLife.py`).
//
// One page serves two jobs: chargen (21 points over six stats, floor 9, ceiling 18 with the
// 18/xx STR ladder) and TNO's level-up (`Type` set: pool = the level difference, limits 25,
// Cancel disabled and Accept blocked while points remain). Accept writes `hpinit`'s HP cell
// into both hit-point stats and hands over to `FillPlayerInfo`/`EnterGame`.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import * as PstNewLife from "../src/GUIScripts/pst/NewLife.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const {
	acceptPress,
	cancelPress,
	chaPress,
	conPress,
	decreasePress,
	dexPress,
	getAcPoints,
	getHpPoints,
	getLevelUp,
	getNewLifeWindow,
	getStatLabels,
	getStatLimit,
	getStatLowerLimit,
	getTotPoints,
	increasePress,
	intPress,
	onLoad,
	openLUStatsWindow,
	pyFormat,
	resetPstNewLife,
	strPress,
	wisPress,
} = PstNewLife;

/* ------------------------------------------------------------------ harness --- */

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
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

function makeControl(id) {
	return {
		id,
		flags: 0,
		state: undefined,
		text: null,
		binds: [],
		hotkeys: [],
		actions: new Map(),
		appended: [],
		picture: undefined,
		focused: false,
		setAction(action, handler) {
			this.actions.set(action, handler);
		},
		setFlags(flag, op) {
			if (op === BitOp.SET) this.flags = flag;
			else if (op === BitOp.OR) this.flags |= flag;
		},
		setState(state) {
			this.state = state;
		},
		setText(t) {
			this.text = t;
		},
		appendText(t) {
			this.appended.push(t);
			this.text = (this.text ?? "") + t;
		},
		setPicture(pic) {
			this.picture = pic;
		},
		setImage(which, pic) {
			this.images ??= {};
			this.images[which] = pic;
		},
		bindDictVariable(name, value) {
			this.binds.push({ name, value });
		},
		setActionInterval(ms) {
			this.interval = ms;
		},
		setHotKey(key, mod, global) {
			this.hotkeys.push({ key, mod, global });
		},
		makeDefault() {
			this.setHotKey(0x0d, 0, false);
		},
		focus() {
			this.focused = true;
		},
	};
}

function makeWindow(name) {
	const controls = new Map();
	return {
		name,
		controls,
		closed: false,
		setEventProxy() {},
		displayModal(shadow) {
			this.modal = shadow;
		},
		close() {
			this.closed = true;
		},
		focus() {
			this.focused = true;
		},
		getControl(cid) {
			if (!controls.has(cid)) controls.set(cid, makeControl(cid));
			return controls.get(cid);
		},
	};
}

/** The chargen actor: a stat map behind the two calls the seams make. */
function makeActor(stats = {}) {
	const values = new Map(Object.entries(stats));
	const actor = {
		AC: { SetNatural() {} },
		ToHit: { SetBase() {} },
		getStat: (stat) => values.get(String(stat)) ?? 0,
		getBase: (stat) => values.get(String(stat)) ?? 0,
		setBase: (stat, value) => values.set(String(stat), value),
		setBaseNoPCF: (stat, value) => values.set(String(stat), value),
		createDerivedStats() {},
		values,
	};
	return actor;
}

const C = IE; // IE_* constants

function scene({ actor = makeActor(), pc = null, tables = {} } = {}) {
	const log = { created: [], filled: 0, entered: 0 };
	const windows = new Map();
	const loaded = [];
	const svc = {
		gameType: "pst",
		log,
		getPlayer: (slot) => (slot === 1 ? actor : null),
		getVar: () => null,
		setVar: () => {},
		getString: (ref) => `S${ref}`,
		getImage: (ref) => (ref ? { ref, Frame: { x: 0, y: 0, w: 2, h: 2 } } : null),
		hasFeature: () => false,
		createPlayer: (ref, slot) => log.created.push([ref, slot]),
		fillPlayerInfo: () => {
			log.filled++;
		},
		enterGame: () => {
			log.entered++;
		},
		game: { getSelectedPCSingle: () => pc },
		loadTable: (name) => tables[name] ?? null,
		loadWindow: (id, pack) => {
			if (pack !== "GUICG") return null;
			loaded.push([pack, id]);
			const win = makeWindow(`${pack}:${id}`);
			windows.set(id, win);
			return win;
		},
		windows,
		loaded,
	};
	svc.gs = { getString: svc.getString, gameData: null };
	return svc;
}

/** A 2DA stand-in whose cells answer `queryField(row, col)`. */
function table(cells = {}) {
	const key = (row, col) => `${row}/${col}`;
	// 2DA indices are numbers: a string row is looked up, a column name maps to its index.
	const index = (value) => (Number.isNaN(Number(value)) ? Number.MAX_SAFE_INTEGER : Number(value));
	return {
		getRowIndex: index,
		getColumnIndex: (col) => (col === "HP" ? 1 : index(col)),
		getValue: (row, col) => cells[key(row, col)] ?? 0,
		queryField: (row, col) => cells[key(row, col)] ?? 0,
	};
}

/** CommonTables once per process: only StrMod/StrModEx matter to this page. */
function loadFakeCommonTables() {
	resetCommonTables();
	loadCommonTables({
		gameType: "pst",
		hasResource: () => true,
		loadTable: (name) => {
			if (name === "strmod") {
				return table({
					"17/0": 1,
					"17/1": 1,
					"18/0": 1,
					"18/1": 2,
					"19/0": 3,
					"19/1": 7,
				});
			}
			if (name === "strmodex") return table({ "30/0": 1, "30/1": 2, "100/0": 3, "100/1": 6 });
			return table();
		},
	});
}

/* ----------------------------------------------------------------- registry --- */

test("pst/NewLife is registered as PST's chargen page", () => {
	const pst = resolveGuiScriptModule("pst", "NewLife");
	assert.equal(pst, PstNewLife);
});

/* --------------------------------------------------------------- pyFormat --- */

test("pyFormat fills Python's {} / {n} slots and honours the brace escapes", () => {
	assert.equal(pyFormat("+{} to hit", 2), "+2 to hit", "auto-numbered");
	assert.equal(pyFormat("{0} and {1}", 1, 2), "1 and 2", "explicit indices");
	assert.equal(pyFormat("{{}}", 5), "{}", "escaped braces");
	assert.equal(pyFormat(null, 1), "", "a missing string formats to nothing");
});

/* ------------------------------------------------------------------ chargen --- */

test("chargen: charbase, 21 points, stats at 9, the full frame (:39–152)", () => {
	resetPstNewLife();
	const svc = scene();
	const win = openLUStatsWindow(svc, 0);

	assert.deepEqual(svc.log.created, [["charbase", 1]], ":58 CreatePlayer('charbase', 1)");
	assert.equal(getLevelUp(), 0);
	assert.equal(getTotPoints(), 21, ":73 the pool");
	for (const stat of [C.IE_STR, C.IE_INT, C.IE_WIS, C.IE_DEX, C.IE_CON, C.IE_CHR])
		assert.equal(svc.getPlayer(1).getStat(stat), 9, ":72–73 every stat starts at 9");
	assert.deepEqual(getStatLimit(), [18, 18, 18, 18, 18, 18], ":25 the chargen ceiling");
	assert.deepEqual(getStatLowerLimit(), [9, 9, 9, 9, 9, 9], ":26 the floor");

	assert.equal(win.getControl(0).text, "S4192", ":152 Accept");
	assert.deepEqual(win.getControl(0).hotkeys[0], { key: 0x0d, mod: 0, global: false });
	assert.equal(win.getControl(1).text, "S4196", ":157 Cancel");
	assert.equal(win.getControl(0x10000023).text, "S1899", ":131 the chargen title");
	assert.equal(win.getControl(0x10000021).text, "S254", ":143 the total points caption");
	assert.equal(win.getControl(23).text, "S18495", ":136 the description area");
	assert.equal(win.getControl(35).state, ButtonState.LOCKED, ":146 the photo is locked");
	assert.equal(win.getControl(35).picture?.ref, "STPNOC", ":149");
	assert.equal(win.getControl(35).flags, ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE);
	assert.equal(win.focused, true, ":164 Focus()");

	// :80–84 — the six stat buttons are picture-less hover sources.
	for (let i = 0; i < 6; i++) {
		assert.equal(win.getControl(2 + i).flags, ButtonFlags.NO_IMAGE);
		assert.ok(win.getControl(2 + i).actions.get(ControlAction.HoverBegin));
	}
	// :113–127 — six +/- pairs, bound to Pressed and repeating at 200 ms.
	for (let i = 0; i < 6; i++) {
		const plus = win.getControl(11 + 2 * i);
		const minus = win.getControl(12 + 2 * i);
		assert.deepEqual(plus.binds, [{ name: "Pressed", value: i }], ":120");
		assert.deepEqual(minus.binds, [{ name: "Pressed", value: i }], ":127");
		assert.equal(plus.interval, 200, ":118 SetActionInterval(200)");
		assert.equal(minus.interval, 200);
	}
	// :86–111 — the three radio labels are locked and clear their sprites.
	assert.equal(win.getControl(8).flags, ButtonFlags.RADIOBUTTON);
	assert.equal(win.getControl(8).state, ButtonState.LOCKED);
	assert.equal(win.getControl(9).text, "S5026");
	assert.equal(win.getControl(10).text, "S5027");
});

test("chargen labels: AC 10 and HP 20 on a 9/9/9 character (:154–186)", () => {
	resetPstNewLife();
	const svc = scene();
	openLUStatsWindow(svc, 0);

	assert.equal(getStatLabels()[0].text, "9", ":172 the STR label");
	assert.equal(getAcPoints(), 10, ":183–186 no DEX bonus at 9");
	assert.equal(getHpPoints(), 20, ":191–197 20 + (9-9)*2");
	assert.equal(getNewLifeWindow().getControl(0x1000001e).text, "10", ":199 AC label");
	assert.equal(getNewLifeWindow().getControl(0x1000001f).text, "20", ":200 HP label");
	assert.equal(getNewLifeWindow().getControl(0x10000020).text, "21", ":179 the pool");
});

test("labels: 18/xx prints as 18/45 or 18/00, and DEX/CON move AC and HP (:154–186)", () => {
	resetPstNewLife();
	const actor = makeActor({
		[C.IE_STR]: 18,
		[C.IE_STREXTRA]: 100,
		[C.IE_DEX]: 18,
		[C.IE_CON]: 16,
	});
	const svc = scene({ actor });
	openLUStatsWindow(svc, 0); // chargen resets every stat to 9 (:66–69)
	actor.values.set(String(C.IE_STR), 18);
	actor.values.set(String(C.IE_STREXTRA), 100);
	actor.values.set(String(C.IE_DEX), 18);
	actor.values.set(String(C.IE_CON), 16);
	PstNewLife.updateLabels(svc);
	assert.equal(getStatLabels()[0].text, "18/00", ":175 the 100 case prints 00");
	assert.equal(getAcPoints(), 6, ":183–186 10 - (18-14)");
	assert.equal(getHpPoints(), 36, ":191–197 20 + (16-9)*2 + (16-14)");

	actor.values.set(String(C.IE_STREXTRA), 45);
	PstNewLife.updateLabels(svc);
	assert.equal(getStatLabels()[0].text, "18/45", ":175 the plain pair");

	actor.values.set(String(C.IE_STREXTRA), 0);
	PstNewLife.updateLabels(svc);
	assert.equal(getStatLabels()[0].text, "18", ":172 18/0 prints the bare number");
});

/* ----------------------------------------------------------------- level up --- */

test("level-up only opens for TNO and takes the level difference as the pool (:46–69)", () => {
	resetPstNewLife();
	const other = scene({ pc: { getStat: () => 3 } });
	assert.equal(openLUStatsWindow(other, 1, 2), null, ":53–55 not TNO → no page");
	assert.deepEqual(other.loaded, [], "and the pack is never loaded");

	resetPstNewLife();
	const tno = scene({
		pc: { getStat: () => 2 },
		actor: makeActor({ [C.IE_STR]: 12, [C.IE_CON]: 14 }),
	});
	const win = openLUStatsWindow(tno, 1, 2);
	assert.ok(win, "TNO with a level difference opens the page");
	assert.equal(getLevelUp(), 1);
	assert.equal(getTotPoints(), 2, ":68 the pool is the level difference");
	assert.deepEqual(getStatLimit(), [25, 25, 25, 25, 25, 25], ":69 the level-up ceiling");
	assert.deepEqual(
		getStatLowerLimit(),
		[12, 0, 0, 0, 14, 0],
		":65–67 current stats are the floors",
	);
	assert.equal(win.getControl(1).state, ButtonState.DISABLED, ":159–160 Cancel is disabled");
	assert.equal(win.getControl(0x10000023).text, "S19356", ":130 the level-up title");
	assert.deepEqual(tno.log.created, [], "no new character on the level-up page");
});

/* ------------------------------------------------------------------- accept --- */

test("Accept with points left asks first in GUICG 1 (:190–204)", () => {
	resetPstNewLife();
	const svc = scene();
	const win = openLUStatsWindow(svc, 0);
	win.getControl(0).actions.get(ControlAction.Click)();
	const quit = svc.windows.get(1);
	assert.equal(quit.getControl(0).text, "S46782", ":195 the question");
	assert.equal(quit.getControl(1).state, ButtonState.DISABLED, ":199–202 the middle button");
	assert.equal(quit.getControl(2).text, "S46783", ":203");
	assert.equal(quit.modal, ModalShadow.Gray, ":205");
	assert.equal(svc.log.entered, 0, "nothing is saved or entered");
	quit.getControl(2).actions.get(ControlAction.Click)();
	assert.equal(quit.closed, true);
});

test("Accept on the level-up page just closes it (:206–209)", () => {
	resetPstNewLife();
	const svc = scene({ pc: { getStat: () => 2 } });
	const win = openLUStatsWindow(svc, 1, 1);
	PstNewLife.acceptPress(svc); // totPoints 1 → still asks
	assert.ok(svc.windows.get(1), "the pool is not spent yet");

	// Spend the last point and accept: the page closes, nothing is written.
	win.getControl(11).actions.get(ControlAction.Click)(); // +1 STR rows
	assert.equal(getTotPoints(), 0);
	PstNewLife.acceptPress(svc);
	assert.equal(win.closed, true, ":210 NewLifeWindow.Close()");
	assert.equal(svc.log.entered, 0);
});

test("Accept on chargen writes hpinit's HP into both stats, then fills and enters (:211–221)", () => {
	resetPstNewLife();
	const actor = makeActor({ [C.IE_STR]: 9, [C.IE_CON]: 14 });
	const svc = scene({ actor, tables: { hpinit: table({ "14/1": 12 }), abcomm: table() } });
	openLUStatsWindow(svc, 0);

	// Spend the whole pool over the six rows, then accept.
	let row = 0;
	svc.getVar = () => row;
	for (let i = 0; i < 21; i++) {
		row = i % 6;
		increasePress(svc);
	}
	assert.equal(getTotPoints(), 0, "the pool is drained");
	actor.values.set(String(C.IE_CON), 14); // the row hpinit is keyed by

	acceptPress(svc);
	assert.equal(actor.getStat(C.IE_MAXHITPOINTS), 12, ":220 hpinit's cell");
	assert.equal(actor.getStat(C.IE_HITPOINTS), 112, ":221 x + 100");
	assert.equal(svc.log.filled, 1, ":223 FillPlayerInfo(1)");
	assert.equal(svc.log.entered, 1, ":225 EnterGame()");
});

/* --------------------------------------------------------------- cancel/desc --- */

test("Cancel asks before throwing the character away (:224–246)", () => {
	resetPstNewLife();
	const svc = scene();
	const win = openLUStatsWindow(svc, 0);
	win.getControl(1).actions.get(ControlAction.Click)();
	const quit = svc.windows.get(1);
	assert.equal(quit.getControl(0).text, "S19406", ":232");
	assert.equal(quit.getControl(1).text, "S23787", ":242 Yes");
	assert.equal(quit.getControl(2).text, "S23789", ":247 No");
	assert.equal(quit.modal, ModalShadow.Gray, ":251");

	quit.getControl(2).actions.get(ControlAction.Click)();
	assert.equal(quit.closed, true, "No closes only the question");
	assert.equal(win.closed, false);

	const again = cancelPress(svc);
	assert.equal(again, undefined);
	svc.windows.get(1).getControl(1).actions.get(ControlAction.Click)();
	assert.equal(svc.windows.get(1).closed, true, "Yes closes the question");
	assert.equal(win.closed, true, "…and the page");
});

test("the stat descriptions append the stat's INI row through pyFormat (:297–329)", () => {
	resetPstNewLife();
	loadFakeCommonTables();
	const actor = makeActor({
		[C.IE_INT]: 18,
		[C.IE_WIS]: 18,
		[C.IE_DEX]: 18,
		[C.IE_CON]: 15,
		[C.IE_CHR]: 18,
	});
	const svc = scene({
		actor,
		tables: {
			abcomm: table({
				"18/1": 300,
				"18/2": 301,
				"18/3": 302,
				"18/4": 303,
				"18/5": 304,
				"15/4": 305,
			}),
			dexmod: table({ "18/2": 4 }),
			hpconbon: table({ "14/1": 3 }),
		},
	});
	openLUStatsWindow(svc, 0);
	// Chargen seeded every stat to 9; put the fixture's values back (:66–69).
	for (const [stat, value] of Object.entries({
		[C.IE_INT]: 18,
		[C.IE_WIS]: 18,
		[C.IE_DEX]: 18,
		[C.IE_CON]: 15,
		[C.IE_CHR]: 18,
	}))
		actor.values.set(String(stat), value);

	intPress(svc);
	assert.equal(getNewLifeWindow().getControl(23).text, "S18488\n\nS300", ":359 the INT row");
	wisPress(svc);
	assert.equal(getNewLifeWindow().getControl(23).text, "S18490\n\nS301");
	dexPress(svc);
	assert.equal(getNewLifeWindow().getControl(23).text, "S18487\n\nS302", ":374 the negated dexmod");
	conPress(svc);
	assert.equal(getNewLifeWindow().getControl(23).text, "S18491\n\nS305", ":383 hpconbon(con - 1)");
	chaPress(svc);
	assert.equal(getNewLifeWindow().getControl(23).text, "S1903\n\nS304");
});

/* ------------------------------------------------------------------- ladder --- */

test("the STR ladder walks 18/xx through 30…100 and 19 (:248–295)", () => {
	resetPstNewLife();
	loadFakeCommonTables();
	const actor = makeActor({ [C.IE_STR]: 18, [C.IE_STREXTRA]: 0, [C.IE_CON]: 9 });
	const svc = scene({ actor, tables: { abcomm: table({ "18/0": 400, "19/0": 401 }) } });
	openLUStatsWindow(svc, 0);
	actor.values.set(String(C.IE_STR), 18);
	actor.values.set(String(C.IE_STREXTRA), 0);

	strPress(svc, 1);
	assert.equal(actor.getStat(C.IE_STREXTRA), 30, ":299 18/0 → 18/30");
	strPress(svc, 1);
	assert.equal(actor.getStat(C.IE_STREXTRA), 60);
	strPress(svc, 1);
	assert.equal(actor.getStat(C.IE_STREXTRA), 90);
	strPress(svc, 1);
	assert.equal(actor.getStat(C.IE_STREXTRA), 99, ":290 99 sits between 90 and 100");
	strPress(svc, 1);
	assert.equal(actor.getStat(C.IE_STREXTRA), 100, "…to 100");
	strPress(svc, 1);
	assert.equal(actor.getStat(C.IE_STR), 19, ":294 18/100 → 19");
	assert.equal(actor.getStat(C.IE_STREXTRA), 0);

	strPress(svc, -1);
	assert.equal(actor.getStat(C.IE_STR), 18, ":280 19 → 18");
	assert.equal(actor.getStat(C.IE_STREXTRA), 100, ":281 …with 100 back");
	strPress(svc, -1);
	assert.equal(actor.getStat(C.IE_STREXTRA), 99, ":286 walks the ladder down");
});

test("the STR description prints strmod/strmodex bonuses (:282–294)", () => {
	resetPstNewLife();
	loadFakeCommonTables();
	const actor = makeActor({ [C.IE_STR]: 18, [C.IE_STREXTRA]: 30 });
	const svc = scene({ actor, tables: { abcomm: table({ "18/0": 500 }) } });
	svc.getString = (ref) => (ref === 500 ? "+{0} to hit, +{1} damage" : `S${ref}`);
	openLUStatsWindow(svc, 0);
	actor.values.set(String(C.IE_STR), 18);
	actor.values.set(String(C.IE_STREXTRA), 30);
	strPress(svc, 0); // just describe
	assert.equal(
		getNewLifeWindow().getControl(23).text,
		"S18489\n\n+2 to hit, +4 damage",
		":317–331 strmod 1/2 plus strmodex 30's 1/2",
	);
});

/* ------------------------------------------------------------ spend/refund --- */

test("Increase spends a point up to the row's limit, Decrease refunds down to the floor (:345–376)", () => {
	resetPstNewLife();
	loadFakeCommonTables();
	const actor = makeActor({ [C.IE_STR]: 9, [C.IE_CON]: 9 });
	const svc = scene({ actor, tables: { abcomm: table() } });
	svc.getVar = (name) => (name === "Pressed" ? 4 : null); // CON row
	openLUStatsWindow(svc, 0);

	increasePress(svc);
	assert.equal(actor.getStat(C.IE_CON), 10, ":451 the stat goes up");
	assert.equal(getTotPoints(), 20, ":449 one point spent");

	decreasePress(svc);
	assert.equal(actor.getStat(C.IE_CON), 9, ":433 back down");
	assert.equal(getTotPoints(), 21, ":431 the point returns");

	// The floor stops the refund (:350–351).
	svc.getVar = () => 0; // STR row at its floor
	decreasePress(svc);
	assert.equal(getTotPoints(), 21, "no refund below the floor");
});
