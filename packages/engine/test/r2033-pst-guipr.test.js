// SPDX-License-Identifier: GPL-2.0-or-later
// r2033 — PST's priest spellbook page (`GUIScripts/pst/GUIPR.py`).
//
// The priest twin of `pst/GUIMG.py`, and just as far from the shared write: the arrows are on
// 0/1 with the global hotkeys, the twelve memorized slots on 2–13 (border + `Memorized`
// binding, re-installed on every redraw), the twenty known buttons on 14–33 whose `SetValue`
// happens in the *draw*, the name in 0x10000027 and the `LEVEL` caption in 0x10000026. The
// page stops at level 5, the info window is GUIPR:4, the unmemorize confirmation GUIPR:6,
// and the page carries the `AdjustWindowVisibility` gate the mage page of PST lacks.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { LabelFlags } from "../src/core/GUI/Label.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { CREKnownSpell, IE_SPELL_TYPE_PRIEST, Spellbook } from "../src/core/Spellbook.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import * as SharedGuiPr from "../src/GUIScripts/GUIPR.js";
import * as PstGuiPr from "../src/GUIScripts/pst/GUIPR.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const {
	initPriestWindow,
	onPriestMemorizeSpell,
	onPriestUnmemorizeSpell,
	openPriestSpellInfoWindow,
	openPriestSpellUnmemorizeWindow,
	openPriestWindow,
	priestNextLevelPress,
	priestPrevLevelPress,
	resetPstPriestWindow,
	togglePriestWindow,
	updatePriestWindow,
} = PstGuiPr;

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
		value: undefined,
		flags: 0,
		text: null,
		tooltip: null,
		actions: new Map(),
		binds: [],
		borders: [],
		hotkeys: [],
		setAction(action, handler) {
			this.actions.set(action, handler);
		},
		setFlags(flag, op) {
			if (op === BitOp.SET) this.flags = flag;
			else if (op === BitOp.OR) this.flags |= flag;
			else if (op === BitOp.NAND) this.flags &= ~flag;
		},
		setValue(v) {
			this.value = v;
		},
		getValue() {
			return this.value;
		},
		setText(t) {
			this.text = t;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		setBorder(index, color, enabled, filled) {
			this.borders.push({ index, color, enabled, filled });
		},
		enableBorder(index, on) {
			this.borders.push({ index, enabled: Boolean(on) });
		},
		bindDictVariable(name, value) {
			this.setValue(value);
			this.binds.push({ name, value });
		},
		setHotKey(key, mod, global) {
			this.hotkeys.push({ key, mod, global });
		},
		makeDefault() {
			this.setHotKey(GEM_KEY.RETURN, 0, false);
		},
		makeEscape() {
			this.setHotKey(GEM_KEY.ESCAPE, 0, false);
		},
		setPicture(pic) {
			this.picture = pic;
		},
		setImage(which, pic) {
			this.images ??= {};
			this.images[which] = pic;
		},
		setEventProxy(proxy) {
			this.eventProxy = proxy;
		},
	};
}

function makeWindow(name, { withControls = true } = {}) {
	const controls = new Map();
	return {
		name,
		controls,
		disabled: null,
		setDisabled(state) {
			this.disabled = state;
		},
		setEventProxy(proxy) {
			this.eventProxy = proxy;
		},
		displayModal(shadow) {
			this.modal = shadow;
		},
		close() {
			this.closed = true;
		},
		focus() {},
		setFlags() {},
		setEventHandler() {},
		assignScriptingRef() {},
		clearScriptingRefs() {},
		hasFocus: () => true,
		getControl(cid) {
			if (!withControls) return null;
			if (!controls.has(cid)) controls.set(cid, makeControl(cid));
			return controls.get(cid);
		},
	};
}

const spell = (resref, name, desc) => ({
	SpellName: name,
	SpellDesc: desc,
	SpellResRef: resref,
	SpellbookIcon: `SPPR${resref.slice(4)}`,
});

const SPELLS = {
	SPPR112: spell("SPPR112", 21200, 21201),
	SPPR113: spell("SPPR113", 21300, 21301),
};

function makeSvc({ pc = null, strings = {} } = {}) {
	const tokens = new Map();
	const loaded = [];
	const getString = (ref) => strings[ref] ?? `S${ref}`;
	const bam = { cycles: [{ FramesCount: 1 }], getFrame: (cycle, frame) => ({ cycle, frame }) };
	return {
		gameType: "pst",
		tokens,
		loaded,
		getString,
		SetToken: (name, value) => tokens.set(name, value),
		loadWindow: (id, pack) => {
			const win = makeWindow(`${pack}:${id}`);
			loaded.push(win);
			return win;
		},
		gs: {
			getString,
			hasFeature: () => false,
			gameData: {
				getSpell: (resref) => SPELLS[String(resref).toUpperCase()] ?? null,
				getFactoryResource: () => bam,
			},
		},
		game: { getSelectedPCSingle: () => pc },
	};
}

/** A priest who knows `known` and has `memorized` prepared at level 0. */
function makePriest(known = [], memorized = [], slots = null) {
	const spellbook = new Spellbook();
	for (const ref of known) spellbook.addKnownSpell(new CREKnownSpell(ref, 0, IE_SPELL_TYPE_PRIEST));
	const sm = spellbook.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 0);
	sm.SlotCountWithBonus = slots ?? Math.max(known.length, memorized.length, 1);
	for (const [ref, flags] of memorized) sm.memorizedSpells.push({ SpellResRef: ref, Flags: flags });
	return {
		spellbook,
		getLongName: () => "Dak'kon",
		getStat: () => 5, // IE_CLASS = CLERIC
		validTarget: () => true,
	};
}

/** CommonTables with a cleric row that can cast and a monk row that cannot. */
function loadFakeTables() {
	resetCommonTables();
	return loadCommonTables({
		hasResource: () => true,
		loadTable: (name) => {
			if (name === "clskills") {
				return {
					queryField: (row, column) => {
						if (column === "DRUIDSPELL" || column === "CLERICSPELL")
							return row === "MONK" ? "*" : "5";
						return row === "MONK" ? "*" : "5";
					},
				};
			}
			if (name === "clastext") {
				return {
					findTableValue: (column, classId) => (column === "CLASSID" ? classId : 0),
					getRowName: (i) => ({ 2: "MONK", 5: "CLERIC" })[i] ?? "FIGHTER",
				};
			}
			return { queryField: () => "0", queryFieldSigned: () => 0, queryFieldUnsigned: () => 0 };
		},
	});
}

/* ----------------------------------------------------------------- registry --- */

test("pst/GUIPR is PST's own page, not the shared priest book", () => {
	const pst = resolveGuiScriptModule("pst", "GUIPR");
	assert.equal(pst, PstGuiPr);
	assert.notEqual(pst.initPriestWindow, SharedGuiPr.initPriestWindow);
});

/* ------------------------------------------------------------ InitPriestWindow --- */

test("InitPriestWindow wires the arrows and the twelve Memorized slots (:20–40)", () => {
	resetPstPriestWindow();
	const svc = makeSvc();
	const win = makeWindow("GUIPR:3");
	initPriestWindow(win, svc);
	assert.equal(PstGuiPr.getPriestSpellWindow(), win, ":22 PriestSpellWindow");

	assert.deepEqual(win.getControl(0).hotkeys, [{ key: GEM_KEY.LEFT, mod: 0, global: true }]);
	assert.deepEqual(win.getControl(1).hotkeys, [{ key: GEM_KEY.RIGHT, mod: 0, global: true }]);
	assert.ok(win.getControl(0).actions.get(ControlAction.Click), ":25 PriestPrevLevelPress");
	assert.ok(win.getControl(1).actions.get(ControlAction.Click), ":29 PriestNextLevelPress");

	for (let i = 0; i < 12; i++) {
		const icon = win.getControl(2 + i);
		const border = icon.borders[0];
		assert.equal(border.index, 0, ":34 SetBorder(0, …)");
		assert.deepEqual(
			[border.color.r, border.color.g, border.color.b, border.color.a],
			[0, 0, 0, 160],
			":33 the {0,0,0,160} border colour",
		);
		assert.deepEqual(icon.binds, [{ name: "Memorized", value: i }], ":36 SetVarAssoc");
	}

	// :20–39 — the init does not touch the known buttons; the draw writes their values.
	for (let i = 0; i < 20; i++) assert.equal(win.getControl(14 + i).value, undefined, ":106");
});

/* ---------------------------------------------------------- UpdatePriestWindow --- */

test("UpdatePriestWindow gates on the class, then prints the long name and caption (:42–57)", () => {
	resetPstPriestWindow();
	loadFakeTables();
	const pc = makePriest(["SPPR112"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIPR:3");
	initPriestWindow(win, svc);
	updatePriestWindow(win, svc);

	assert.equal(win.disabled, false, ":49 AdjustWindowVisibility for a caster");
	assert.equal(win.getControl(0x10000027).text, "Dak'kon", ":53 GetPlayerName(pc, 1)");
	assert.equal(svc.tokens.get("LEVEL"), "1", ":56");
	assert.equal(win.getControl(0x10000026).text, "S19672", ":57");

	// A monk cannot use the book: the page disables itself (:49, CantUseSpellbookWindow(pc, True)).
	pc.getStat = () => 2;
	updatePriestWindow(win, svc);
	assert.equal(win.disabled, true, ":49 the priest flag reads DRUIDSPELL and CLERICSPELL");
});

test("UpdatePriestWindow re-installs each border and draws memorized/empty/blank slots (:60–88)", () => {
	resetPstPriestWindow();
	loadFakeTables();
	const pc = makePriest(
		["SPPR112"],
		[
			["SPPR112", 0],
			["SPPR113", 1],
		],
		4,
	);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIPR:3");
	initPriestWindow(win, svc);
	updatePriestWindow(win, svc);

	// :64–66 — the border is written again by the redraw, before the branch.
	const slot0 = win.getControl(2);
	assert.equal(slot0.borders.at(-1).index, 0, ":66 SetBorder on every redraw");
	assert.ok(slot0.picture, ":69");
	assert.equal(slot0.flags & ButtonFlags.NO_IMAGE, 0, ":70 OP_NAND");
	assert.equal(slot0.tooltip, "S21200", ":77");
	assert.equal(slot0.borders.at(-1).enabled, true, ":78 Flags == 0");

	// The spent copy asks first (:72), the unspent one unmemorizes at once (:74).
	const slot1 = win.getControl(3);
	slot1.actions.get(ControlAction.Click)();
	assert.equal(svc.loaded.at(-1).name, "GUIPR:6", ":72 OpenPriestSpellUnmemorizeWindow");

	// An empty memorizable slot shows the IVSLOT frame, no press (:80–85).
	const slot2 = win.getControl(4);
	assert.ok(slot2.images, ":82 SetSprites('IVSLOT', …)");
	assert.equal(slot2.actions.get(ControlAction.Click), null, ":85");
	assert.ok(slot0.actions.get(ControlAction.RightClick), ":76 the description");

	// Past the memorizable count the slot is blanked (:84).
	const slot3 = win.getControl(5);
	assert.equal(slot3.flags & ButtonFlags.NO_IMAGE, 0, "still memorizable — IVSLOT");
	slot0.actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 1);
});

test("UpdatePriestWindow writes the known buttons' values in the draw (:90–112)", () => {
	resetPstPriestWindow();
	loadFakeTables();
	const pc = makePriest(["SPPR112", "SPPR113"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIPR:3");
	initPriestWindow(win, svc);
	updatePriestWindow(win, svc);

	for (let i = 0; i < 2; i++) {
		const icon = win.getControl(14 + i);
		assert.ok(icon.picture, ":96");
		assert.equal(icon.flags & ButtonFlags.NO_IMAGE, 0, ":97");
		assert.equal(icon.value, i, ":106 SetValue(i)");
		assert.ok(icon.actions.get(ControlAction.Click), ":98 OnPriestMemorizeSpell");
		assert.ok(icon.actions.get(ControlAction.RightClick), ":100");
	}
	assert.equal(win.getControl(14).tooltip, "S21200", ":101");

	const blank = win.getControl(16);
	assert.equal(blank.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE, ":109");
	assert.equal(blank.actions.get(ControlAction.Click), null, ":110");
	assert.equal(blank.tooltip, "", ":112");

	// An empty book walks from 0 (:107–108).
	const emptyWin = makeWindow("GUIPR:3");
	const empty = makeSvc({ pc: makePriest([]) });
	initPriestWindow(emptyWin, empty);
	updatePriestWindow(emptyWin, empty);
	assert.equal(
		emptyWin.getControl(14).flags & ButtonFlags.NO_IMAGE,
		ButtonFlags.NO_IMAGE,
		":107 known_cnt == 0 restarts at 0",
	);
});

test("the level arrows step 0…5 and redraw the module window (:117–130)", () => {
	resetPstPriestWindow();
	loadFakeTables();
	const pc = makePriest(["SPPR112"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIPR:3");
	initPriestWindow(win, svc);

	priestPrevLevelPress(svc);
	assert.equal(PstGuiPr.getPriestSpellLevel(), 0, ":120 the floor is 0");

	for (let i = 0; i < 10; i++) priestNextLevelPress(svc);
	assert.equal(PstGuiPr.getPriestSpellLevel(), 5, ":126 the ceiling is 5");
	assert.equal(svc.tokens.get("LEVEL"), "6");

	priestPrevLevelPress(svc);
	assert.equal(PstGuiPr.getPriestSpellLevel(), 4);
	assert.equal(svc.tokens.get("LEVEL"), "5");
});

/* ------------------------------------------------------------------- windows --- */

test("the info window is GUIPR:4 with the SPL book icon and an event proxy (:133–156)", () => {
	resetPstPriestWindow();
	const svc = makeSvc();
	const info = openPriestSpellInfoWindow(SPELLS.SPPR112, svc);

	assert.equal(info.name, "GUIPR:4", ":134");
	assert.equal(info.getControl(4).text, "S1403", ":137");
	info.getControl(4).actions.get(ControlAction.Click)();
	assert.equal(info.closed, true, ":138");
	assert.equal(info.getControl(0x0fffffff).text, "S21200", ":141");
	assert.equal(
		info.getControl(0x0fffffff).flags & LabelFlags.UseColor,
		LabelFlags.UseColor,
		":142 IE_GUI_LABEL_USE_COLOR",
	);
	assert.equal(info.getControl(2).text, "S21201", ":148");
	assert.equal(info.eventProxy, info.getControl(2), ":149 SetEventProxy(Text)");
	assert.ok(info.getControl(5).images, ":154 SetSprites('SPLR112', …)");
	assert.equal(info.modal, ModalShadow.Gray, ":156");
});

test("the unmemorize confirmation is GUIPR:6 and carries the slot index (:170–201)", () => {
	resetPstPriestWindow();
	loadFakeTables();
	const pc = makePriest(["SPPR112"], [["SPPR112", 1]]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIPR:3");
	initPriestWindow(win, svc);
	updatePriestWindow(win, svc);
	const spent = win.getControl(2);

	const confirm = openPriestSpellUnmemorizeWindow(spent, svc);
	assert.equal(confirm.name, "GUIPR:6", ":171");
	assert.equal(confirm.getControl(2).text, "S50450", ":175");
	assert.equal(confirm.getControl(0).text, "S42514", ":179");
	assert.equal(confirm.getControl(0).value, 0, ":183 SetValue(btn.Value)");
	assert.deepEqual(confirm.getControl(0).hotkeys, [{ key: GEM_KEY.RETURN, mod: 0, global: false }]);
	assert.equal(confirm.getControl(1).text, "S4196", ":188");
	assert.deepEqual(confirm.getControl(1).hotkeys, [{ key: GEM_KEY.ESCAPE, mod: 0, global: false }]);
	assert.equal(confirm.modal, ModalShadow.Gray, ":192");

	confirm.getControl(0).actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 0, ":200");
	assert.equal(confirm.closed, true, ":182");

	const cancel = openPriestSpellUnmemorizeWindow(spent, svc);
	cancel.getControl(1).actions.get(ControlAction.Click)();
	assert.equal(cancel.closed, true, ":189");

	// The direct path (an unspent copy) unmemorizes without a window.
	const pc2 = makePriest(["SPPR112"], [["SPPR112", 0]]);
	const svc2 = makeSvc({ pc: pc2 });
	const win2 = makeWindow("GUIPR:3");
	initPriestWindow(win2, svc2);
	updatePriestWindow(win2, svc2);
	onPriestUnmemorizeSpell(win2.getControl(2), svc2);
	assert.equal(pc2.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 0);
});

test("OnPriestMemorizeSpell memorizes the pressed index and redraws (:159–167)", () => {
	resetPstPriestWindow();
	loadFakeTables();
	const pc = makePriest(["SPPR112"], [], 1);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIPR:3");
	initPriestWindow(win, svc);
	updatePriestWindow(win, svc);

	onPriestMemorizeSpell(win.getControl(14), svc);
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 1);
	assert.ok(win.getControl(2).picture, "the redraw filled the memorized slot");

	const lines = captureLogs(() => onPriestMemorizeSpell({ getValue: () => 19 }, svc));
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 1);
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR),
		":163 MemorizeSpell refused",
	);
});

test("TogglePriestWindow/OpenPriestWindow load GUIPR:3 as the top window (:114–115)", () => {
	resetPstPriestWindow();
	const svc = makeSvc();
	captureLogs(() => {
		togglePriestWindow(svc);
		openPriestWindow(svc);
	});
	assert.deepEqual(
		svc.loaded.map((w) => w.name),
		["GUIPR:3", "GUIPR:3"],
		":114–115 both loaders ask for GUIPR window 3",
	);
	getScriptingView("WIN_TOP", 0)?.clearScriptingRefs?.();
});

/* ------------------------------------------------------------ missing pieces --- */

test("a pack without the authored controls logs each refusal (rule 12)", () => {
	resetPstPriestWindow();
	loadFakeTables();
	const pc = makePriest(["SPPR112"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIPR:3", { withControls: false });
	const lines = captureLogs(() => {
		initPriestWindow(win, svc);
		updatePriestWindow(win, svc);
	});
	const warnings = lines.filter((l) => l.level === LogLevel.WARNING && l.owner === "pst/GUIPR");
	assert.ok(warnings.some((l) => /no control 0/.test(l.message)));
	assert.ok(warnings.some((l) => /no control 13/.test(l.message)));
});

test("UpdatePriestWindow logs when the page is gone (rule 12)", () => {
	resetPstPriestWindow();
	const svc = makeSvc();
	const lines = captureLogs(() => updatePriestWindow(null, svc));
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && /page is not open/.test(l.message)),
		"the refusal names the missing page",
	);
});
