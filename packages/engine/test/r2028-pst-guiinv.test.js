// SPDX-License-Identifier: GPL-2.0-or-later
// r2028 — PST's inventory page (`GUIScripts/pst/GUIINV.py`) and the `SlotMap` arm of
// `InventoryCommon.UpdateSlot` (InventoryCommon.py:753–791, :816–818, :841–845).
//
// The page is built from `unhardcoded/avslots.2da` instead of the authored CHU layout:
// `UpdateInventoryWindow` installs the character's own row as `SlotMap` (:147–148) and then
// runs `UpdateSlot` for the 46 visible controls, which is where PST's three display laws
// live — a display slot may show another real slot's item, an inaccessible `-1` row shows
// nothing at all, and the first quick-weapon button shows the default weapon ("fists")
// when nothing is equipped. The 0-based `ItemButton` var and the blue/red border pair are
// pinned here too, because both are wire-level details of the same page.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { Window, WindowAction } from "../src/core/GUI/Window.js";
import { dragItem, releaseDraggedItem } from "../src/core/Interface.js";
import { IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import * as SharedGuiInv from "../src/GUIScripts/GUIINV.js";
import { getSlotMap, setSlotMap, updateSlot } from "../src/GUIScripts/InventoryCommon.js";
import * as PstGuiInv from "../src/GUIScripts/pst/GUIINV.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const { getPstInventoryState, initInventoryWindow, refreshInventoryWindow, resetPstInventory } =
	PstGuiInv;
const { onAutoEquip, updateInventoryWindow } = PstGuiInv;

/* ------------------------------------------------------------------ harness --- */

/** The authored header labels of the PST sheet (GUIINV.py:32–38). */
const LABEL_IDS = [
	0x10000039, 0x1000003a, 0x1000003b, 0x1000003c, 0x1000003d, 0x1000003e, 0x1000003f,
];

/** `avslots.2da` stand-in: row 3 is the character's, column 1 its comma-joined map. */
function fakeAvSlots(cell) {
	return {
		queryField: (row, col) => (row === 3 && col === 1 ? cell.value : null),
		getRowIndex: () => 0,
		getColumnIndex: () => 1,
		queryFieldAsStrRef: () => 0,
	};
}

/**
 * A real `Window` over a fake slot table (row i is slot i), a fake PC with a native-slot
 * item map, and a facade that records every write it is asked to perform.
 */
function harness({ rows = 60, avCell = "0,1,2", patch = {} } = {}) {
	const slotRows = Array.from({ length: rows }, (_, i) => ({
		slot: i,
		type: SLOT.INVENTORY,
		id: 100 + i,
		tip: 500 + i,
		flags: 0,
		resref: "",
		effects: 0,
		...patch[i],
	}));
	const table = {
		slots: slotRows,
		querySlot: (i) => slotRows[i]?.slot ?? 0,
		querySlotType: (i) => slotRows[i]?.type ?? 0,
		querySlotID: (i) => slotRows[i]?.id ?? 0,
		querySlotTip: (i) => slotRows[i]?.tip ?? 0,
		querySlotFlags: (i) => slotRows[i]?.flags ?? 0,
		querySlotResRef: (i) => slotRows[i]?.resref ?? "",
		querySlotEffects: (i) => slotRows[i]?.effects ?? 0,
		findSlot: (slot) => slotRows.findIndex((r) => r.slot === slot),
	};

	const manager = {
		screenSize: () => ({ w: 640, h: 480 }),
		closeWindow: () => {},
		orderBack: () => {},
		focusWindow: () => {},
	};
	const window = new Window(new Region(0, 0, 640, 480), manager);
	window.windowId = 3;
	const addControl = (control, id) => {
		control.controlId = id;
		window.addSubview(control);
		return control;
	};
	for (const row of slotRows) addControl(new Button(new Region(0, 0, 20, 20)), row.id);
	for (let i = 0; i < 10; i++) addControl(new Button(new Region(0, 0, 20, 20)), i + 47);
	addControl(new ScrollBar(new Region(0, 0, 12, 60)), 45);
	for (const id of [44, 46]) addControl(new Button(new Region(0, 0, 20, 20)), id);
	for (const id of LABEL_IDS) {
		addControl(new Label(new Region(0, 0, 20, 20), null, ""), id);
	}

	const emptyArea = {
		getPile: () => ({
			containerType: 0,
			inventory: { getSlotCount: () => 0, getSlotItem: () => null },
		}),
	};
	/** native equip slot → CREItem; a slot with no entry is genuinely empty. */
	const items = new Map();
	const requestedNative = [];
	const pc = {
		Pos: { x: 0, y: 0 },
		PCStats: null,
		inventory: {
			getSlotItem: (slot) => {
				requestedNative.push(slot);
				return items.get(slot) ?? null;
			},
			getEquippedSlot: () => 999,
		},
		getStat: (stat) => (stat === IE.IE_SPECIFIC ? 3 : 0),
		getLongName: () => "Nameless One",
		getScriptName: () => "TNO",
		getMaxEncumbrance: () => 0,
		// The pile at the PC's feet, empty unless a test installs one (:137 autoselect).
		getCurrentArea: () => emptyArea,
		validTarget: () => true,
		reinitQuickSlots: () => {},
		refreshEffects: () => {},
	};

	const vars = new Map();
	const globals = [];
	const fonts = new Map();
	const cell = { value: avCell };
	const avSlotsTable = fakeAvSlots(cell);
	const classText = {
		findTableValue: () => 0,
		getRowName: () => "FIGHTER",
		queryFieldAsStrRef: () => 4242,
		getColumnIndex: () => 0,
		queryField: () => "4242",
	};
	const gameData = {
		loadTable: (name) => {
			if (name === "avslots" || name === "Pdolls") return avSlotsTable;
			if (name === "clastext") return classText;
			return null;
		},
		getItem: (ref) => ({
			ItemResRef: ref,
			ItemIcon: `I${ref}`,
			MaxStackAmount: ref === "POTN03" ? 5 : 1,
			ItemName: 100,
			ItemNameIdentified: 200,
			AnimationType: "",
			getItemName: () => 100,
			getItemDesc: () => 101,
			getWeaponHeader: () => null,
			getExtHeader: () => null,
			ItemExcl: 0,
			ItemType: 0,
			extHeaders: [],
		}),
		freeItem() {}, // the reference every GetItem owes (INV-30…36)
		exists: () => false, // GetItem's CAN_STUFF probe (GUIScript.cpp:9218–9219)
		getItemSound: () => null, // the drop's OverrideSound (GUIScript.cpp:6883–6900)
		getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 10, h: 10 } }),
		getBAMSprite: () => ({ Frame: { x: 0, y: 0, w: 10, h: 10 } }),
		// Button_SetSprites asks the BAM factory for four frames (GUIScript.cpp:2387–2420).
		getFactoryResource: () => ({
			fps: 15,
			getFrame: () => ({ Frame: { x: 0, y: 0, w: 10, h: 10 } }),
		}),
		getMiscRule: () => 9999,
	};
	const game = {
		partyGold: 4321,
		slotTable: table,
		getSelectedPCSingle: () => pc,
		findPC: () => pc,
	};
	const gs = {
		game,
		gameData,
		getGame: () => game,
		getString: (ref) => `s${ref}`,
		itemTypes: { canUseItemType: () => SLOT.ANY, checkItemType: () => true },
		displaymsg: { displayStringRef: () => {}, displayConstantString: () => {} },
		setEventFlag: () => {},
	};
	const svc = {
		gs,
		gameType: "pst",
		gameData,
		// InventoryCommon.py:756 — `Window = GemRB.GetView ("WIN_INV")`; the harness aliases
		// its window the way bg2/GUIINV.py:27 does, and the retired facade name throws.
		get getWindow() {
			throw new Error("UpdateSlot must read the WIN_INV view alias, not svc.getWindow");
		},
		GameGetSelectedPCSingle: () => pc,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		getString: (ref) => `s${ref}`,
		getFont: (name) => {
			if (!fonts.has(name)) fonts.set(name, { fontName: name });
			return fonts.get(name);
		},
		SetGlobal: (name, area, value) => globals.push([name, area, value]),
		hasResource: (name) => name === "clastext",
		loadTable: (name) => gameData.loadTable(name),
	};
	// bg2/GUIINV.py:27 — the window aliases itself WIN_INV, which is how UpdateSlot finds it
	// (InventoryCommon.py:756).
	window.removeScriptingRef = (ref) => ScriptEngine.unregisterScriptingRef(ref);
	window.assignScriptingRef = (id, group) => {
		const ref = {
			Id: id,
			scriptingGroup: () => group,
			getObject: () => window,
			removeScriptingRef: (self) => ScriptEngine.unregisterScriptingRef(self),
		};
		return ScriptEngine.registerScriptingRef(ref) ? ref : null;
	};
	// A previous harness in this file may still own the group; the registry is process-global
	// (ScriptEngine.GUIDict), so the fake clears it before aliasing itself.
	ScriptEngine.GUIDict.delete("win_inv");
	viewAddAlias(window, "WIN_INV", 0, true);
	return {
		svc,
		gs,
		pc,
		window,
		table,
		items,
		vars,
		globals,
		cell,
		requestedNative,
	};
}

/** Put `cell` on the cursor through the engine's own drag op. */
function grab(svcTest, item) {
	dragItem(item, svcTest.gs.gameData);
}

const ROBE = { ItemResRef: "DUSTROBE", Usages: [1, 0, 0], Flags: IE_INV_ITEM.IDENTIFIED };

/* ------------------------------------------------------------- module registry --- */

test("pst/GUIINV is PST's own module, resolved per game type", () => {
	assert.equal(resolveGuiScriptModule("pst", "GUIINV"), PstGuiInv);
	assert.equal(resolveGuiScriptModule("bg2", "GUIINV"), SharedGuiInv);
	assert.notEqual(PstGuiInv, SharedGuiInv);
	assert.equal(typeof PstGuiInv.toggleInventoryWindow, "function");
	assert.equal(typeof PstGuiInv.openInventoryWindow, "function");
});

/* -------------------------------------------------------------- UpdateSlot laws --- */

test("UpdateSlot: PST shows the mapped slot's item, not the display slot's (:772–773)", () => {
	const h = harness();
	setSlotMap([0, 1, 2, 8]); // display slot 3 → real slot 8 (1-based slot 9 → row 9)
	h.items.set(9, { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: 0 });
	updateSlot(h.svc, h.pc, 3);
	const mapped = h.window.getControl(109);
	assert.equal(mapped.picture?.ref, "ISW1H01", "the mapped slot's item icon was drawn");
	assert.ok(h.requestedNative.includes(9), "the mapped native slot was read");
	const own = h.window.getControl(103);
	assert.equal(own.picture, null, "the display slot's own control stayed untouched");
	setSlotMap(null);
});

test("UpdateSlot: a slot past the end of SlotMap answers GetSlotType(slot+1) (:761–763)", () => {
	const h = harness();
	setSlotMap([0, 1]);
	const result = updateSlot(h.svc, h.pc, 5);
	assert.equal(result.ID, 106, "the out-of-range arm returns the slot's own type");
	assert.equal(h.requestedNative.length, 0, "and reads no item at all");
	setSlotMap(null);
});

test("UpdateSlot: an inaccessible (-1) slot is blanked, background included (:764–771, :841–845)", () => {
	const h = harness();
	h.table.slots[22].resref = "IVSLOT"; // the row's own background
	const map = Array.from({ length: 21 }, (_, i) => i);
	map.push(-1); // display slot 21 is inaccessible
	setSlotMap(map);
	updateSlot(h.svc, h.pc, 21);
	const button = h.window.getControl(122);
	assert.equal(button.picture, null, "the -1 row clears even its own background");
	assert.ok(button.flags & ButtonFlags.NO_IMAGE, "NO_IMAGE is set");
	assert.equal(button.tooltip, "", "and the tooltip is blank");
	assert.equal(button.state, ButtonState.LOCKED, "an inaccessible slot is never pressable");
	setSlotMap(null);
});

test("UpdateSlot: the default weapon shows in slot 10 and cannot be dragged (:774–778, :816–818)", () => {
	// The quick-weapon control 10 belongs to row 11; GetEquippedQuickSlot()==10 means the
	// fists' own row (row 10) is the equipped one.
	const h = harness({ patch: { 11: { id: 10, type: SLOT.WEAPON } } });
	h.pc.inventory.getEquippedSlot = () => 10;
	h.items.set(0, { ItemResRef: "FIST", Usages: [1, 0, 0], Flags: 0 }); // the fists item
	setSlotMap([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
	updateSlot(h.svc, h.pc, 10); // display slot 10 → real slot 10 → row 11 (empty)
	const button = h.window.getControl(10);
	assert.equal(button.picture?.ref, "IFIST", "the default weapon is shown");
	assert.equal(
		button.supportsAction(ControlAction.Click),
		false,
		"the fists display is not draggable",
	);
	assert.equal(
		button.supportsAction(ControlAction.DragDropDest),
		true,
		"but dropping onto it still works",
	);
	setSlotMap(null);
});

test("UpdateSlot: an unequipped quick slot shows no fists (GetEquippedQuickSlot != 10)", () => {
	const h = harness({ patch: { 11: { id: 10, type: SLOT.WEAPON } } });
	h.items.set(0, { ItemResRef: "FIST", Usages: [1, 0, 0], Flags: 0 });
	setSlotMap([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
	updateSlot(h.svc, h.pc, 10);
	const button = h.window.getControl(10);
	assert.equal(button.picture, null, "nothing is drawn over the empty quick slot");
	assert.equal(button.state, ButtonState.LOCKED);
	setSlotMap(null);
});

test("UpdateSlot: PST without an installed SlotMap logs and answers the plain slot (:745)", () => {
	const h = harness();
	setSlotMap(null);
	const result = updateSlot(h.svc, h.pc, 4);
	assert.equal(result.ID, 105, "GetSlotType(slot+1), the plain 1-based read");
	assert.equal(h.requestedNative.length, 0, "no item is read for a map-less page");
});

/* ----------------------------------------------------------- InitInventoryWindow --- */

test("InitInventoryWindow wires the avslots slots, the border pair and the 0-based var (:46–125)", () => {
	resetPstInventory();
	const h = harness();
	initInventoryWindow(h.window, h.svc);

	// The slot buttons: 0-based ItemButton, bottom-right alignment, NUMBER font, borders.
	const button = h.window.getControl(104);
	assert.equal(button.value, 4, "SetVarAssoc(ItemButton, slot) is 0-based on PST (:69)");
	assert.ok(button.flags & ButtonFlags.ALIGN_RIGHT, "ALIGN_RIGHT (:71)");
	assert.ok(button.flags & ButtonFlags.ALIGN_BOTTOM, "ALIGN_BOTTOM (:71)");
	assert.equal(button.font?.fontName, "NUMBER", "the stack count uses NUMBER (:72)");
	assert.ok(button.supportsAction(ControlAction.HoverBegin), "OnMouseEnter (:67)");
	assert.ok(button.supportsAction(ControlAction.HoverEnd), "OnMouseLeave (:68)");
	// The dict mutation upstream keeps: blue first, then the r/b-swapped red (:74–77).
	const border0 = button.borders[0].color;
	const border1 = button.borders[1].color;
	assert.deepEqual([border0.r, border0.g, border0.b, border0.a], [128, 128, 255, 64]);
	assert.deepEqual([border1.r, border1.g, border1.b, border1.a], [255, 128, 128, 64]);
	assert.equal(button.borders[0].filled, true, "SetBorder's trailing `1` is filled");
	assert.equal(button.borders[0].enabled, false, "and its leading `0` is disabled");

	// The ten ground buttons get the same styling plus the pile hovers (:79–91).
	const ground = h.window.getControl(52);
	assert.ok(ground.flags & ButtonFlags.ALIGN_RIGHT);
	assert.ok(ground.supportsAction(ControlAction.HoverBegin));
	assert.equal(ground.borders[1].color.r, 255);

	// The ground scrollbar repaints the page (:93–94).
	assert.ok(h.window.getControl(45).supportsAction(ControlAction.ValueChange));

	// The portrait is a locked drop target (:96–100); the encumbrance button a locked
	// NUMBER readout (:102–106).
	const portrait = h.window.getControl(44);
	assert.equal(portrait.state, ButtonState.LOCKED);
	assert.ok(portrait.flags & ButtonFlags.NO_IMAGE);
	assert.ok(portrait.flags & ButtonFlags.PICTURE);
	assert.ok(portrait.supportsAction(ControlAction.DragDropDest));
	const enc = h.window.getControl(46);
	assert.equal(enc.state, ButtonState.LOCKED);
	assert.ok(enc.flags & ButtonFlags.ALIGN_BOTTOM);
	assert.equal(enc.font?.fontName, "NUMBER");

	// The AC/hp tooltips and the white, empty info label (:108–123).
	assert.equal(h.window.getControl(0x1000003a).tooltip, "s4197");
	assert.equal(h.window.getControl(0x1000003b).tooltip, "s4198");
	assert.equal(h.window.getControl(0x1000003c).tooltip, "s4199");
	const info = h.window.getControl(0x1000003d);
	assert.equal(info.text, "", "the info label starts empty");
	assert.ok(info.flags & LabelFlags.UseColor, "and is painted white");
	assert.deepEqual([info.textColor.r, info.textColor.g, info.textColor.b], [255, 255, 255]);
	// TopIndex is reset, the scrollbar index being shared with GUILOAD (:57).
	assert.equal(h.vars.get("TopIndex"), 0);
});

/* -------------------------------------------------------- UpdateInventoryWindow --- */

test("UpdateInventoryWindow installs the avslots row as SlotMap and repopulates 46 slots (:127–152)", () => {
	resetPstInventory();
	const h = harness({ avCell: Array.from({ length: 47 }, (_, i) => i).join(",") });
	initInventoryWindow(h.window, h.svc);
	updateInventoryWindow(h.window, h.svc);

	assert.deepEqual(getSlotMap().slice(0, 4), [0, 1, 2, 3], "the row's cell becomes the map (:147)");
	assert.equal(getSlotMap().length, 47);
	assert.deepEqual(
		getPstInventoryState().slotMap,
		getSlotMap(),
		"the module keeps its copy (:148)",
	);
	// InventoryClosed is installed as the close hook (:132); CreateTopWinLoader replaces it
	// later, so only its presence is this test's business.
	assert.ok(h.window.eventHandlers.has(WindowAction.Closed), "the close hook is bound");
	// The scrollbar is bound to TopIndex, clamped to the pile's half-count (:142).
	const scrollBar = h.window.getControl(45);
	assert.equal(scrollBar.dictVariable(), "TopIndex");
	assert.equal(scrollBar.value, 0, "an empty pile clamps to 0");
	// Every slot control was visited: the last one (display slot 46 → row 46, id 146).
	assert.equal(h.window.getControl(146).value, 46);
	resetPstInventory();
});

test("UpdateInventoryWindow: a malformed avslots cell installs an empty map and logs (:147)", () => {
	resetPstInventory();
	const h = harness({ avCell: "0,,x" });
	initInventoryWindow(h.window, h.svc);
	updateInventoryWindow(h.window, h.svc);
	assert.deepEqual(getSlotMap(), [], "no half-parsed map is installed");
	resetPstInventory();
});

/* ------------------------------------------------------- RefreshInventoryWindow --- */

test("RefreshInventoryWindow: name, stats, gold and class land in the header labels (:157–197)", () => {
	resetPstInventory();
	const h = harness();
	loadCommonTables(h.svc);
	initInventoryWindow(h.window, h.svc);
	refreshInventoryWindow(h.window, h.svc);

	assert.equal(h.window.getControl(0x10000039).text, "Nameless One", "GetPlayerName(pc, 1)");
	assert.equal(h.window.getControl(0x1000003a).text, "0", "AC");
	assert.equal(h.window.getControl(0x1000003b).text, "0", "hp");
	assert.equal(h.window.getControl(0x1000003c).text, "0", "hp max");
	assert.equal(h.window.getControl(0x1000003e).text, "4321", "party gold");
	assert.equal(h.window.getControl(0x1000003f).text, "s4242", "the class title strref resolves");
	// The encumbrance button is PST's single-control form (:170).
	assert.equal(h.window.getControl(46).text, "0:\n\n0:");
	assert.equal(h.window.isDisabled(), false, "AdjustWindowVisibility on a live PC (:197)");
	resetCommonTables();
	resetPstInventory();
});

test("RefreshInventoryWindow: the ground pile's states, stack text and tooltips (:199–243)", () => {
	resetPstInventory();
	const h = harness();
	const pile = [
		{ ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: IE_INV_ITEM.IDENTIFIED },
		{ ItemResRef: "POTN03", Usages: [3, 0, 0], Flags: 0 },
	];
	h.pc.getCurrentArea = () => ({
		getPile: () => ({
			containerType: 0,
			inventory: {
				getSlotCount: () => pile.length,
				getSlotItem: (i) => pile[i] ?? null,
			},
		}),
	});
	initInventoryWindow(h.window, h.svc);
	refreshInventoryWindow(h.window, h.svc);

	const first = h.window.getControl(47);
	const second = h.window.getControl(48);
	const empty = h.window.getControl(50);
	// :204–209 — enabled for an occupied slot, locked for an empty one.
	assert.equal(first.state, ButtonState.ENABLED);
	assert.equal(empty.state, ButtonState.LOCKED);
	// :218–221 — only a stack shows its count.
	assert.equal(first.text, "", "a non-stack shows no count");
	assert.equal(second.text, "3", "a stack shows its Usages0");
	// :222–227 — unidentified keeps the blue border, identified clears it.
	assert.equal(first.borders[0].enabled, false);
	assert.equal(second.borders[0].enabled, true);
	// :235–243 — an empty pile slot drops PICTURE and shows the "nothing here" tooltip.
	assert.equal(Boolean(empty.flags & ButtonFlags.PICTURE), false);
	assert.equal(empty.tooltip, "s4273", 'the "nothing here" strref');
	// :229–234 — the pile index is the button's value, so its handlers address it.
	assert.equal(second.value, 1);
	assert.ok(second.supportsAction(ControlAction.DragDropDest));
	assert.ok(second.supportsAction(ControlAction.DoubleClick));
	assert.equal(empty.supportsAction(ControlAction.DoubleClick), false);
	resetPstInventory();
});

/* ------------------------------------------------------------------ OnAutoEquip --- */

test("OnAutoEquip: nothing on the cursor does nothing at all (:247–248)", () => {
	resetPstInventory();
	const h = harness();
	const before = h.window.getControl(0x10000039).text;
	onAutoEquip(h.svc, h.window.getControl(44));
	assert.deepEqual(h.globals, []);
	assert.equal(h.window.getControl(0x10000039).text, before);
});

test("OnAutoEquip: the dustman robe sets APPEARANCE 2 and repaints the page (:252–259)", () => {
	resetPstInventory();
	const h = harness();
	h.pc.inventory.addSlotItem = () => 2; // ASI.SUCCESS
	h.pc.inventory.getEquipExclusion = () => 0;
	h.pc.inventory.getUsedWeapon = () => ({ item: null });
	grab(h, ROBE);
	initInventoryWindow(h.window, h.svc);
	onAutoEquip(h.svc, h.window.getControl(44));
	assert.deepEqual(h.globals, [["APPEARANCE", "GLOBAL", 2]], "the black-Isle hack ran");
	assert.equal(h.window.getControl(0x10000039).text, "Nameless One", "the page was refreshed");
	releaseDraggedItem(h.gs.gameData);
	resetPstInventory();
});
