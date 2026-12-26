// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIINV.py — PST's inventory page (GUIINV pack, window 3).
//
// PST's sheet is built from the `avslots` 2DA rather than from the authored CHU layout:
// every button the table names is wired here (:61–77) and `UpdateInventoryWindow` then
// installs the character's own row as `SlotMap` (:145–152) so `InventoryCommon.UpdateSlot`
// can remap the 46 visible slots — showing another slot's item, blanking an inaccessible
// one, or displaying the default weapon.
//
// Two laws are PST's alone. The slot-number var is **0-based** here (`SetVarAssoc
// ("ItemButton", slot)`, :69) while every other pack binds `slot + 1` and the shared
// `MouseEnterSlot`/`MouseLeaveSlot` subtract one unconditionally (InventoryCommon.py:219,
// :232) — so a PST hover re-runs UpdateSlot for slot-1, exactly as upstream does; the
// quirk is preserved, not "fixed". And the border colour pair upstream is one Python dict
// mutated between the two calls (:74–77), which C++ copies per call, so border 0 is blue
// and border 1 is the r/b-swapped red at the same weights.
//
// Deviations, all rule 12 only (no behaviour change):
//  - `AvSlotsTable.GetValue(row, 1, GTV_STR)` (:147) on a missing or non-numeric cell
//    would raise upstream; the port logs the row it could not read and installs an empty
//    map, which puts every slot on UpdateSlot's out-of-range arm instead of half-drawing
//    the page.
//  - `GetActorPortrait` answering "" (no Pdolls row) would clear the portrait silently;
//    the port names the miss and then clears it, the way `SetPicture("")` does.
//  - the ground-slot press set (:210–243) comes from the shared `bindItemSlotActions`
//    (InventoryCommon.py:804–813, :849–851) rather than being re-typed here. It is the
//    same set — with one difference the port already made for BG2: an empty ground
//    button also drops its stale DRAG_DROP_CRT handler, which upstream leaves behind.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { WindowAction } from "../../core/GUI/Window.js";
import { IE_INV_ITEM } from "../../core/Inventory.js";
import {
	buttonSetPicture,
	controlSetColor,
	dropDraggedItem,
	gameGetPartyGold,
	getContainer,
	getContainerItem,
	getItemDict,
	getPlayerStat,
	getSlotItem,
	getSlotType,
	isDraggingItem,
	setItemIcon,
	setViewTooltip,
} from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { adjustWindowVisibility, getClassRowName } from "../GUICommon.js";
import {
	createTopWinLoader,
	getActorPortrait,
	openWindowOnce,
	toggleWindow,
	updateAnimation,
} from "../GUICommonWindows.js";
import {
	bindItemSlotActions,
	inventoryClosed,
	mouseEnterGround,
	mouseEnterSlot,
	mouseLeaveGround,
	mouseLeaveSlot,
	setEncumbranceLabels,
	setSlotMap,
	updateSlot,
} from "../InventoryCommon.js";

/** GUIINV.py:43 `SlotMap = None` — the module's copy of the installed map. */
let slotMap = null;

/** GUIINV.py:49 `AvSlotsTable` — loaded once by InitInventoryWindow, read by Update. */
let avSlotsTable = null;

/** The ten ground buttons (:80, :201). */
const GROUND_SLOTS = 10;

/** The PST slot border pair (GUIINV.py:74–77): blue, then the r/b-swapped red. */
const BORDER_BLUE = new Color(128, 128, 255, 64);
const BORDER_RED = new Color(255, 128, 128, 64);

/** The module globals, for tests and the host's state projection. */
export function getPstInventoryState() {
	return { slotMap, avSlotsTable };
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstInventory() {
	slotMap = null;
	avSlotsTable = null;
	setSlotMap(null);
}

/** Lay the two coloured stack borders on a slot button (GUIINV.py:74–77, :85–88). */
function setSlotBorders(button) {
	// SetBorder (index, colour, enabled, filled) — upstream's trailing `0, 1` args.
	button.setBorder(0, BORDER_BLUE, false, true);
	button.setBorder(1, BORDER_RED, false, true);
}

/**
 * InitInventoryWindow (GUIINV.py:46–125): alias the window, load `avslots`, route
 * feedback to MsgSys:1, reset TopIndex, then style every slot the table names — hover
 * handlers, the 0-based `ItemButton` var, bottom-right alignment, the NUMBER font and
 * the two borders — the ten ground buttons the same way, the ground scrollbar, the
 * auto-equip portrait, the encumbrance button and the six header labels.
 * — verified, unit-tested (r2028-pst-guiinv.test.js).
 * @param {object} window the GUIINV:3 window
 * @param {object} svc the GUI-script facade
 */
export function initInventoryWindow(window, svc) {
	// :51 — the inventory window's scripting alias (GemRB.GetView("WIN_INV")).
	viewAddAlias(window, "WIN_INV", 0, true);

	avSlotsTable = svc.gs?.gameData?.loadTable?.("avslots") ?? null; // :53
	if (!avSlotsTable) {
		Log(LogLevel.WARNING, "pst/GUIINV", "InitInventoryWindow: avslots.2da did not load");
	}

	const info = window.getControl(0x1000003d); // :54
	if (info) viewAddAlias(info, "MsgSys", 1);
	else Log(LogLevel.WARNING, "pst/GUIINV", "InitInventoryWindow: no info label 0x1000003d");

	// :57 — the scrollbar index is shared with the other top windows (GUILOAD).
	svc.setVar?.("TopIndex", 0);

	const number = svc.getFont?.("NUMBER") ?? null;
	// :60–77 — one pass over the slot table; a row with no control is not a slot.
	const slotCount = getSlotType(svc.gs, -1).Count;
	for (let slot = 0; slot < slotCount; slot++) {
		// :62 — PST reads row `slot` itself (0-based); every other pack passes slot+1.
		const slotType = getSlotType(svc.gs, slot);
		if (slotType.ID === -1) continue; // :63–64
		const button = window.getControl(slotType.ID); // :65
		if (!button) continue;
		button.setAction(ControlAction.HoverBegin, () => mouseEnterSlot(svc, button)); // :67
		button.setAction(ControlAction.HoverEnd, () => mouseLeaveSlot(svc, button)); // :68
		// :69 — SetVarAssoc("ItemButton", slot): 0-based on PST (see the file header).
		button.value = slot;
		button.setFlags(ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM, BitOp.OR); // :71
		if (number) button.setFont(number); // :72
		setSlotBorders(button); // :74–77
	}

	// :79–91 — the ten ground buttons get the same stack styling plus the pile hovers.
	for (let i = 0; i < GROUND_SLOTS; i++) {
		const button = window.getControl(i + 47);
		if (!button) {
			Log(LogLevel.WARNING, "pst/GUIINV", "InitInventoryWindow: no ground button {}", i + 47);
			continue;
		}
		button.setFlags(ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM, BitOp.OR);
		if (number) button.setFont(number);
		setSlotBorders(button);
		button.setAction(ControlAction.HoverBegin, () => mouseEnterGround(svc, button));
		button.setAction(ControlAction.HoverEnd, () => mouseLeaveGround(svc, button));
	}

	// :93–94 — the ground scrollbar repaints the page it scrolls.
	const scrollBar = window.getControl(45);
	if (scrollBar) {
		scrollBar.setAction(ControlAction.ValueChange, () => refreshInventoryWindow(window, svc));
	} else {
		Log(LogLevel.WARNING, "pst/GUIINV", "InitInventoryWindow: no ground scrollbar 45");
	}

	// :96–100 — the portrait is a drop target for auto-equip, never a pressable button.
	const portrait = window.getControl(44);
	if (portrait) {
		portrait.setState(ButtonState.LOCKED);
		portrait.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		portrait.setAction(ControlAction.DragDropDest, () => onAutoEquip(svc, portrait));
	} else {
		Log(LogLevel.WARNING, "pst/GUIINV", "InitInventoryWindow: no portrait 44");
	}

	// :102–106 — the encumbrance readout: a locked button with the NUMBER font.
	const encumbrance = window.getControl(46);
	if (encumbrance) {
		encumbrance.setState(ButtonState.LOCKED);
		encumbrance.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.ALIGN_BOTTOM, BitOp.SET);
		if (number) encumbrance.setFont(number);
	} else {
		Log(LogLevel.WARNING, "pst/GUIINV", "InitInventoryWindow: no encumbrance button 46");
	}

	// :108–118 — the AC / hp / hp-max labels carry their three received tooltips.
	setViewTooltip(svc.gs, window.getControl(0x1000003a), 4197);
	setViewTooltip(svc.gs, window.getControl(0x1000003b), 4198);
	setViewTooltip(svc.gs, window.getControl(0x1000003c), 4199);
	// :120–123 — the info label is white and starts empty.
	if (info) {
		controlSetColor(svc.gs, info, new Color(255, 255, 255, 255));
		info.setText("");
	}
}

/**
 * UpdateInventoryWindow (GUIINV.py:139–166): register InventoryClosed, refresh the
 * animation, clamp the ground scrollbar to the pile, refresh the page, install the
 * character's `avslots` row as `SlotMap` and repopulate all 46 visible slots.
 * — verified, unit-tested (r2028-pst-guiinv.test.js).
 * @param {object} window the GUIINV:3 window
 * @param {object} svc the GUI-script facade
 */
export function updateInventoryWindow(window, svc) {
	// :132 — InventoryClosed drops a cursor-held item back into the inventory.
	window.setEventHandler(WindowAction.Closed, () => inventoryClosed(svc, window));
	updateAnimation(svc); // :133

	const pc = svc.GameGetSelectedPCSingle();
	if (!pc) {
		Log(LogLevel.WARNING, "pst/GUIINV", "UpdateInventoryWindow: no selected PC");
		return;
	}

	// :137–142 — TopIndex is the scrolled pile offset; a pile shorter than one page
	// still counts as one page (:140–141), so the clamp is `max(0, (Count-10+1)//2)`.
	const container = getContainer(svc.gs, pc, 1); // :137 autoselect
	const count = Math.max(1, container?.ItemCount ?? 0);
	const scrollBar = window.getControl(45);
	if (scrollBar) {
		scrollBar.bindDictVariable("TopIndex", Math.max(0, Math.trunc((count - GROUND_SLOTS + 1) / 2))); // :142
	} else {
		Log(LogLevel.WARNING, "pst/GUIINV", "UpdateInventoryWindow: no ground scrollbar 45");
	}

	refreshInventoryWindow(window, svc); // :143

	// :145–148 — the character's OWN row: avslots column 1 is the comma-joined map.
	const row = pc.getStat(IE.IE_SPECIFIC);
	const cell = avSlotsTable ? avSlotsTable.queryField?.(row, 1) : "";
	slotMap = parseSlotMap(cell, row);
	setSlotMap(slotMap);

	// :150–152 — the 46 controls of the page, in order.
	for (let i = 0; i < 46; i++) updateSlot(svc, pc, i);
}

/**
 * `list(map(int, AvSlotsTable.GetValue(row, 1, GTV_STR).split(',')))` (GUIINV.py:147).
 * Upstream raises on a bad cell; the port logs the row and answers an empty map.
 * @param {string|number} cell the 2DA cell
 * @param {number} row the SPECIFIC stat that named it
 * @returns {number[]} the slot map
 */
function parseSlotMap(cell, row) {
	const text = String(cell ?? "").trim();
	if (!text || text === "*") {
		Log(LogLevel.WARNING, "pst/GUIINV", "UpdateInventoryWindow: avslots row {} is empty", row);
		return [];
	}
	const map = text.split(",").map((part) => Number.parseInt(part.trim(), 10));
	if (map.some((n) => !Number.isInteger(n))) {
		Log(
			LogLevel.WARNING,
			"pst/GUIINV",
			"UpdateInventoryWindow: non-numeric avslots cell '{}' in row {}",
			text,
			row,
		);
		return [];
	}
	return map;
}

/**
 * RefreshInventoryWindow (GUIINV.py:158–245): the partial redraw that keeps TopIndex —
 * name, portrait, encumbrance, AC, hp pair, gold, class, the dead/unselectable shading
 * and then the ten ground slots' states, icons, stack counts, tooltips and handlers.
 * — verified, unit-tested (r2028-pst-guiinv.test.js).
 * @param {object} window the GUIINV:3 window
 * @param {object} svc the GUI-script facade
 */
export function refreshInventoryWindow(window, svc) {
	const pc = svc.GameGetSelectedPCSingle();
	if (!pc) {
		Log(LogLevel.WARNING, "pst/GUIINV", "RefreshInventoryWindow: no selected PC");
		return;
	}
	const set = (id, text) => window.getControl(id)?.setText(String(text));

	// :163–164 — GetPlayerName(pc, 1) is the long name.
	set(0x10000039, pc.getLongName?.() ?? "");

	// :166–168 — the portrait resref comes from Pdolls; an empty answer clears the
	// picture exactly as `SetPicture("")` does (SpriteFromPy: null → cleared).
	const portrait = window.getControl(44);
	if (portrait) {
		const resref = getActorPortrait(pc, "INVENTORY", svc);
		if (!resref) {
			Log(LogLevel.DEBUG, "pst/GUIINV", "RefreshInventoryWindow: no INVENTORY portrait resref");
			portrait.setPicture(null);
		} else {
			// :168 — Button.SetPicture (resref): Button_SetPicture's ImageMgr lookup, never a BAM (CHU-49).
			buttonSetPicture(svc, portrait, resref);
		}
	}

	// :170 — one button, so control2 is null; PST colours it white/yellow/red by ratio.
	setEncumbranceLabels(window, 46, null, pc, svc.getFont, {
		isPST: true,
		getString: (ref) => svc.getString(ref),
		setColor: (control, color) => controlSetColor(svc.gs, control, color),
	});

	// :172–185 — armour class and the hp pair, straight from the stats.
	set(0x1000003a, getPlayerStat(pc, IE.IE_ARMORCLASS)); // :173 — GetPlayerStat narrows
	set(0x1000003b, getPlayerStat(pc, IE.IE_HITPOINTS));
	set(0x1000003c, getPlayerStat(pc, IE.IE_MAXHITPOINTS)); // :183 — GetPlayerStat narrows

	// :187–189 — party gold.
	set(0x1000003e, gameGetPartyGold({ game: svc.gs.getGame() }));

	// :191–195 — the class title is clastext's LOWER cell, which is a strref
	// (Control_SetText resolves ints through core->GetString, GUIScript.cpp:1344).
	const tables = getCommonTables();
	const classRow = getClassRowName(pc, -1, tables);
	const lowerRef = tables?.ClassText?.queryFieldAsStrRef?.(classRow, "LOWER") ?? 0;
	set(0x1000003f, svc.getString(lowerRef));

	adjustWindowVisibility(window, pc, false, svc); // :197

	// :199–243 — the ground pile: ten buttons starting at the scrollbar's TopIndex.
	const topIndex = svc.getVar?.("TopIndex") ?? 0;
	for (let i = 0; i < GROUND_SLOTS; i++) {
		const button = window.getControl(i + 47);
		if (!button) continue;
		const entry = getContainerItem(svc.gs, pc, i + topIndex); // :203
		if (isDraggingItem(svc.gs))
			button.setState(ButtonState.FAKEPRESSED); // :204–205
		else if (!entry)
			button.setState(ButtonState.LOCKED); // :206–207
		else button.setState(ButtonState.ENABLED); // :208–209
		bindItemSlotActions(svc, button, i + topIndex, "ground", Boolean(entry)); // :210

		if (!entry) {
			// :235–243 — an empty pile slot: no picture, the "nothing here" tooltip.
			button.setFlags(ButtonFlags.PICTURE, BitOp.NAND);
			setViewTooltip(svc.gs, button, 4273);
			button.setText("");
			button.enableBorder(0, false);
			continue;
		}
		const item = getItemDict(svc.gs, entry.ItemResRef); // :213 GemRB.GetItem
		const identified = Boolean(entry.Flags & IE_INV_ITEM.IDENTIFIED); // :214
		setItemIcon(svc.gs, button, entry.ItemResRef); // :216
		button.setFlags(ButtonFlags.PICTURE, BitOp.OR); // :217
		// :218–221 — only a stack shows its count.
		button.setText(item?.MaxStackAmount > 1 ? String(entry.Usages0) : "");
		// :222–227 — an unidentified item, or one with no identified name at all,
		// shows the unidentified name on the blue border; everything else clears it.
		const unnamed = !identified || (item?.ItemNameIdentified | 0) === -1;
		setViewTooltip(svc.gs, button, (unnamed ? item?.ItemName : item?.ItemNameIdentified) ?? 0);
		button.enableBorder(0, unnamed);
		// :229 — the pile index is the button's value (read by every handler above).
		button.setValue(i + topIndex);
	}
}

/**
 * OnAutoEquip (GUIINV.py:246–260) — PST's own, not `InventoryCommon.OnAutoEquip`: the
 * drop is `-1` (equippable slots only, never the bag), and a successful drop of the
 * dustman's robe flips the APPEARANCE game global. `ret == 2` is the black-Isle hack
 * upstream copies verbatim.
 * @param {object} svc the GUI-script facade
 * @param {object} [btn] the pressed control (its window is the one repainted)
 */
export function onAutoEquip(svc, btn = null) {
	if (!isDraggingItem(svc.gs)) return; // :247–248
	const pc = svc.GameGetSelectedPCSingle();
	if (!pc) {
		Log(LogLevel.WARNING, "pst/GUIINV", "OnAutoEquip: no selected PC");
		return;
	}
	const item = getSlotItem(svc.gs, null, 0); // :252 — the item on the cursor
	const ret = dropDraggedItem(svc.gs, pc, -1); // :253
	if (ret === 2 && item && item.ItemResRef === "DUSTROBE") {
		svc.SetGlobal?.("APPEARANCE", "GLOBAL", 2); // :256–257
	}
	// :259 — `UpdateInventoryWindow (btn.Window)`: the repaint target is the control's own
	// window. A control without a window is a wiring error upstream would AttributeError on;
	// the port names it (rule 12) instead of guessing a view.
	const window = btn?.window ?? null;
	if (window) updateInventoryWindow(window, svc);
	else
		Log(
			LogLevel.WARNING,
			"pst/GUIINV",
			"OnAutoEquip: the auto-equip button has no window to repaint",
		);
}

/** ToggleInventoryWindow (GUIINV.py:154) — top window 3, not pausing, default position. */
export function toggleInventoryWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIINV",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initInventoryWindow(window, svc),
		(window) => updateInventoryWindow(window, svc),
	)(button);
}

/** OpenInventoryWindow (GUIINV.py:155) — open once, otherwise as the toggle above. */
export function openInventoryWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIINV",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initInventoryWindow(window, svc),
		(window) => updateInventoryWindow(window, svc),
	)(button);
}
