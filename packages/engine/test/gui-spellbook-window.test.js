// Round 1064: the mage and priest spellbook windows — GUIScripts/GUIMG.py and
// GUIPR.py. Pins Init/Update, level navigation, spell info, memorize/unmemorize
// confirmations and the GUICommon.py:99–116/734–739 book-window gates.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Animation } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import {
	CREKnownSpell,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	Spellbook,
} from "../src/core/Spellbook.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	initMageWindow,
	mageNextLevelPress,
	magePrevLevelPress,
	onMageMemorizeSpell,
	openMageSpellInfoWindow,
	refreshMageLevel,
	updateMageWindow,
} from "../src/GUIScripts/GUIMG.js";
import {
	initPriestWindow,
	onPriestMemorizeSpell,
	onPriestUnmemorizeSpell,
	openPriestSpellInfoWindow,
	openPriestSpellRemoveWindow,
	openPriestSpellUnmemorizeWindow,
	priestNextLevelPress,
	priestPrevLevelPress,
	refreshPriestLevel,
	togglePriestWindow,
	updatePriestWindow,
} from "../src/GUIScripts/GUIPR.js";

import { getMageSpells } from "../src/GUIScripts/Spellbook.js";

/** A control that records what the script asked it to do (a CHUI stand-in). */
function makeControl(id) {
	return {
		id,
		superView: null,
		window: null,
		frame: { x: 10, y: 20, w: 32, h: 32 },
		setAlignment(alignment) {
			this.alignment = alignment;
		},
		value: null,
		flags: 0,
		state: 0,
		text: null,
		tooltip: null,
		actions: new Map(),
		binds: [],
		borders: [],
		hotkeys: [],
		disabled: false,
		removed: false,
		modal: null,
		setAction(action, handler) {
			this.actions.set(action, handler);
		},
		// View::SetFlags (View.cpp:634) through the port's BitOp.
		setFlags(flag, op) {
			if (op === BitOp.SET) this.flags = flag;
			else if (op === BitOp.OR) this.flags |= flag;
			else if (op === BitOp.NAND) this.flags &= ~flag;
			else if (op === BitOp.XOR) this.flags ^= flag;
		},
		setState(state) {
			this.state = state;
		},
		setValue(v) {
			this.value = v;
		},
		getValue() {
			return this.value;
		},
		getWindow() {
			return this.window ?? this.superView?.getWindow?.() ?? null;
		},
		setText(t) {
			this.text = t;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		setBorder(index, color, map, locked) {
			this.borders.push({ index, alpha: color?.a, locked });
		},
		enableBorder(index, on) {
			this.borders.push({ enabled: Boolean(on), index });
		},
		// Control::BindDictVariable (Control.cpp:179–196) sets the value first,
		// which is how the memorized slots know their own index for btn.Value.
		bindDictVariable(name, value) {
			this.setValue(value);
			this.binds.push({ name, value });
		},
		setHotKey(key, modifiers, global) {
			this.hotkeys.push({ key, modifiers, global });
		},
		setFrame(frame) {
			this.frame = frame;
		},
		setFrameOrigin(point) {
			this.frame.x = point.x;
			this.frame.y = point.y;
		},
		setPicture(pic) {
			this.picture = pic;
		},
		setImage(which, pic) {
			this.images ??= {};
			this.images[which] = pic;
		},
		setAnimation(anim) {
			this.animation = anim;
		},
		setEventProxy(proxy) {
			this.eventProxy = proxy;
		},
		removeFromSuperview() {
			this.removed = true;
		},
		setDisabled(disable) {
			this.disabled = disable;
		},
		setVisible(visible) {
			this.visible = visible;
		},
	};
}

function makeWindow(id) {
	const controls = new Map();
	return {
		id,
		controls,
		frame: { x: 0, y: 0, w: 864, h: 710 },
		disabledState: null,
		eventProxy: null,
		setDisabled(disable) {
			this.disabledState = disable;
		},
		setEventProxy(proxy) {
			this.eventProxy = proxy;
		},
		focus() {
			this.focused = true;
		},
		convertPointToWindow: (point) => point,
		getControl(cid) {
			if (!controls.has(cid)) controls.set(cid, makeControl(cid));
			const control = controls.get(cid);
			control.superView = this;
			control.window = this;
			return control;
		},
	};
}

const spell = (resref, name, desc) => ({
	SpellName: name,
	SpellDesc: desc,
	SpellResRef: resref,
	SpellbookIcon: resref,
	ext_headers: [{ memorisedIcon: resref }],
});
const SPELLS = {
	SPWI112: spell("SPWI112", 11200, 11201),
	SPWI113: spell("SPWI113", 11300, 11301),
	SPWI114: spell("SPWI114", 11400, 11401),
	SPPR112: spell("SPPR112", 21200, 21201),
	SPPR113: spell("SPPR113", 21300, 21301),
	SPPR114: spell("SPPR114", 21400, 21401),
};

/** The svc a CHUI window script is called with (gs = the GUIScript context). */
function makeSvc({ gameType = "bg2", pc = null, strings = {} } = {}) {
	const vars = new Map();
	const tokens = new Map();
	const getString = (ref) => strings[ref] ?? `S${ref}`;
	const sounds = [];
	const loaded = [];
	const bam = {
		cycles: [{ FramesCount: 1 }],
		fps: 10,
		getFrame: (cycle, frame) => ({ cycle, frame }),
		getCycle: () => new Animation(),
	};
	const svc = {
		gameType,
		vars,
		tokens,
		sounds,
		loaded,
		pc,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		SetToken: (name, value) => tokens.set(name, value),
		getString,
		playSound: (resref) => sounds.push(resref),
		loadWindow: (id, pack) => {
			const win = makeWindow(`${pack}:${id}`);
			win.displayModal = (shadow) => {
				win.modal = shadow;
			};
			win.close = () => {
				win.closed = true;
			};
			loaded.push(win);
			return win;
		},
		gs: {
			getString,
			gameData: {
				getSpell: (resref) => SPELLS[String(resref).toUpperCase()] ?? null,
				getFactoryResource: (resref) => (resref ? bam : null),
				getSpecialSpell: () => 0,
			},
			hasFeature: () => false,
		},
		game: {
			getSelectedPCSingle: () => pc,
		},
	};
	return svc;
}

/** A wizard whose book knows the resrefs at level `level` (in that order). */
function makeWizard(knownRefs, memorized = [], slots = null) {
	const spellbook = new Spellbook();
	for (const ref of knownRefs)
		spellbook.addKnownSpell(new CREKnownSpell(ref, 0, IE_SPELL_TYPE_WIZARD));
	const sm = spellbook.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = slots ?? Math.max(knownRefs.length, memorized.length, 1);
	for (const [ref, flags] of memorized) {
		sm.memorizedSpells.push({ SpellResRef: ref, Flags: flags });
	}
	return {
		spellbook,
		getName: () => "Jaheira",
		getShortName: () => "Jaheira",
		getStat: () => 1, // IE_CLASS; the CLSSKILL fake keys off the row name
		validTarget: () => true,
	};
}

function makePriest(knownRefs, memorized = [], slots = null) {
	const spellbook = new Spellbook();
	for (const ref of knownRefs)
		spellbook.addKnownSpell(new CREKnownSpell(ref, 0, IE_SPELL_TYPE_PRIEST));
	const sm = spellbook.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 0);
	sm.SlotCountWithBonus = slots ?? Math.max(knownRefs.length, memorized.length, 1);
	for (const [ref, flags] of memorized) {
		sm.memorizedSpells.push({ SpellResRef: ref, Flags: flags });
	}
	return {
		spellbook,
		getName: () => "Imoen",
		getShortName: () => "Imoen",
		getStat: () => 5, // CLERIC
		validTarget: () => true,
	};
}

/** CommonTables with a mage row that can cast and a monk row that cannot. */
function loadFakeTables(svc) {
	resetCommonTables();
	return loadCommonTables({
		...svc,
		// ClassText is optional in CommonTables.py:50–51 but required by GetClassRowName.
		hasResource: (name) => name === "clastext",
		loadTable: (name) => {
			if (name === "clskills") {
				return {
					queryField: (row, column) => {
						if (column === "MAGESPELL") return row === "MONK" ? "*" : "5";
						if (column === "DRUIDSPELL" || column === "CLERICSPELL")
							return row === "MONK" ? "*" : "5";
						if (column === "BOOKTYPE") return row === "SORCERER" ? "2" : "1";
						return "0";
					},
				};
			}
			if (name === "classes") return { queryField: () => "0" };
			// getClassRowName (GUICommon.py:305–314) reads both halves off ClassText.
			if (name === "clastext")
				return {
					findTableValue: (column, classId) => (column === "CLASSID" ? classId : 0),
					getRowName: (i) => ({ 2: "MONK", 5: "CLERIC", 19: "SORCERER" })[i] ?? "MAGE",
				};
			if (name === "spldisp") return { queryFieldUnsigned: () => 0 };
			return { queryField: () => "0", queryFieldSigned: () => 0, queryFieldUnsigned: () => 0 };
		},
	});
}

/** Park the book at spell level 0 the way the UI does: dict write + refresh. */
function initBook(svc, win) {
	initMageWindow(win, svc);
	svc.setVar("MageSpellLevel", 0);
	refreshMageLevel(svc);
	return win;
}

function initPriestBook(svc, win) {
	initPriestWindow(win, svc);
	svc.setVar("PriestSpellLevel", 0);
	refreshPriestLevel(svc);
	return win;
}

test("InitMageWindow arms the level buttons, radios, slots and book buttons (GUIMG.py:49–141)", () => {
	const svc = makeSvc({ gameType: "bg2", pc: makeWizard(["SPWI112"]) });
	loadFakeTables(svc);
	const win = initBook(svc, makeWindow("GUIMG:2"));

	// prev / next level with the arrow keys (:53–59)
	const prev = win.getControl(1);
	assert.equal(prev.actions.get(ControlAction.Click) instanceof Function, true);
	assert.deepEqual(prev.hotkeys, [{ key: GEM_KEY.LEFT, modifiers: 0, global: true }]);
	assert.deepEqual(win.getControl(2).hotkeys, [{ key: GEM_KEY.RIGHT, modifiers: 0, global: true }]);

	// nine level radios bound to the MageSpellLevel dictionary (:80–93), BG2 offset 56
	for (let i = 0; i < 9; i++) {
		const radio = win.getControl(56 + i);
		assert.equal(radio.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, `radio ${i}`);
		assert.deepEqual(radio.binds, [{ name: "MageSpellLevel", value: i }]);
	}
	assert.equal(win.getControl(56).state, ButtonState.SELECTED);
	assert.notEqual(win.getControl(57).state, ButtonState.SELECTED);

	// twelve memorized slots: locked, SPELFRAM frame, "Memorized" dict binding (:95–104)
	for (let i = 0; i < 12; i++) {
		const slot = win.getControl(3 + i);
		assert.equal(slot.state, ButtonState.LOCKED, `slot ${i}`);
		assert.equal(slot.animation, null, `slot ${i} animation`);
		assert.deepEqual(slot.binds, [{ name: "Memorized", value: i }]);
		assert.deepEqual(slot.borders[0], { index: 0, alpha: 64, locked: true });
	}

	// book buttons start picture-less and locked, carrying their index (:133–138)
	const book = win.getControl(27);
	assert.equal(book.flags, ButtonFlags.NO_IMAGE);
	assert.equal(book.state, ButtonState.LOCKED);
	assert.equal(book.value, 0);
	assert.equal(win.getControl(46).value, 19, "BG2 packs 20 book buttons");
});

test("UpdateMageWindow fills the slots by depletion and clears the rest (:167–191)", () => {
	// four memorizable slots, two of them filled (one spent, one ready)
	const pc = makeWizard(
		["SPWI112"],
		[
			["SPWI112", 1], // spent
			["SPWI112", 0], // ready
		],
		4,
	);
	const svc = makeSvc({ gameType: "bg2", pc });
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);
	updateMageWindow(win, svc);

	const spent = win.getControl(3);
	const ready = win.getControl(4);
	assert.equal(spent.tooltip, "S11200", "the spell name becomes the tooltip");
	// Flags != 0 → the unmemorize confirmation; Flags == 0 → straight unmemorize
	assert.notEqual(spent.actions.get(ControlAction.Click) ?? null, null);
	ready.actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1);
	// EnableBorder(0, ms['Flags'] == 0) — the ready slot is the framed one (:181)
	assert.deepEqual(ready.borders.at(-1), { enabled: true, index: 0 });
	assert.deepEqual(spent.borders.at(-1), { enabled: false, index: 0 });

	// the empty slots: usable below the memorizable count, picture-less beyond (:183–191)
	const empty = win.getControl(5);
	assert.equal(empty.flags, 0x4, "IE_GUI_BUTTON_NORMAL = 0x4 (GUIDefines.py:27), OP_SET");
	assert.equal(empty.actions.get(ControlAction.Click) ?? null, null);
	assert.equal(empty.tooltip ?? "", "");
	assert.deepEqual(empty.borders.at(-1), { enabled: false, index: 0 });
	assert.equal(win.getControl(11).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);

	// the page caption and the name label (:151–161)
	assert.equal(win.getControl(0x10000032).text, "S10345");
	assert.equal(svc.tokens.get("SPELLLEVEL"), "1");
	assert.equal(win.getControl(0x10000035).text, "Jaheira");
});

test("UpdateMageWindow sorts the book spells but keeps the book index (:200–231)", () => {
	const pc = makeWizard(["SPWI114", "SPWI112", "SPWI113"]); // Zeta, Alpha, Mid by name
	const svc = makeSvc({
		gameType: "bg2",
		pc,
		strings: { 11200: "Zeta", 11300: "Mid", 11400: "Alpha" },
	});
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);
	updateMageWindow(win, svc);

	// displayed sorted by name, each button carrying the book index for RemoveSpell
	assert.deepEqual(
		[27, 28, 29].map((id) => win.getControl(id).value),
		[0, 2, 1],
	);
	assert.deepEqual(
		[27, 28, 29].map((id) => win.getControl(id).tooltip),
		["Alpha", "Mid", "Zeta"],
	);
	// the unused book buttons past the count are cleared (:222–231)
	assert.equal(win.getControl(30).actions.get(ControlAction.Click) ?? null, null);
	assert.equal(win.getControl(30).tooltip ?? "", "");
});

test("the book window is disabled for a class that cannot cast (GUICommon.py:99–110, 734–739)", () => {
	const pc = makeWizard([]);
	const svc = makeSvc({ gameType: "bg2", pc });
	loadFakeTables(svc);

	// a mage may browse the book (:736)
	const mageWin = makeWindow("GUIMG:2");
	initMageWindow(mageWin, svc);
	assert.equal(mageWin.disabledState, false);

	// the fake CLSSKILL marks the MONK row MAGESPELL = "*" (:104–110)
	pc.getStat = () => 2;
	const monkWin = makeWindow("GUIMG:2");
	initMageWindow(monkWin, svc);
	assert.equal(monkWin.disabledState, true);
});

test("level navigation clamps and repages (GUIMG.py:255–281)", () => {
	const svc = makeSvc({ gameType: "bg2", pc: makeWizard(["SPWI112"]) });
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);

	svc.setVar("MageSpellLevel", 0);
	magePrevLevelPress(svc); // already at level 0
	assert.equal(svc.getVar("MageSpellLevel"), 0, "no write below level 0");

	mageNextLevelPress(svc);
	assert.equal(svc.getVar("MageSpellLevel"), 1);
	refreshMageLevel(svc);
	assert.equal(win.getControl(57).state, ButtonState.SELECTED);

	for (let i = 0; i < 20; i++) mageNextLevelPress(svc);
	assert.equal(svc.getVar("MageSpellLevel"), 8, "clamped at the ninth level");
});

test("mage and priest repaging clears the first unused known spell", () => {
	for (const { pc, type, nextSpell, init, next } of [
		{
			pc: makeWizard(["SPWI112", "SPWI113"]),
			type: IE_SPELL_TYPE_WIZARD,
			nextSpell: "SPWI114",
			init: initBook,
			next: mageNextLevelPress,
		},
		{
			pc: makePriest(["SPPR112", "SPPR113"]),
			type: IE_SPELL_TYPE_PRIEST,
			nextSpell: "SPPR114",
			init: initPriestBook,
			next: priestNextLevelPress,
		},
	]) {
		pc.spellbook.addKnownSpell(new CREKnownSpell(nextSpell, 1, type));
		const svc = makeSvc({ gameType: "bg2ee", pc });
		loadFakeTables(svc);
		const win = makeWindow("book");
		init(svc, win);
		const unused = win.getControl(28);
		assert.equal(typeof unused.actions.get(ControlAction.Click), "function");
		next(svc);
		assert.equal(typeof win.getControl(27).actions.get(ControlAction.Click), "function");
		assert.equal(unused.actions.get(ControlAction.Click), null);
		assert.equal(unused.actions.get(ControlAction.RightClick), null);
		assert.equal(unused.flags & ButtonFlags.PICTURE, 0);
		assert.equal(unused.tooltip, "");
	}
});

test("memorizing from the book fills a slot, plays and flashes (:314–333)", () => {
	const pc = makeWizard(["SPWI112"]);
	const svc = makeSvc({ gameType: "bg2", pc });
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);

	const bookButton = win.getControl(27);
	bookButton.window = null;
	bookButton.superView = { getWindow: () => win };
	assert.equal(bookButton.getValue(), 0);
	onMageMemorizeSpell(bookButton, svc);

	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1);
	assert.deepEqual(svc.sounds, ["GAM_24"]);
	assert.notEqual(bookButton.animation, null, "FLASH plays once on the pressed button");

	// the flash callback repages: the slot now carries the spell's icon and tooltip
	const complete = bookButton.actions.get(ControlAction.EndReached);
	complete();
	assert.equal(win.getControl(3).tooltip, "S11200");
});

test("the spell-info window is modal, and erase only applies to book spells (:283–312)", () => {
	const svc = makeSvc({ gameType: "bg2", pc: makeWizard(["SPWI112"]) });
	loadFakeTables(svc);
	const spell = SPELLS.SPWI112;

	const info = openMageSpellInfoWindow({ ...spell, CurrentIndex: 0 }, null, svc);
	assert.equal(svc.loaded.at(-1).id, "GUIMG:3");
	assert.equal(info.modal, ModalShadow.Gray);
	assert.equal(info.getControl(0x0fffffff).text, "S11200");
	assert.equal(info.getControl(3).text, "S11201");
	assert.equal(info.eventProxy, info.getControl(3), "the window proxies events to its text");
	assert.equal(info.getControl(2).eventProxy, undefined, "the icon is not the event proxy");
	assert.equal(info.getControl(5).text, "S15416"); // Back
	// erase is live for a known spell (:297–299)
	assert.equal(info.getControl(6).text, "S63668");
	assert.notEqual(info.getControl(6).actions.get(ControlAction.Click) ?? null, null);

	// and inert for a memorized one (:294–296)
	const memo = openMageSpellInfoWindow(spell, "Memorized", svc);
	assert.equal(memo.getControl(6).actions.get(ControlAction.Click) ?? null, null);
	assert.equal(memo.getControl(6).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
});

test("InitPriestWindow arms seven level radios, twelve slots and the EE bottom row (GUIPR.py:26–76)", () => {
	const svc = makeSvc({ gameType: "bg2ee", pc: makePriest(["SPPR112"]) });
	loadFakeTables(svc);
	const win = initPriestBook(svc, makeWindow("GUIPR:2"));

	assert.deepEqual(win.getControl(1).hotkeys, [{ key: GEM_KEY.LEFT, modifiers: 0, global: true }]);
	assert.deepEqual(win.getControl(2).hotkeys, [{ key: GEM_KEY.RIGHT, modifiers: 0, global: true }]);
	for (let i = 0; i < 7; i++) {
		const radio = win.getControl(55 + i);
		assert.equal(radio.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, `radio ${i}`);
		assert.deepEqual(radio.binds, [{ name: "PriestSpellLevel", value: i }]);
	}
	assert.equal(win.getControl(55).state, ButtonState.SELECTED);

	for (let i = 0; i < 12; i++) {
		const slot = win.getControl(3 + i);
		assert.equal(slot.state, ButtonState.LOCKED, `slot ${i}`);
		assert.equal(slot.animation, null, `slot ${i} animation`);
		assert.deepEqual(slot.binds, [{ name: "Memorized", value: i }]);
		assert.deepEqual(slot.borders[0], { index: 0, alpha: 64, locked: true });
		assert.equal(
			slot.flags & ButtonFlags.NO_IMAGE,
			i === 0 ? 0 : ButtonFlags.NO_IMAGE,
			`slot ${i} image flag after repaging`,
		);
	}
	assert.equal(win.getControl(3).frame.x, 66, "the row is centred on the paper (BOOKROOM-1)");
	assert.equal(win.getControl(3).frame.y, 647);
	assert.equal(win.getControl(7).frame.x, 314, "the second four-slot row starts after 248px");
	assert.equal(win.getControl(50).state, ButtonState.LOCKED, "BG2:EE carries 24 book buttons");
});

test("UpdatePriestWindow splits spent and ready slots, then clears unusable empties (:78–166)", () => {
	const pc = makePriest(
		["SPPR112"],
		[
			["SPPR112", 1],
			["SPPR112", 0],
		],
		4,
	);
	const svc = makeSvc({ gameType: "bg2ee", pc });
	loadFakeTables(svc);
	const win = initPriestBook(svc, makeWindow("GUIPR:2"));

	const spent = win.getControl(3);
	const ready = win.getControl(4);
	assert.equal(spent.tooltip, "S21200");
	spent.actions.get(ControlAction.Click)();
	assert.equal(svc.loaded.at(-1).id, "GUIPR:5", "a spent copy asks for confirmation");
	ready.actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 1);
	assert.deepEqual(svc.sounds, ["GAM_44"]);
	assert.notEqual(ready.animation, null);
	assert.deepEqual(spent.borders.at(-1), { enabled: false, index: 0 });
	assert.deepEqual(ready.borders.at(-1), { enabled: true, index: 0 });

	assert.equal(win.getControl(5).flags, 0x4, "an empty slot below the limit: NORMAL (0x4)");
	assert.equal(win.getControl(5).actions.get(ControlAction.Click) ?? null, null);
	assert.equal(win.getControl(11).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
	assert.equal(win.getControl(0x10000032).text, "S10345");
	assert.equal(win.getControl(0x10000035).text, "Imoen");
	assert.equal(svc.tokens.get("SPELLLEVEL"), "1");
	assert.equal(win.focused, true);
});

// SPELLSORT-1: the editions upstream does not name sort as well
for (const gameType of ["bg2ee", "bgee", "iwdee"])
	test(`UpdatePriestWindow sorts by resolved name while binding the original book index (:130–163), ${gameType}`, () => {
		const pc = makePriest(["SPPR114", "SPPR112", "SPPR113"]);
		const svc = makeSvc({
			gameType,
			pc,
			strings: { 21200: "Zeta", 21300: "Mid", 21400: "Alpha" },
		});
		loadFakeTables(svc);
		const win = initPriestBook(svc, makeWindow("GUIPR:2"));

		assert.deepEqual(
			[27, 28, 29].map((id) => win.getControl(id).value),
			[0, 2, 1],
		);
		assert.deepEqual(
			[27, 28, 29].map((id) => win.getControl(id).tooltip),
			["Alpha", "Mid", "Zeta"],
		);
		assert.deepEqual(win.getControl(27).binds.at(-1), { name: "Memorized", value: 0 });
		win.getControl(27).actions.get(ControlAction.RightClick)();
		// SPELLNAME-1: IWD:EE has a plate of its own for the name
		const name = gameType === "iwdee" ? 0x10000000 : 0x0fffffff;
		assert.equal(svc.loaded.at(-1).getControl(name).text, "Alpha");
		assert.equal(win.getControl(30).actions.get(ControlAction.Click) ?? null, null);
		assert.equal(win.getControl(30).tooltip ?? "", "");
	});

test("priest level navigation clamps at seven pages and selects the matching radio (:171–197)", () => {
	const svc = makeSvc({ gameType: "bg2ee", pc: makePriest(["SPPR112"]) });
	loadFakeTables(svc);
	const win = initPriestBook(svc, makeWindow("GUIPR:2"));

	priestPrevLevelPress(svc);
	assert.equal(svc.getVar("PriestSpellLevel"), 0);
	priestNextLevelPress(svc);
	assert.equal(svc.getVar("PriestSpellLevel"), 1);
	assert.equal(win.getControl(56).state, ButtonState.SELECTED);
	for (let i = 0; i < 20; i++) priestNextLevelPress(svc);
	assert.equal(svc.getVar("PriestSpellLevel"), 6);
	assert.equal(win.getControl(61).state, ButtonState.SELECTED);
});

test("memorizing a priest spell fills a slot, plays and flashes (:223–242)", () => {
	const pc = makePriest(["SPPR112"]);
	const svc = makeSvc({ gameType: "bg2ee", pc });
	loadFakeTables(svc);
	const win = initPriestBook(svc, makeWindow("GUIPR:2"));
	const bookButton = win.getControl(27);
	bookButton.window = null;
	bookButton.superView = { getWindow: () => win };

	onPriestMemorizeSpell(bookButton, svc);
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 1);
	assert.deepEqual(svc.sounds, ["GAM_24"]);
	assert.notEqual(bookButton.animation, null);
	bookButton.actions.get(ControlAction.EndReached)();
	assert.equal(win.getControl(3).tooltip, "S21200");
});

test("the priest spell-info window is modal and proxies events to its text (:199–221)", () => {
	const svc = makeSvc({ gameType: "bg2ee", pc: makePriest(["SPPR112"]) });
	loadFakeTables(svc);
	const info = openPriestSpellInfoWindow(SPELLS.SPPR112, svc);

	assert.equal(info.id, "GUIPR:3");
	assert.equal(info.modal, ModalShadow.Gray);
	const title = info.getControl(0x0fffffff);
	assert.equal(title.text, "S21200");
	assert.equal(
		title.frame.x + title.frame.w / 2,
		432,
		"in the middle, as the mage's (SPELLTITLE-2)",
	);
	assert.equal(info.getControl(3).text, "S21201");
	assert.equal(info.eventProxy, info.getControl(3));
	assert.equal(info.getControl(2).eventProxy, undefined);
	assert.equal(info.getControl(5).text, "S15416");
	info.getControl(5).actions.get(ControlAction.Click)();
	assert.equal(info.closed, true);
});

test("priest unmemorize confirmation copies the slot index and wires default/escape (:244–308)", () => {
	const pc = makePriest(["SPPR112"], [["SPPR112", 1]]);
	const svc = makeSvc({ gameType: "bg2ee", pc });
	loadFakeTables(svc);
	const win = initPriestBook(svc, makeWindow("GUIPR:2"));
	const spent = win.getControl(3);
	const confirm = openPriestSpellUnmemorizeWindow(spent, svc);

	assert.equal(confirm.getControl(0).value, 0);
	assert.equal(confirm.getControl(3).text, "S11824");
	assert.equal(confirm.getControl(0).text, "S17507");
	assert.equal(confirm.getControl(1).text, "S13727");
	assert.deepEqual(confirm.getControl(0).hotkeys, [
		{ key: GEM_KEY.RETURN, modifiers: 0, global: true },
	]);
	assert.deepEqual(confirm.getControl(1).hotkeys, [
		{ key: GEM_KEY.ESCAPE, modifiers: 0, global: true },
	]);
	confirm.getControl(0).actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 0);
	assert.deepEqual(svc.sounds, ["GAM_44"]);
	assert.equal(confirm.closed, true);
	assert.notEqual(spent.animation, null);

	const cancel = openPriestSpellUnmemorizeWindow(spent, svc);
	cancel.getControl(1).actions.get(ControlAction.Click)();
	assert.equal(cancel.closed, true);

	const deadRemove = openPriestSpellRemoveWindow(svc);
	assert.equal(deadRemove.modal, ModalShadow.Gray);
	assert.equal(deadRemove.getControl(3).text, "S11824");
	assert.notEqual(deadRemove.getControl(0).actions.get(ControlAction.Click) ?? null, null);
});

test("priest pages hide sorcerer slots and disable classes with no priest book (:99–105)", () => {
	const pc = makePriest([]);
	const svc = makeSvc({ gameType: "bg2ee", pc });
	loadFakeTables(svc);

	pc.getStat = () => 19;
	const sorcererWin = initPriestBook(svc, makeWindow("GUIPR:2"));
	for (let i = 0; i < 12; i++) {
		const flags = sorcererWin.getControl(3 + i).flags;
		assert.equal(flags & ViewFlags.Invisible, ViewFlags.Invisible);
		assert.equal(flags & ViewFlags.Disabled, ViewFlags.Disabled);
	}

	pc.getStat = () => 2;
	const monkWin = initPriestBook(svc, makeWindow("GUIPR:2"));
	assert.equal(monkWin.disabledState, true);
});

test("GUIPR confirmation removes the selected spell and refreshes the owning book", () => {
	const pc = makePriest(["SPPR112"]);
	const svc = makeSvc({ gameType: "bg2ee", pc });
	loadFakeTables(svc);
	const win = initPriestBook(svc, makeWindow("GUIPR:2"));
	const confirm = openPriestSpellRemoveWindow(svc);
	const remove = confirm.getControl(0);
	remove.setValue(0);
	remove.actions.get(ControlAction.Click)();
	assert.equal(confirm.closed, true);
	assert.equal(pc.spellbook.getKnownSpellsCount(IE_SPELL_TYPE_PRIEST, 0), 0);
	assert.equal(win.getControl(27).actions.get(ControlAction.Click) ?? null, null);
});

test("BG2:EE stock GUIMG/GUIPR open, repage and restore the HUD", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const {
		bindActionsWindow,
		bootEngine,
		CHUImporter,
		createWindowFromChu,
		EventMgr,
		extToType,
		getScriptingView,
		parseChu,
		selectionChanged,
		SV_HEIGHT,
		SV_WIDTH,
		togglePriestWindow,
		toggleSpellWindow,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
	} = await import("../src/index.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	// No start flow in this harness: drop the script Interface::Init armed (Interface.cpp:408)
	// so the first HandleFlags pass does not run Start.OnLoad over the test's HUD.
	eng.clearNextScript();
	await eng.loadCampaignTemplate();
	resetCommonTables();
	try {
		const tables = loadCommonTables({
			gameType: eng.gameType,
			loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
			hasResource: (name, type) => eng.gameData.exists(name, type, true),
		});
		assert.ok(tables.Classes && tables.ClassSkills && tables.ClassText);

		let now = 0;
		const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
		manager.setEventMgr(events);
		viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
		manager.setGUIFactory(
			new CHUImporter({
				windowManager: manager,
				getString: (ref) => eng.getString(ref),
				getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
				getButtonFont: () => eng.getButtonFont?.() ?? null,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
				scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
				hasFeature: eng.gameData.services.hasFeature,
				getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
			}),
		);

		const pack = "GUIW10";
		const bytes = eng.scheduler.getBytesSync(pack, extToType("chu"));
		assert.ok(bytes, "stock BG2:EE GUIW10 is mounted");
		const chu = parseChu(bytes, pack);
		const createHudWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: (ref) => eng.getString(ref),
					getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
					getButtonFont: () => eng.getButtonFont?.() ?? null,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
					scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
					hasFeature: eng.gameData.services.hasFeature,
				},
			);
		const menu = createHudWindow(0);
		const actions = createHudWindow(3);
		const messages = createHudWindow(12);
		menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
		actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
		messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
		menu.setFlags(WindowFlags.Borderless, BitOp.OR);
		actions.setFlags(WindowFlags.Borderless, BitOp.OR);
		messages.setFlags(WindowFlags.Borderless, BitOp.OR);
		viewAddAlias(menu, "OPTWIN", 0, true);
		viewAddAlias(actions, "ACTWIN", 0, true);
		viewAddAlias(messages, "MSGWIN", 0, true);
		const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

		const mage = eng.createPartyMember({ classId: 1, level: 5, name: "MAGE" });
		const sorcerer = eng.createPartyMember({ classId: 19, level: 5, name: "SORCERER" });
		const mageSpells = ["SPWI112", "SPWI102"].map((ref) => eng.gameData.getSpell(ref, true));
		mageSpells.sort((a, b) => {
			const first = eng.getString(a.SpellName);
			const second = eng.getString(b.SpellName);
			return first < second ? -1 : first > second ? 1 : 0;
		});
		const [mageSpell, keptSpell] = mageSpells;
		for (const spell of [keptSpell, mageSpell])
			mage.spellbook.addKnownSpell(new CREKnownSpell(spell.Name, 0, IE_SPELL_TYPE_WIZARD));
		eng.game.joinParty(mage);
		eng.game.joinParty(sorcerer);
		const wizard = IE_SPELL_TYPE_WIZARD;
		for (const ref of ["SPWI112", "SPWI114", "SPWI115"])
			sorcerer.spellbook.addKnownSpell(new CREKnownSpell(ref, 0, wizard));
		sorcerer.spellbook.setMemorizableSpellsCount(6, wizard, 0);
		sorcerer.spellbook.chargeAllSpells();
		assert.equal(eng.game.selectActor(mage, true, 1 /* SELECT_REPLACE */), true);
		assert.equal(eng.game.selectPCSingle(mage.InParty), true);
		bindActionsWindow(actions, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: true,
			getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
			getString: (ref) => eng.getString(ref),
			gc: eng.control,
			vars: eng.dictionary,
			spellCast: () => false,
			useItem: () => false,
			playSound: () => false,
		});

		const gamePause = (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			const on = mode === 2 ? !eng.isPaused() : mode === 1;
			eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		};
		const getSingleSelection = () => eng.game.getSelectedPCSingle();
		const svc = {
			gs: eng.guiScript,
			game: eng.game,
			gameData: eng.gameData,
			gameType: eng.gameType,
			isEE: true,
			getVar: (name) => eng.guiScript.getVar(name),
			setVar: (name, value) => eng.guiScript.setVar(name, value),
			SetToken: (name, value) => eng.guiScript.setToken(name, value),
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
			getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
			getView: (name) => views[name] ?? null,
			loadWindow: (id, packName, pos) => manager.loadWindow(id, packName, pos),
			gameControl: eng.control,
			gamePause,
			gameGetSelectedPCSingle: getSingleSelection,
			gameGetFirstSelectedPC: () => eng.game.getFirstSelectedPC(),
			gameSelectPCSingle(selection) {
				return eng.game.selectPCSingle(Number.isInteger(selection) ? selection : selection.InParty);
			},
			getSingleSelection,
			getGameTime: () => eng.game.gameTime,
			updatePortraitWindow: () => false,
			closeContainerWindow: () => false,
			playSound: () => false,
		};
		let selectionEvents = 0;
		eng.guiHooks.selectionChanged = () => {
			selectionEvents++;
			selectionChanged(svc);
		};

		assert.equal(gamePause(3, 1), 0, "query does not unpause");
		assert.equal(eng.isPaused(), false);
		eng.guiScript.setVar("MageSpellLevel", 0);
		const mageButton = menu.getControl(5);
		toggleSpellWindow(mageButton, svc);
		const book = getScriptingView("WIN_TOP", 0);
		assert.equal(book.windowId, 2, "mage page");
		assert.equal(eng.isPaused(), true);
		assert.equal(manager.gameWin.isDisabled(), true);
		assert.equal(actions.isVisible(), false);
		assert.equal(messages.isVisible(), false);
		assert.equal(mageButton.state, ButtonState.SELECTED);
		assert.equal(eng.guiScript.getVar("OPTBTN"), 5);
		assert.equal(book.getControl(61).value, 0, "EE level-radio offset");
		assert.equal(book.getControl(3).frame.x, 66, "EE memorized-slot layout");
		assert.equal(book.getControl(0x10000033).frame.y, 600, "the word over the row (BOOKLABEL-1)");
		assert.equal(book.getControl(3).frame.y, 647);
		assert.equal(
			book.getControl(27).supportsAction(ControlAction.Click),
			true,
			"known spell is live",
		);
		assert.notEqual(mageSpell.SpellDesc, 0xffffffff, "mage description strref imported");
		const mageDescription = eng.getString(mageSpell.SpellDesc);
		assert.ok(mageDescription.length > 0, "mage description resolves to text");
		assert.equal(book.getControl(27).tooltip, eng.getString(mageSpell.SpellName));

		// BOOKROOM-1: 25 spells of level 3 can be learned and the page has 24 buttons.
		const third = getMageSpells(0, 0x11, 3, svc).filter(({ type }) => type);
		assert.equal(third.length, 25);
		for (const { ref } of third)
			mage.spellbook.addKnownSpell(new CREKnownSpell(ref, 2, IE_SPELL_TYPE_WIZARD));
		mage.spellbook.setMemorizableSpellsCount(1, IE_SPELL_TYPE_WIZARD, 2);
		mageNextLevelPress(svc);
		mageNextLevelPress(svc);
		const names = third.map(({ spell }) => eng.getString(spell.SpellName)).sort();
		const added = book.getControl(300 + 24);
		assert.equal(added.tooltip, names.at(-1));
		assert.equal(added.frame.x, book.getControl(35).frame.x, "under the left page's third row");
		assert.ok(added.frame.y > book.getControl(35).frame.y);
		added.performAction(ControlAction.Click);
		const [chosen] = mage.spellbook.spells[IE_SPELL_TYPE_WIZARD][2].memorizedSpells;
		assert.equal(eng.getString(eng.gameData.getSpell(chosen.SpellResRef).SpellName), names.at(-1));
		magePrevLevelPress(svc);
		magePrevLevelPress(svc);
		assert.equal(added.supportsAction(ControlAction.Click), false, "empty on the other pages");
		// SPELLPICK-1: no nameless part of another spell among the choices
		for (let level = 1; level <= 9; level++)
			for (const { ref, spell } of getMageSpells(0, 0x11, level, svc))
				assert.ok(eng.getString(spell.SpellName), ref);

		const bookIndex = book.getControl(27).getValue();
		assert.ok(bookIndex > 0, "the first displayed spell has a different storage index");
		assert.equal(
			mage.spellbook.getKnownSpell(IE_SPELL_TYPE_WIZARD, 0, bookIndex).SpellResRef,
			mageSpell.Name,
		);
		const click = (button, mouse = GEM_MB.ACTION) => {
			now += 500;
			const point = button.convertPointToScreen(new Point(button.frame.w / 2, button.frame.h / 2));
			events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, true));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, false));
		};
		click(book.getControl(27), GEM_MB.MENU);
		const info = manager.modalWindow();
		assert.equal(info.windowId, 3, "spell information page");
		assert.equal(info.modalShadow, ModalShadow.Gray);
		assert.equal(info.getControl(3).text, mageDescription);
		assert.ok(info.getControl(3).text.length > 0, "mage information text is visible");
		click(info.getControl(6));
		const remove = manager.modalWindow();
		assert.equal(remove?.windowId, 101, "Erase opens the stock confirmation");
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, false));
		assert.ok(manager.modalWindow() === info, "Cancel returns to the selected spell description");
		assert.ok(mage.spellbook.knowSpell(mageSpell.Name));
		click(info.getControl(6));
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
		assert.equal(
			mage.spellbook.knowSpell(mageSpell.Name),
			false,
			"Erase removes the displayed spell",
		);
		assert.ok(mage.spellbook.knowSpell(keptSpell.Name), "Erase keeps the other spell");
		assert.equal(book.getControl(27).tooltip, eng.getString(keptSpell.SpellName));
		click(book.getControl(27), GEM_MB.MENU);
		assert.ok(
			manager.modalWindow().getControl(2).picture,
			"the current mage spell supplies its icon",
		);
		click(manager.modalWindow().getControl(6));
		assert.equal(eng.game.selectPCSingle(sorcerer.InParty), true);
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
		assert.ok(
			mage.spellbook.knowSpell(keptSpell.Name),
			"a stale confirmation leaves the spell intact",
		);
		assert.equal(manager.modalWindow(), null);
		eng.updateGameLoop();
		assert.equal(selectionEvents, 1, "selection event reaches the GUI");
		assert.equal(eng.game.getSelectedPCSingle(), sorcerer);
		assert.equal(
			getScriptingView("WIN_TOP", 0).windowId,
			8,
			"selection event swaps to sorcerer page",
		);
		assert.equal(eng.isPaused(), true);
		const shared = getScriptingView("WIN_TOP", 0);
		// SORCBOOK-1: no known-spell slot lies on another, and the captions stand on the page.
		const slots = Array.from({ length: 24 }, (_, i) => shared.getControl(27 + i)).filter(Boolean);
		assert.equal(slots.length, 24);
		for (const [i, slot] of slots.entries())
			for (const other of slots.slice(i + 1))
				assert.equal(slot.frame.intersectsRegion(other.frame), false, `${i} overlaps`);
		assert.ok(shared.getControl(0x10000032).frame.y < slots[0].frame.y, "level above the spells");
		assert.ok(shared.getControl(0x10000040).frame.y >= 648, "casts left in the strip below");
		const pool = () => sorcerer.spellbook.getMemorizedSpellsCount(wizard, 0, false);
		assert.equal(pool(), 18);
		for (const id of [27, 28, 29]) {
			const spell = shared.getControl(id);
			click(spell);
			assert.equal(pool(), 18, "inspecting a shared book cannot add spent copies");
			assert.equal(shared.getControl(0x10000040).queryText(), `${eng.getString(61256)} 6/6`);
			click(spell, GEM_MB.MENU);
			const info = manager.modalWindow();
			assert.equal(info?.windowId, 3);
			assert.equal(info.getControl(0x0fffffff).queryText(), spell.tooltip);
			click(info.getControl(5));
		}
		assert.equal(actions.isVisible(), false, "sorcerer repage stays decluttered");
		assert.equal(messages.isVisible(), false, "sorcerer repage stays decluttered");
		assert.equal(eng.game.selectPCSingle(mage.InParty), true);
		eng.updateGameLoop();
		assert.equal(
			getScriptingView("WIN_TOP", 0).windowId,
			2,
			"selection event swaps back to mage page",
		);
		assert.equal(actions.isVisible(), false, "mage repage stays decluttered");
		assert.equal(messages.isVisible(), false, "mage repage stays decluttered");

		getScriptingView("WIN_TOP", 0).close();
		assert.equal(getScriptingView("WIN_TOP", 0), null);
		assert.equal(eng.isPaused(), false, "prior pause state restored");
		assert.equal(manager.gameWin.isDisabled(), false);
		assert.equal(actions.isVisible(), true);
		assert.equal(messages.isVisible(), true);
		assert.equal(mageButton.state, ButtonState.UNPRESSED);
		// The date tokens are no longer a side effect of the host's window refresh: they come
		// from the ported GUICommon.SetGamedaysAndHourToken through Clock.js's UpdateClock
		// (Clock.py:48–51), pinned by r2077-clock-date-tokens.test.js.

		const cleric = eng.createPartyMember({ classId: 5, level: 5, name: "CLERIC" });
		cleric.spellbook.addKnownSpell(new CREKnownSpell("SPPR103", 0, IE_SPELL_TYPE_PRIEST));
		eng.game.joinParty(cleric);
		assert.equal(eng.game.selectActor(cleric, true, 1 /* SELECT_REPLACE */), true);
		assert.equal(eng.game.selectPCSingle(cleric.InParty), true);
		eng.guiScript.setVar("PriestSpellLevel", 0);
		const priestButton = menu.getControl(6);
		togglePriestWindow(priestButton, svc);
		refreshPriestLevel(svc);
		const priestBook = getScriptingView("WIN_TOP", 0);
		assert.equal(priestBook.windowId, 2, "priest page");
		assert.equal(priestBook.getControl(55).value, 0, "seven level radios start at 55");
		assert.equal(priestBook.getControl(3).frame.x, 66, "EE memorized-slot layout");
		assert.equal(priestBook.getControl(0x10000033).frame.y, 600);
		assert.equal(priestBook.getControl(3).frame.y, 647);
		assert.equal(
			priestBook.getControl(27).supportsAction(ControlAction.Click),
			true,
			"priest known spell is live",
		);
		const priestSpell = eng.guiScript.gameData.getSpell("SPPR103", true);
		const priestDescription = eng.getString(priestSpell.SpellDesc);
		assert.ok(priestDescription.length > 0, "priest description resolves to text");
		assert.equal(priestBook.getControl(27).tooltip, eng.getString(priestSpell.SpellName));
		assert.equal(eng.isPaused(), true);
		assert.equal(priestButton.state, ButtonState.SELECTED);
		assert.equal(eng.guiScript.getVar("OPTBTN"), 6);

		// BOOKROOM-1: a cleric of level 20 with a wisdom of 23 has 13 slots of level 4. All are on
		// the paper, and the last is a real one: a click takes its spell out.
		const divine = cleric.spellbook;
		const own = divine.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false);
		divine.setMemorizableSpellsCount(14, IE_SPELL_TYPE_PRIEST, 0);
		const cure = divine.getKnownSpell(IE_SPELL_TYPE_PRIEST, 0, 0);
		for (let i = 0; i < 14; i++) divine.memorizeSpell(cure, false);
		assert.equal(divine.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 14);
		updatePriestWindow(priestBook, svc);
		const last = priestBook.getControl(200 + 13);
		assert.ok(last.frame.x > priestBook.getControl(200 + 12).frame.x);
		assert.ok(last.frame.x + last.frame.w <= 66 + 736, "on the paper");
		assert.equal(last.tooltip, eng.getString(priestSpell.SpellName));
		last.performAction(ControlAction.Click);
		assert.equal(divine.getMemorizedSpellsCount(IE_SPELL_TYPE_PRIEST, 0, false), 13);
		divine.setMemorizableSpellsCount(own, IE_SPELL_TYPE_PRIEST, 0);
		divine.spells[IE_SPELL_TYPE_PRIEST][0].memorizedSpells.length = 0;
		updatePriestWindow(priestBook, svc);
		assert.equal(last.supportsAction(ControlAction.Click), false, "an unused slot is empty");
		assert.equal(priestBook.getControl(3).frame.x, 66);

		priestBook.getControl(27).performAction(ControlAction.RightClick);
		const priestInfo = manager.modalWindow();
		assert.equal(priestInfo.windowId, 3);
		assert.ok(priestInfo.getControl(2).picture, "the current priest spell supplies its icon");
		assert.ok(
			priestInfo.eventProxy === priestInfo.getControl(3).getEventProxy(),
			"the window resolves the text area's event proxy",
		);
		assert.equal(priestInfo.getControl(3).text, priestDescription);
		assert.ok(priestInfo.getControl(3).text.length > 0, "priest information text is visible");
		priestInfo.close();
		priestBook.close();
		assert.equal(getScriptingView("WIN_TOP", 0), null);
		assert.equal(eng.isPaused(), false);
		assert.equal(priestButton.state, ButtonState.UNPRESSED);
		assert.equal(actions.isVisible(), true);
		assert.equal(messages.isVisible(), true);
	} finally {
		resetCommonTables();
	}
});
