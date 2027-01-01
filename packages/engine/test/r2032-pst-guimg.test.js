// SPDX-License-Identifier: GPL-2.0-or-later
// r2032 — PST's mage spellbook page (`GUIScripts/pst/GUIMG.py`).
//
// PST's GUIMG is not the shared 837-line sorcerer/contingency book: it is the plain
// 12-memorized / 20-known grid with the level arrows on controls 0/1, the memorized slots
// on 2–13 (each bound to the `Memorized` dictionary variable and carrying a border), the
// known-spell buttons on 14–33 (each holding its book index as its value), the name label
// 0x10000027 and the level caption 0x10000026. The spell-info window is GUIMG:4 (the
// shared file's is 3) and the unmemorize confirmation is GUIMG:6.

import assert from "node:assert/strict";
import test from "node:test";
import { Animation } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { LabelFlags } from "../src/core/GUI/Label.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { CREKnownSpell, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/core/Spellbook.js";
import * as SharedGuiMg from "../src/GUIScripts/GUIMG.js";
import * as PstGuiMg from "../src/GUIScripts/pst/GUIMG.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const {
	getMageSpellLevel,
	getMageWindow,
	initMageWindow,
	mageNextLevelPress,
	magePrevLevelPress,
	onMageMemorizeSpell,
	onMageUnmemorizeSpell,
	openMageSpellInfoWindow,
	openMageSpellUnmemorizeWindow,
	openSpellWindow,
	resetPstMageWindow,
	toggleSpellWindow,
	updateMageWindow,
} = PstGuiMg;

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
		value: null,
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
	const win = {
		name,
		controls,
		eventProxy: null,
		closed: false,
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
	return win;
}

const spell = (resref, name, desc) => ({
	SpellName: name,
	SpellDesc: desc,
	SpellResRef: resref,
	SpellbookIcon: `SPWI${resref.slice(4)}`,
});

const SPELLS = {
	SPWI112: spell("SPWI112", 11200, 11201),
	SPWI113: spell("SPWI113", 11300, 11301),
};

function makeSvc({ pc = null, strings = {} } = {}) {
	const tokens = new Map();
	const loaded = [];
	const getString = (ref) => strings[ref] ?? `S${ref}`;
	const bam = { cycles: [{ FramesCount: 1 }], getFrame: (cycle, frame) => ({ cycle, frame }) };
	const svc = {
		gameType: "pst",
		tokens,
		loaded,
		pc,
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
	return svc;
}

/** A wizard who knows `known` and has `memorized` prepared at level 0. */
function makeWizard(known = [], memorized = [], slots = null) {
	const spellbook = new Spellbook();
	for (const ref of known) spellbook.addKnownSpell(new CREKnownSpell(ref, 0, IE_SPELL_TYPE_WIZARD));
	const sm = spellbook.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = slots ?? Math.max(known.length, memorized.length, 1);
	for (const [ref, flags] of memorized) sm.memorizedSpells.push({ SpellResRef: ref, Flags: flags });
	return {
		spellbook,
		getLongName: () => "The Nameless One",
	};
}

/* ----------------------------------------------------------------- registry --- */

test("pst/GUIMG is PST's own page, not the shared sorcerer book", () => {
	const pst = resolveGuiScriptModule("pst", "GUIMG");
	assert.equal(pst, PstGuiMg);
	assert.notEqual(pst.initMageWindow, SharedGuiMg.initMageWindow);
	assert.equal(resolveGuiScriptModule("bg2", "GUIMG"), SharedGuiMg);
});

/* ------------------------------------------------------------ InitMageWindow --- */

test("InitMageWindow wires arrows, the twelve Memorized slots and the twenty buttons (:21–43)", () => {
	resetPstMageWindow();
	const svc = makeSvc();
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);
	assert.equal(getMageWindow(), win, ":23 the module global");

	// :25–31 — the level arrows, both global hotkeys.
	assert.deepEqual(win.getControl(0).hotkeys, [{ key: GEM_KEY.LEFT, mod: 0, global: true }]);
	assert.deepEqual(win.getControl(1).hotkeys, [{ key: GEM_KEY.RIGHT, mod: 0, global: true }]);
	assert.ok(win.getControl(0).actions.get(ControlAction.Click), ":26 OnPress(MagePrevLevelPress)");
	assert.ok(win.getControl(1).actions.get(ControlAction.Click), ":30 OnPress(MageNextLevelPress)");

	// :33–38 — every memorized slot: a filled black border and the Memorized binding.
	for (let i = 0; i < 12; i++) {
		const icon = win.getControl(2 + i);
		const border = icon.borders[0];
		assert.equal(border.index, 0, ":37 SetBorder(0, …)");
		assert.deepEqual(
			[border.color.r, border.color.g, border.color.b, border.color.a],
			[0, 0, 0, 160],
			":37 the {r:0,g:0,b:0,a:160} border colour",
		);
		assert.equal(border.enabled, false, ":37 enabled = 0");
		assert.equal(border.filled, true, ":37 filled = 1");
		assert.deepEqual(icon.binds, [{ name: "Memorized", value: i }], ":38 SetVarAssoc");
	}

	// :40–42 — the known buttons hold their book index.
	for (let i = 0; i < 20; i++) assert.equal(win.getControl(14 + i).value, i, ":42 SetValue(i)");
});

/* ---------------------------------------------------------- UpdateMageWindow --- */

test("UpdateMageWindow prints the long name and the level caption (:57–63)", () => {
	resetPstMageWindow();
	const pc = makeWizard(["SPWI112"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);
	updateMageWindow(win, svc);

	assert.equal(win.getControl(0x10000027).text, "The Nameless One", ":57 GetPlayerName(pc, 1)");
	assert.equal(svc.tokens.get("LEVEL"), "1", ":62 SetToken('LEVEL', level + 1)");
	assert.equal(win.getControl(0x10000026).text, "S19672", ":63 the caption strref");
});

test("UpdateMageWindow draws memorized slots, empty frames and blank slots (:64–88)", () => {
	resetPstMageWindow();
	// Two memorized (one spent), two memorizable but empty, the rest blank.
	const pc = makeWizard(
		["SPWI112"],
		[
			["SPWI112", 0],
			["SPWI113", 1],
		],
		4,
	);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);
	updateMageWindow(win, svc);

	// Slot 0 — an unspent copy: the picture, the NAND flag, the direct unmemorize, tooltip.
	const slot0 = win.getControl(2);
	assert.ok(slot0.picture, ":69 SetSpellIcon");
	assert.equal(slot0.flags & ButtonFlags.NO_IMAGE, 0, ":70 OP_NAND clears NO_IMAGE");
	assert.equal(slot0.tooltip, "S11200", ":77 the spell's name");
	assert.equal(slot0.borders.at(-1).enabled, true, ":78 EnableBorder(0, Flags == 0)");
	// Slot 2 — memorizable but empty: the IVSLOT frame, no press action.
	const slot2 = win.getControl(4);
	assert.equal(slot2.flags & ButtonFlags.NO_IMAGE, 0, ":81 OP_NAND");
	assert.ok(slot2.images, ":82 SetSprites('IVSLOT', …)");
	assert.equal(slot2.actions.get(ControlAction.Click), null, ":85 OnPress(None)");

	// Right press always opens the description (:76).
	assert.ok(slot0.actions.get(ControlAction.RightClick));

	// Slot 1 — a spent copy opens the confirmation window instead of unmemorizing.
	const slot1 = win.getControl(3);
	assert.equal(slot1.borders.at(-1).enabled, false, ":78 Flags == 1 → border off");
	slot1.actions.get(ControlAction.Click)();
	assert.equal(svc.loaded.at(-1).name, "GUIMG:6", ":72 OpenMageSpellUnmemorizeWindow");

	// Slot 0's press unmemorizes straight away and redraws (which shifts slot 1 down).
	slot0.actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1);
	assert.equal(win.getControl(2).tooltip, "S11300", ":77 the redraw moved the spent copy up");

	// With the book emptied the four authorable slots are all IVSLOT now (:80–82), and the
	// page still blanks anything past them — here there is nothing past them.
	assert.ok(win.getControl(5).images, ":82 an emptied slot 3 shows the empty frame too");
});

test("UpdateMageWindow fills the known buttons and blanks the rest (:90–109)", () => {
	resetPstMageWindow();
	const pc = makeWizard(["SPWI112", "SPWI113"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);
	updateMageWindow(win, svc);

	for (let i = 0; i < 2; i++) {
		const icon = win.getControl(14 + i);
		assert.ok(icon.picture, ":96 SetSpellIcon");
		assert.equal(icon.flags & ButtonFlags.NO_IMAGE, 0, ":97 OP_NAND");
		assert.ok(icon.actions.get(ControlAction.Click), ":98 OnPress(OnMageMemorizeSpell)");
		assert.ok(icon.actions.get(ControlAction.RightClick), ":100 the info window");
	}
	assert.equal(win.getControl(14).tooltip, "S11200", ":101 SetTooltip");
	// :104–109 — from the last known spell on, every button is blanked.
	const blank = win.getControl(16);
	assert.equal(blank.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE, ":106");
	assert.equal(blank.actions.get(ControlAction.Click), null, ":107");
	assert.equal(blank.actions.get(ControlAction.RightClick), null, ":108");
	assert.equal(blank.tooltip, "", ":109");

	// An empty book blanks from the first button (i = -1 → range(0, 20), :103–104).
	const empty = makeSvc({ pc: makeWizard([]) });
	const emptyWin = makeWindow("GUIMG:3");
	initMageWindow(emptyWin, empty);
	updateMageWindow(emptyWin, empty);
	assert.equal(
		emptyWin.getControl(14).flags & ButtonFlags.NO_IMAGE,
		ButtonFlags.NO_IMAGE,
		":103 known_cnt == 0 restarts the walk at 0",
	);
});

test("the level arrows step 0…8 and redraw (:115–128)", () => {
	resetPstMageWindow();
	const pc = makeWizard(["SPWI112"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);

	magePrevLevelPress(svc);
	assert.equal(getMageSpellLevel(), 0, ":118 the floor is 0");

	for (let i = 0; i < 12; i++) mageNextLevelPress(svc);
	assert.equal(getMageSpellLevel(), 8, ":126 the ceiling is 8");
	assert.equal(svc.tokens.get("LEVEL"), "9", "the caption follows the level");

	magePrevLevelPress(svc);
	assert.equal(getMageSpellLevel(), 7);
	assert.equal(svc.tokens.get("LEVEL"), "8");
});

/* --------------------------------------------------------------- info window --- */

test("the info window is GUIMG:4 and proxies events to its text area (:130–153)", () => {
	resetPstMageWindow();
	const svc = makeSvc();
	const info = openMageSpellInfoWindow(SPELLS.SPWI112, svc);

	assert.equal(info.name, "GUIMG:4", ":131 — PST's info window, not the shared file's 3");
	assert.equal(info.getControl(4).text, "S1403", ":134");
	info.getControl(4).actions.get(ControlAction.Click)();
	assert.equal(info.closed, true, ":135 OnPress(Window.Close)");
	assert.equal(info.getControl(0x0fffffff).text, "S11200", ":138");
	assert.equal(
		info.getControl(0x0fffffff).flags & LabelFlags.UseColor,
		LabelFlags.UseColor,
		":139 IE_GUI_LABEL_USE_COLOR",
	);
	assert.ok(info.getControl(1).picture, ":142 SetSpellIcon");
	assert.equal(info.getControl(2).text, "S11201", ":145 SetText(SpellDesc)");
	assert.equal(info.eventProxy, info.getControl(2), ":146 SetEventProxy(Text)");
	assert.ok(info.getControl(1).picture, ":142");
	// SPWI112's book icon is SPWI112 → 'SPL' + 'I112' = SPLI112 (:148–151).
	assert.ok(info.getControl(5).images, ":151 SetSprites('SPLI112', …)");
	assert.equal(info.modal, ModalShadow.Gray, ":153 ShowModal(MODAL_SHADOW_GRAY)");
});

/* ---------------------------------------------------------------- memorize --- */

test("OnMageMemorizeSpell memorizes the pressed index and redraws (:156–164)", () => {
	resetPstMageWindow();
	const pc = makeWizard(["SPWI112", "SPWI113"], [], 2);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);
	updateMageWindow(win, svc);

	const good = win.getControl(14); // book index 0
	onMageMemorizeSpell(good, svc);
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1);
	assert.ok(win.getControl(2).picture, "the redraw filled the first memorized slot");

	// A stale button whose index no longer exists is refused (no redraw, logged).
	const stale = { getValue: () => 19 };
	const lines = captureLogs(() => onMageMemorizeSpell(stale, svc));
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1);
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR),
		":161 MemorizeSpell refused",
	);
});

/* -------------------------------------------------------------- unmemorize --- */

test("the unmemorize confirmation copies the slot index and wires default/escape (:167–198)", () => {
	resetPstMageWindow();
	const pc = makeWizard(["SPWI112"], [["SPWI112", 1]]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);
	updateMageWindow(win, svc);
	const spent = win.getControl(2);

	const confirm = openMageSpellUnmemorizeWindow(spent, svc);
	assert.equal(confirm.name, "GUIMG:6", ":168 — PST's confirmation window");
	assert.equal(confirm.getControl(2).text, "S50450", ":172");
	assert.equal(confirm.getControl(0).text, "S42514", ":176 Remove");
	assert.equal(confirm.getControl(0).value, 0, ":180 SetValue(btn.Value)");
	assert.deepEqual(confirm.getControl(0).hotkeys, [{ key: GEM_KEY.RETURN, mod: 0, global: false }]);
	assert.equal(confirm.getControl(1).text, "S4196", ":185 Cancel");
	assert.deepEqual(confirm.getControl(1).hotkeys, [{ key: GEM_KEY.ESCAPE, mod: 0, global: false }]);
	assert.equal(confirm.modal, ModalShadow.Gray, ":189");

	confirm.getControl(0).actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 0, ":197–198");
	assert.equal(confirm.closed, true, ":179 the closure closes the question");
	assert.ok(win.getControl(2).images, ":82 the redraw puts the empty IVSLOT frame back");
	assert.equal(win.getControl(2).flags & ButtonFlags.NO_IMAGE, 0, ":81 OP_NAND");

	const cancel = openMageSpellUnmemorizeWindow(spent, svc);
	assert.equal(cancel.getControl(1).text, "S4196");
	cancel.getControl(1).actions.get(ControlAction.Click)();
	assert.equal(cancel.closed, true, ":186 OnPress(Window.Close)");
});

test("OnMageUnmemorizeSpell removes the slot the button names (:192–198)", () => {
	resetPstMageWindow();
	const pc = makeWizard(["SPWI112"], [["SPWI112", 0]]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3");
	initMageWindow(win, svc);
	updateMageWindow(win, svc);
	const slot = win.getControl(2);
	onMageUnmemorizeSpell(slot, svc);
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 0);
});

/* ----------------------------------------------------------- top-window pair --- */

test("ToggleSpellWindow/OpenSpellWindow load GUIMG:3 as the top window (:112–113)", () => {
	resetPstMageWindow();
	assert.equal(typeof toggleSpellWindow, "function");
	assert.equal(typeof openSpellWindow, "function");
	// Both are CreateTopWinLoader results; without a window manager the loader refuses and
	// logs (rule 12) rather than throwing.
	const svc = makeSvc();
	captureLogs(() => {
		toggleSpellWindow(svc);
		openSpellWindow(svc);
	});
	assert.deepEqual(
		svc.loaded.map((w) => w.name),
		["GUIMG:3", "GUIMG:3"],
		":112–113 both loaders ask for GUIMG window 3",
	);
	getScriptingView("WIN_TOP", 0)?.clearScriptingRefs?.();
});

/* ----------------------------------------------------------- missing pieces --- */

test("a pack without the authored controls logs each refusal (rule 12)", () => {
	resetPstMageWindow();
	const pc = makeWizard(["SPWI112"]);
	const svc = makeSvc({ pc });
	const win = makeWindow("GUIMG:3", { withControls: false });
	const lines = captureLogs(() => {
		initMageWindow(win, svc);
		updateMageWindow(win, svc);
	});
	const warnings = lines.filter((l) => l.level === LogLevel.WARNING && l.owner === "pst/GUIMG");
	// 0, 1, twelve memorized, the caption, then the twelve again from the draw.
	assert.ok(warnings.some((l) => /no control 0/.test(l.message)));
	assert.ok(warnings.some((l) => /no control 13/.test(l.message)));
});

test("UpdateMageWindow logs when the page was never opened (rule 12)", () => {
	resetPstMageWindow();
	const svc = makeSvc();
	const lines = captureLogs(() => updateMageWindow(null, svc));
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && /page is not open/.test(l.message)),
		"the refusal names the missing page",
	);
});
