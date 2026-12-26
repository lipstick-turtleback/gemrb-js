// SPDX-License-Identifier: GPL-2.0-or-later
// r2037 — PST's floating menu (`GUIScripts/pst/FloatMenuWindow.py`).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { TargetMode } from "../src/core/GUI/GameControl.js";
import { WindowAction, WindowFlags } from "../src/core/GUI/Window.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { ACT } from "../src/core/Scriptable/PCStatStruct.js";
import { setSelectionChangeHandler } from "../src/GUIScripts/GUICommonWindows.js";
import {
	decodeSpellIndex,
	doSingleAction,
	floatMenuNextItem,
	floatMenuPreviousItem,
	floatMenuSelectDialog,
	floatMenuSelectItems,
	floatMenuSelectNextPC,
	floatMenuSelectPreviousPC,
	floatMenuSelectSpells,
	floatMenuSelectWeapons,
	getFloatMenuIndex,
	getFloatMenuMode,
	getFloatMenuSelected,
	getFloatMenuWindow,
	getSpellList,
	getSpellType,
	MENU_MODE,
	openFloatMenuWindow,
	refreshSpellList,
	resetFloatMenuWindow,
	resetMenuState,
	selectItem,
	updateFloatMenuGroupAction,
	updateFloatMenuItem,
	updateFloatMenuSpell,
	useItem,
	useSpell,
	useWeapon,
} from "../src/GUIScripts/pst/FloatMenuWindow.js";

/** A control with the surface the GUIScript helpers touch. */
function makeControl(id) {
	const ctl = {
		id,
		flags: 0,
		state: ButtonState.UNPRESSED,
		text: "",
		tooltip: "",
		images: {},
		actions: {},
		vars: {},
		value: id,
		removed: false,
		hotKey: null,
		anchor: null,
		picture: null,
		pushOffset: null,
	};
	ctl.setFlags = (flags, op) => {
		if (op === BitOp.OR) ctl.flags |= flags;
		else if (op === BitOp.NAND) ctl.flags &= ~flags;
		else if (op === BitOp.AND) ctl.flags &= flags;
		else ctl.flags = flags;
	};
	ctl.setAction = (action, fn) => {
		ctl.actions[action] = fn;
	};
	ctl.setTooltip = (text) => {
		ctl.tooltip = text;
	};
	ctl.setText = (text) => {
		ctl.text = text;
	};
	ctl.setState = (state) => {
		ctl.state = state;
	};
	ctl.setPicture = (picture) => {
		ctl.picture = picture;
	};
	ctl.setImage = (slot, image) => {
		ctl.images[slot] = image;
	};
	ctl.setFont = (font) => {
		ctl.font = font;
	};
	ctl.setPushOffset = (x, y) => {
		ctl.pushOffset = [x, y];
	};
	ctl.setAnchor = (x, y) => {
		ctl.anchor = [x, y];
	};
	ctl.setHotKey = (key, mod, global) => {
		ctl.hotKey = [key, mod, global];
	};
	ctl.bindDictVariable = (name, value) => {
		ctl.vars[name] = value;
		ctl.value = value;
	};
	ctl.getValue = () => ctl.value;
	ctl.removeFromSuperview = () => {
		ctl.removed = true;
	};
	ctl.clearScriptingRefs = () => {};
	return ctl;
}

const GUIWORLD_CONTROLS = Array.from({ length: 20 }, (_, i) => i);

function makeWindow(ids = GUIWORLD_CONTROLS) {
	const controls = new Map(ids.map((id) => [id, makeControl(id)]));
	const win = {
		controls,
		flags: 0,
		closed: false,
		frameOrigin: null,
		tooltip: "",
		handlers: {},
		getControl: (id) => controls.get(id) ?? null,
		setFlags(flags, op) {
			win.flags = op === BitOp.OR ? win.flags | flags : flags;
		},
		setEventHandler(event, fn) {
			win.handlers[event] = fn;
		},
		setFrameOrigin(point) {
			win.frameOrigin = point;
		},
		setTooltip(text) {
			win.tooltip = text;
		},
		close() {
			win.closed = true;
			win.handlers[WindowAction.Closed]?.();
		},
	};
	return win;
}

/** A stand-in for `GemRB`'s game-data side (BAMs, SPLs, items, 2DAs). */
function makeGs({ spells = {}, items = {}, tables = {} } = {}) {
	const bam = (resref) => ({
		resref,
		cycles: [{ FramesCount: 4 }],
		getFrame: (frame, cycle) => ({ resref, frame, cycle }),
	});
	return {
		getString: (ref) => `STR:${ref}`,
		getGame: () => ({ slotTable: { querySlot: (idx) => idx } }),
		gameData: {
			getFactoryResource: (ref) => bam(ref),
			getSpell: (ref) => spells[String(ref).toLowerCase()] ?? null,
			getItem: (ref) => items[String(ref).toUpperCase()] ?? null,
			freeItem() {},
			loadTable: (name) => tables[name] ?? null,
			getAnySprite: (ref, pal, which) => ({ ref, pal, which }),
		},
		// guibtact rows: index = the ACT_* id, event = the SetActionIcon handler suffix.
		_actionButtons: Array.from({ length: 64 }, (_, i) => ({
			cycles: [0, 1, 2, 3],
			tooltip: 1000 + i,
			resref: `GUIBTACT${i}`,
			event: "Defend",
		})),
	};
}

/** The shape of an engine `Item` for SetItemIcon (which 6 = an ext header's UseIcon). */
function makeItem({ stack = 1, name = 11, identified = 22, icon = "ICON" } = {}) {
	return {
		MaxStackAmount: stack,
		ItemName: name,
		ItemNameIdentified: identified,
		getExtHeader: () => ({ UseIcon: icon }),
	};
}

function makeSvc({
	pc = {
		getStat: () => 0,
		name: "TNO",
		inventory: { getSlotItem: () => null },
		PCStats: { getHeaderForSlot: () => -1 },
	},
	partySize = 1,
	selected = [1],
	gs = makeGs(),
	touch = false,
	nullWindows = [],
} = {}) {
	const calls = {
		pause: [],
		targetMode: [],
		spellCast: [],
		UseItem: [],
		equip: [],
		select: [],
		selectSingle: [],
	};
	const svc = {
		gameType: "pst",
		gs,
		calls,
		window: null,
		vars: new Map(),
		gameGetFirstSelectedPC: () => pc,
		gamePause: (state, which) => calls.pause.push([state, which]),
		gameControlSetTargetMode: (mode) => calls.targetMode.push(mode),
		loadWindow: (id, pack) => {
			svc.loadedWindow = [id, pack];
			if (nullWindows.includes(`${pack}:${id}`)) return null; // the page's own "missing" arm
			svc.window = makeWindow();
			return svc.window;
		},
		getPartySize: () => partySize,
		gameIsPCSelected: (id) => selected.includes(id),
		gameSelectPCSingle: (id) => calls.selectSingle.push(id),
		gameSelectPC: (id, flags) => calls.select.push([id, flags]),
		getVar: (name) => svc.vars.get(name) ?? null,
		setVar: (name, value) => {
			svc.vars.set(name, value);
		},
		spellCast: (...args) => calls.spellCast.push(args),
		UseItem: (...args) => calls.UseItem.push(args),
		SetEquippedQuickSlot: (...args) => calls.equip.push(args),
		getItem: (ref) => gs.gameData.getItem(ref),
		freeItem() {},
		getSpell: (ref) => gs.gameData.getSpell(ref),
		getSystemVariable: (index) => (touch && index === 4 ? 1 : 0),
		gameData: gs.gameData,
	};
	return svc;
}

function reset(svc) {
	resetFloatMenuWindow();
	setSelectionChangeHandler(null, svc ?? { gameGetFirstSelectedPC: () => null });
}

test("the module constants are the Python ones (:26–55)", () => {
	assert.deepEqual(
		{ ...MENU_MODE },
		{ SINGLE: 0, GROUP: 1, WEAPONS: 2, ITEMS: 3, SPELLS: 4, ABILITIES: 5, DIALOG: 6 },
	);
	reset();
	assert.equal(getFloatMenuWindow(), null);
	assert.equal(getFloatMenuMode(), MENU_MODE.SINGLE);
	assert.equal(getFloatMenuSelected(), null);
	assert.equal(getSpellType(), null);
	assert.deepEqual(getSpellList(), []);
});

test("no selected PC means no wheel, no pause (:117–118)", () => {
	const svc = makeSvc();
	svc.gameGetFirstSelectedPC = () => null;
	reset(svc);
	openFloatMenuWindow(svc, 10, 20);
	assert.deepEqual(svc.calls.pause, []);
	assert.equal(svc.window, null);
});

test("the wheel pauses, clears the target mode and loads GUIWORLD 3 (:120–129)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc, 10, 20);
	assert.deepEqual(svc.calls.pause, [[true, 0]]);
	assert.deepEqual(svc.calls.targetMode, [TargetMode.None]);
	assert.deepEqual(svc.loadedWindow, [3, "GUIWORLD"]);
	const win = getFloatMenuWindow();
	assert.equal(win, svc.window);
	assert.ok(win.flags & WindowFlags.Draggable);
	assert.ok(win.flags & WindowFlags.AlphaChannel);
	assert.deepEqual([win.frameOrigin.x, win.frameOrigin.y], [10, 20]);
	assert.equal(win.tooltip, "STR:8199");
	assert.equal(typeof win.handlers[WindowAction.Closed], "function");
	assert.equal(typeof win.handlers[WindowAction.LostFocus], "function");
});

test("the mode buttons take their tooltips, the handles ignore events (:131–177)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	const win = svc.window;
	const tooltips = [
		[1, 8191],
		[2, 8192],
		[3, 8193],
		[4, 8194],
		[5, 8195],
	];
	for (const [id, ref] of tooltips) {
		assert.equal(win.getControl(id).tooltip, `STR:${ref}`);
		assert.equal(typeof win.getControl(id).actions[ControlAction.Click], "function");
	}
	for (const id of [11, 12]) assert.ok(win.getControl(id).flags & (1 << 28), `handle ${id}`);
	assert.equal(win.getControl(13).tooltip, "STR:8197");
	assert.equal(win.getControl(14).tooltip, "STR:8198");
	assert.deepEqual(win.getControl(13).hotKey, [GEM_KEY.LEFT, 0, true]);
	assert.deepEqual(win.getControl(14).hotKey, [GEM_KEY.RIGHT, 0, true]);
	win.getControl(0).actions[ControlAction.RightClick]();
	assert.equal(win.closed, true, "the portrait's right press closes (:134)");
});

test("controls 6–10 are deleted; the five slots are anchored NUMBER buttons (:179–191)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	const win = svc.window;
	for (const id of [6, 7, 8, 9, 10])
		assert.equal(win.getControl(id).removed, true, `control ${id}`);
	for (let i = 0; i < 5; i++) {
		const slot = win.getControl(15 + i);
		assert.ok(slot.flags & ButtonFlags.ALIGN_RIGHT);
		assert.ok(slot.flags & ButtonFlags.ALIGN_BOTTOM);
		assert.ok(slot.flags & ButtonFlags.ANCHOR);
		assert.deepEqual(slot.anchor, [4, 1], "PST pulls the inset to y=1 (:816)");
		assert.deepEqual(slot.pushOffset, [0, 0]);
		assert.equal(slot.vars.ItemButton, i);
	}
});

test("one selected PC starts in SINGLE, a group in GROUP with slot 4 (:193–203)", () => {
	let svc = makeSvc({ partySize: 1, selected: [1] });
	reset(svc);
	openFloatMenuWindow(svc);
	assert.equal(getFloatMenuMode(), MENU_MODE.SINGLE);
	assert.equal(getFloatMenuSelected(), null);

	svc = makeSvc({ partySize: 3, selected: [1, 2] });
	reset(svc);
	openFloatMenuWindow(svc);
	assert.equal(getFloatMenuMode(), MENU_MODE.GROUP);
	assert.equal(getFloatMenuSelected(), 4);
});

test("the SINGLE wheel paints five page buttons with their strrefs (:273–293)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	const win = svc.window;
	const expected = [
		["AMMAP", 41625],
		["AMJRNL", 41623],
		["AMINVNT", 41601],
		["AMSTAT", 4707],
		["AMSPLL", 4709],
	];
	for (let i = 0; i < 5; i++) {
		const slot = win.getControl(15 + i);
		assert.equal(slot.images[ButtonImage.Unpressed]?.resref, expected[i][0], `slot ${i}`);
		assert.equal(slot.tooltip, `STR:${expected[i][1]}`);
		assert.equal(slot.text, "");
		assert.equal(slot.state, ButtonState.ENABLED);
		assert.equal(slot.picture, null);
		assert.equal(typeof slot.actions[ControlAction.Click], "function");
	}
});

test("DoSingleAction opens the wheel first and the records press reaches GUIREC (:73–90)", () => {
	// wave-17 S6-11: the records press used to log "PST's GUIREC is not ported yet" and drop the
	// press although `openRecordsWindow` was imported in this very file. It now loads GUIREC:3; the
	// stub answers no window for it so the page's own initer stays out of the way.
	const svc = makeSvc({ nullWindows: ["GUIREC:3"] });
	reset(svc);
	assert.doesNotThrow(() => doSingleAction(svc, { value: 3, getValue: () => 3 }));
	assert.deepEqual(svc.calls.pause, [[true, 0]], "the press re-opened the wheel");
	assert.deepEqual(svc.loadedWindow, [3, "GUIREC"], ":83 GUIREC.OpenRecordsWindow()");
	assert.equal(svc.window.closed, false);
	// an index past the table is a no-op after the reopen
	assert.doesNotThrow(() => doSingleAction(svc, { value: 9, getValue: () => 9 }));
});

test("the GROUP wheel binds the action bar's rows and closes before acting (:295–310)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	const win = svc.window;
	for (let i = 0; i < 5; i++) updateFloatMenuGroupAction(svc, i);
	// slot 0 is ACT.DEFEND (14), slot 4 is ACT.SEARCH (22)
	assert.equal(win.getControl(15).images[ButtonImage.Unpressed]?.resref, `GUIBTACT${ACT.DEFEND}`);
	assert.equal(win.getControl(15).tooltip, `STR:${1000 + ACT.DEFEND}`);
	assert.equal(win.getControl(15).state, ButtonState.ENABLED);
	assert.equal(typeof win.getControl(15).actions[ControlAction.Click], "function");
	assert.equal(win.getControl(19).images[ButtonImage.Unpressed]?.resref, `GUIBTACT${ACT.SEARCH}`);
	// the press closes the wheel and then runs the action
	win.getControl(15).actions[ControlAction.Click]();
	assert.equal(win.closed, true);
});

test("the WEAPONS wheel paints quick slots 10+i, the Guard slot and identified items (:334–375)", () => {
	const items = { SW1H01: makeItem({ stack: 5, identified: 22 }) };
	const gs = makeGs({ items });
	const slots = [
		null,
		{ ItemResRef: "SW1H01", Flags: IE_INV_ITEM.IDENTIFIED, Usages: [3, 0, 0] },
		null,
		{ ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] },
		null,
	];
	const actor = {
		getStat: () => 0,
		name: "TNO",
		inventory: { getSlotItem: (slot) => (slot >= 10 && slot < 15 ? slots[slot - 10] : null) },
		PCStats: { getHeaderForSlot: () => -1 },
	};
	const svc = makeSvc({ gs });
	svc.gameGetFirstSelectedPC = () => actor;
	reset(svc);
	openFloatMenuWindow(svc);
	const win = svc.window;
	for (let i = 0; i < 5; i++) updateFloatMenuItem(svc, actor, i, 1);
	// i=1 carries the identified stack; i=4 is the Guard press, which repaints **slot 0**
	// (Python calls UpdateFloatMenuGroupAction(0), :363), so the wheel always ends with
	// Guard in the first slot.
	assert.equal(win.getControl(16).picture?.ref, "ICON", "SetItemIcon(..., 6)");
	assert.equal(win.getControl(16).text, "3", "MaxStackAmount > 1 prints Usages0");
	assert.equal(win.getControl(16).tooltip, "STR:22", "the identified name wins (:376–380)");
	assert.equal(win.getControl(16).state, ButtonState.ENABLED);
	assert.equal(win.getControl(17).state, ButtonState.DISABLED, "unidentified clears the slot");
	assert.equal(win.getControl(15).images[ButtonImage.Unpressed]?.resref, `GUIBTACT${ACT.DEFEND}`);
	assert.equal(win.getControl(15).tooltip, `STR:${1000 + ACT.DEFEND}`);
});

test("SelectItem toggles like a radio/check hybrid; touch closes the wheel (:378–390)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	selectItem(svc, { value: 2 });
	assert.equal(getFloatMenuSelected(), 2);
	selectItem(svc, { value: 2 });
	assert.equal(getFloatMenuSelected(), null);

	const touchSvc = makeSvc({ touch: true });
	reset(touchSvc);
	openFloatMenuWindow(touchSvc);
	selectItem(touchSvc, { value: 1 });
	assert.equal(touchSvc.window.closed, true);
});

test("refreshSpellList picks the book and publishes Type/QSpell (:312–332)", () => {
	const tables = {
		clastext: {
			findTableValue: () => 0,
			getRowName: () => "MAGE",
			getColumnIndex: (c) => (c === "LOWER" ? 0 : -1),
			queryField: () => "0",
		},
		clskills: (() => {
			const columns = ["CLERICSPELL", "BOOKTYPE"];
			const row = { CLERICSPELL: "*", BOOKTYPE: "1" };
			return {
				getRowIndex: () => 0,
				getColumnIndex: (name) => columns.indexOf(name),
				queryField: (_row, col) => row[columns[col]] ?? "",
			};
		})(),
	};
	const gs = makeGs({ tables });
	const svc = makeSvc({ gs });
	reset(svc);
	const pc = { getStat: () => 0, spellbook: { spells: [] } };
	refreshSpellList(svc, pc, false);
	assert.equal(getSpellType(), 1 << 1, 'CLERICSPELL "*" is the wizard book');
	assert.equal(svc.vars.get("Type"), 1 << 1);
	assert.equal(svc.vars.get("QSpell"), null);
	refreshSpellList(svc, pc, true);
	assert.equal(getSpellType(), 1 << 2, "innate (:314)");
});

test("the spell row paints the icon, memo count and the encoded Spell var (:392–427)", () => {
	const gs = makeGs({ spells: { sppr101: { SpellName: 77, SpellLevel: 1 } } });
	const svc = makeSvc({ gs });
	reset(svc);
	openFloatMenuWindow(svc);
	const win = svc.window;
	refreshSpellList(svc, { getStat: () => 0, spellbook: { spells: [] } }, true);
	const encoded = 4 + 1000 * (1 << 2);
	getSpellList().push({ SpellResRef: "SPPR101", MemoCount: 2, SpellIndex: encoded });
	updateFloatMenuSpell(svc, svc.gameGetFirstSelectedPC(), 0);
	const slot = win.getControl(15);
	assert.equal(slot.text, "2");
	assert.equal(slot.state, ButtonState.ENABLED);
	assert.ok(slot.flags & ButtonFlags.PICTURE);
	assert.equal(slot.vars.Spell, encoded);
	assert.deepEqual(decodeSpellIndex(encoded), { type: 1 << 2, index: 4 });
	updateFloatMenuSpell(svc, svc.gameGetFirstSelectedPC(), 4);
	assert.equal(win.getControl(19).state, ButtonState.DISABLED, "an empty row clears (:429)");
});

test("CHU-83: a class-9 thief with an empty page gets search/thieving/stealth (:419–425)", () => {
	const gs = makeGs({});
	const svc = makeSvc({ gs });
	reset(svc);
	openFloatMenuWindow(svc);
	const win = svc.window;
	// IE_CLASS is stat 232 (ie_stats.py); the port read the undefined `IE.CLASS`.
	const thief = { getStat: (stat) => (stat === IE.IE_CLASS ? 9 : 0), spellbook: { spells: [] } };
	refreshSpellList(svc, thief, true);
	for (let i = 0; i < 3; i++) {
		updateFloatMenuSpell(svc, thief, i);
		assert.equal(win.getControl(15 + i).state, ButtonState.ENABLED, `thief slot ${i}`);
	}
	updateFloatMenuSpell(svc, thief, 3);
	assert.equal(win.getControl(18).state, ButtonState.DISABLED, "only the first three (:419)");
	const fighter = { getStat: () => 2, spellbook: { spells: [] } };
	updateFloatMenuSpell(svc, fighter, 0);
	assert.equal(win.getControl(15).state, ButtonState.DISABLED, "a non-thief's empty row clears");
});

test("UseSpell/UseItem/UseWeapon read the selected row the Python way (:57–71)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	selectItem(svc, { value: 2 });
	useItem(svc);
	useWeapon(svc);
	useSpell(svc);
	const pc = svc.gameGetFirstSelectedPC();
	assert.deepEqual(svc.calls.UseItem.at(-1), [pc, 23, 0]);
	assert.deepEqual(svc.calls.equip.at(-1), [pc, 2]);
	// the double shift is upstream's own (:325 then :60)
	assert.deepEqual(svc.calls.spellCast.at(-1), [pc, 1 << getSpellType(), 2]);
});

test("closing the wheel unpauses, restores the handler and *uses* the selection (:97–115)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	floatMenuSelectItems(svc);
	selectItem(svc, { value: 1 });
	const uses = svc.calls.UseItem.length;
	svc.window.close();
	assert.deepEqual(svc.calls.pause.at(-1), [false, 0]);
	assert.equal(svc.calls.UseItem.length, uses + 1, "ITEMS mode uses on close (:104–105)");

	const svc2 = makeSvc();
	reset(svc2);
	openFloatMenuWindow(svc2);
	const before = svc2.calls.UseItem.length;
	svc2.window.close();
	assert.equal(svc2.calls.UseItem.length, before, "nothing selected uses nothing");
});

test("the pagers wrap for spells and stop for items (:513–535)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	resetMenuState(MENU_MODE.SPELLS);
	getSpellList().push(...Array.from({ length: 7 }, (_, i) => ({ SpellResRef: `s${i}` })));
	floatMenuPreviousItem(svc);
	assert.equal(getFloatMenuIndex(), 2, "len - SLOT_COUNT + 1, then the step (:517–519)");
	floatMenuNextItem(svc);
	assert.equal(getFloatMenuIndex(), 0, "the spell overflow wraps to 0");

	resetMenuState(MENU_MODE.ITEMS);
	floatMenuNextItem(svc);
	assert.equal(getFloatMenuIndex(), 1);
	floatMenuPreviousItem(svc);
	assert.equal(getFloatMenuIndex(), 0);
	floatMenuPreviousItem(svc);
	assert.equal(getFloatMenuIndex(), 0, "items stop at the first page");
});

test("the portrait pages the party with the upstream wraparound (:436–462)", () => {
	const svc = makeSvc({ partySize: 3 });
	reset(svc);
	// The port's GameGetFirstSelectedPC answers the actor; the slot arithmetic reads InParty
	// (a slot-returning fake hid the NaN, CHU-69).
	svc.gameGetFirstSelectedPC = () => ({ InParty: 3 });
	floatMenuSelectPreviousPC(svc);
	assert.deepEqual(svc.calls.selectSingle.at(-1), 1, "3 % 3 - 1 = -1 becomes 1 (:443–444)");
	svc.gameGetFirstSelectedPC = () => ({ InParty: 1 });
	floatMenuSelectNextPC(svc);
	assert.deepEqual(svc.calls.selectSingle.at(-1), 2);
	assert.deepEqual(svc.calls.select.at(-1), [2, 1]);
});

test("the mode switches arm the target mode; touch closes the dialog wheel (:476–511)", () => {
	const svc = makeSvc();
	reset(svc);
	openFloatMenuWindow(svc);
	floatMenuSelectWeapons(svc);
	assert.equal(getFloatMenuMode(), MENU_MODE.WEAPONS);
	assert.deepEqual(svc.calls.targetMode.at(-1), TargetMode.Attack);
	floatMenuSelectItems(svc);
	assert.equal(getFloatMenuMode(), MENU_MODE.ITEMS);
	floatMenuSelectSpells(svc);
	assert.equal(getFloatMenuMode(), MENU_MODE.ITEMS, "no BOOKTYPE row means the press returns");

	const touchSvc = makeSvc({ touch: true });
	reset(touchSvc);
	openFloatMenuWindow(touchSvc);
	floatMenuSelectDialog(touchSvc);
	assert.deepEqual(touchSvc.calls.targetMode.at(-1), TargetMode.Talk);
	assert.equal(touchSvc.window.closed, true, "touch closes instead of hovering (:480–481)");
});
