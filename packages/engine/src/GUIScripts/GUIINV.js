// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/GUIINV.py — the BG2 inventory window (GUIINV pack, window 2).

import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { WindowAction } from "../core/GUI/Window.js";
import {
	gameGetPartyGold,
	getContainer,
	getContainerItem,
	getPlayerStat,
	getSlotType,
	isDraggingItem,
	setBAM,
	setSprites,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";
import { placePage } from "./ChuMeasures.js";
import { displayAC, getActorClassTitle, getPlayerName } from "./GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import {
	bindItemSlotActions,
	createButtonLabel,
	inventoryClosed,
	mouseEnterGround,
	mouseEnterSlot,
	mouseLeaveGround,
	mouseLeaveSlot,
	onAutoEquip,
	setEncumbranceLabels,
	updateInventorySlot,
	updateSlot,
} from "./InventoryCommon.js";
import { selectPickerColor, setStanceAnim, updatePaperDoll } from "./PaperDoll.js";
import { addInventoryStatsPicture, INVENTORY_DETAILS, updateStatDetails } from "./StatDetails.js";

// bg2/GUIINV.py:22 — `PaperDoll.StanceAnim = "G11"`: the pack installs the paperdoll
// suffix when it is imported (the sibling packs use "WK" for the demo, "G11" for the
// rest). Only GetActorPaperDoll's demo/IWD2 arms read it (PaperDoll.py:82,113).
setStanceAnim("G11");

/** Ground slots: 5, plus 3 on the enhanced editions (GUIINV.py:41). */
const groundSlots = (svc) => 5 + (svc.isEE ? 3 : 0);

/**
 * bg2/GUIINV.py:47,98 — `SetSprites ("STONSLOT",0,0,2,4,3)`. Port deviation (rule 25, SLOTHOVER-1):
 * picture 4 is the slot a dragged item fits into. The STONSLOT of BG2:EE ends at 3, so upstream's
 * number left the slot undrawn; its golden frame is picture 2.
 */
export function setSlotSprites(svc, button) {
	const slots = svc.gs.gameData.getFactoryResource("STONSLOT", SClassID.IE_BAM_CLASS_ID, false);
	const fits = (slots?.getCycleSize(0) ?? 0) > 4 ? 4 : 2;
	setSprites(svc.gs, button, "STONSLOT", 0, 0, 2, fits, 3);
}

/**
 * InitInventoryWindow (bg2/GUIINV.py:24–102): alias the window, route feedback to
 * MsgSys:1 (control 64 on the EEs, the 0x1000003f label otherwise), bind the ground
 * slots, the two colour pickers, the auto-equip portrait, the encumbrance labels and
 * every slot button (`SetVarAssoc("ItemButton", slot+1)`), then reset TopIndex.
 * — verified, unit-tested (r1893-guiinv-refresh.test.js, r1653-wave10-guis2.test.js).
 */
export function initInventoryWindow(window, svc) {
	placePage(window, svc, "inventory");
	// GUIINV.py:27 — the inventory window's scripting alias.
	viewAddAlias(window, "WIN_INV", 0, true);
	addInventoryStatsPicture(window, svc); // port addition (RECBOX-1)
	// bg2/GUIINV.py:30–36: DisplayMessage routes feedback to this alias.
	const feedback = window.getControl(svc.isEE ? 64 : 0x1000003f);
	if (feedback) {
		viewAddAlias(feedback, "MsgSys", 1);
		feedback.setText("");
	} else {
		Log(LogLevel.WARNING, "GUIScript", "Inventory window has no feedback control for MsgSys:1");
	}
	// bg2/GUIINV.py:38–40 — the scrollbar publishes TopIndex before OnChange.
	const scrollBar = window.getControl(66);
	scrollBar?.setAction(ControlAction.ValueChange, () => refreshInventoryWindow(window, svc));
	// Ground Item
	for (let i = 0; i < groundSlots(svc); i++) {
		const button = window.getControl(i + 68);
		if (!button) continue;
		button.setAction(ControlAction.HoverBegin, () => mouseEnterGround(svc, button));
		button.setAction(ControlAction.HoverEnd, () => mouseLeaveGround(svc, button));
		setSlotSprites(svc, button);
	}
	// major & minor clothing colour (bg2/GUIINV.py:41–52): the buttons open the
	// palette picker; RefreshInventoryWindow draws the COLGRAD swatch of the stat.
	for (const [id, stat, tip] of [
		[62, IE.IE_MAJOR_COLOR, 12007],
		[63, IE.IE_MINOR_COLOR, 12008],
	]) {
		const button = window.getControl(id);
		if (!button) continue;
		setSprites(svc.gs, button, "INVBUT", 0, 0, 1, 0, 0);
		button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		// PaperDoll.py:330–334 reads the single selected PC inside SelectPickerColor.
		button.setAction(ControlAction.Click, () =>
			selectPickerColor(svc, stat, svc.GameGetSelectedPCSingle()),
		);
		setViewTooltip(svc.gs, button, tip);
	}
	// portrait: the paperdoll is a drop target for auto-equip
	const portrait = window.getControl(50);
	if (portrait) {
		portrait.setState(ButtonState.LOCKED);
		portrait.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		// GUIINV.py:63–66 sets only SetState(LOCKED), NO_IMAGE|PICTURE and the drag-drop action;
		// the port's unlocalised "Auto-equip" tooltip was its own addition and showed on hover,
		// because LOCKED is not DISABLED (Button.cpp:396–400) — char19-F2, r2109.

		portrait.setAction(ControlAction.DragDropDest, () => onAutoEquip(svc));
	}
	// encumbrance
	const encumbrance = window.getControl(67);
	if (encumbrance) {
		const number = svc.getFont("NUMBER");
		createButtonLabel(
			encumbrance,
			0x10000043,
			number,
			"0:",
			IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_TOP | IE_FONT_SINGLE_LINE,
		);
		createButtonLabel(
			encumbrance,
			0x10000044,
			number,
			"0:",
			IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_BOTTOM | IE_FONT_SINGLE_LINE,
		);
	}
	setViewTooltip(svc.gs, window.getControl(0x10000039), 17184); // hp current
	setViewTooltip(svc.gs, window.getControl(0x1000003a), 17378); // hp max
	const slotCount = getSlotType(svc.gs, -1).Count;
	for (let slot = 0; slot < slotCount; slot++) {
		const slotType = getSlotType(svc.gs, slot + 1);
		if (!slotType.ID) continue;
		const button = window.getControl(slotType.ID);
		if (!button) continue;
		// SetVarAssoc("ItemButton", slot+1)
		button.value = slot + 1;
		// bg2/GUIINV.py:95–96 — the drag-hover highlight pair.
		button.setAction(ControlAction.HoverBegin, () => mouseEnterSlot(svc, button));
		button.setAction(ControlAction.HoverEnd, () => mouseLeaveSlot(svc, button));
		// keeping 2 in the original place, because it is how the gui resource has it
		setSlotSprites(svc, button);
	}
	// bg2/GUIINV.py:100 — `GemRB.SetVar ("TopIndex", 0)`. The binding, not a facade bag:
	// upstream keeps TopIndex in the GUIScript dictionary every `bindDictVariable` mirrors
	// (GUIScript.cpp:3971–3978, 4053–4074).
	svc.SetVar("TopIndex", 0);
}

/**
 * UpdateInventoryWindow (bg2/GUIINV.py:104–122): register InventoryClosed, clamp the
 * ground scrollbar's TopIndex to `max(0, ItemCount - 4)` (:107–116 — a dead character
 * gets the empty range), refresh, then repopulate every slot control.
 * — verified, unit-tested (r1893-guiinv-refresh.test.js, r1653-wave10-guis2.test.js).
 */
export function updateInventoryWindow(window, svc) {
	// bg2/GUIINV.py:106 — Window.OnClose(InventoryCommon.InventoryClosed): the
	// close hook drops a cursor-held item back into the inventory (then on the
	// ground) before TopWindowClosed runs.
	window.setEventHandler(WindowAction.Closed, () => inventoryClosed(svc, window));
	const pc = svc.GameGetSelectedPCSingle();
	if (!pc) {
		Log(LogLevel.WARNING, "GUIScript", "Inventory window has no selected PC");
		return;
	}
	let count = 0;
	if (!(pc.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD)) {
		const container = getContainer(svc.gs, pc, 1); // GUIINV.py:112 autoselect
		count = Math.max(0, (container?.ItemCount ?? 0) - 4);
	}
	const scrollBar = window.getControl(66);
	// bg2/GUIINV.py:107–116 — initialize the thumb and clamp TopIndex to the current pile.
	// bg2/GUIINV.py:115 — `GemRB.GetVar ("TopIndex")`; GetVar answers None for a missing
	// key (GUIScript.cpp:4060–4066), which is why the 0 fallback is here and not in the binding.
	scrollBar?.bindDictVariable("TopIndex", svc.GetVar("TopIndex") ?? 0, [0, count]);
	refreshInventoryWindow(window, svc);
	// populate inventory slot controls
	const slotCount = getSlotType(svc.gs, -1).Count;
	for (let i = 0; i < slotCount; i++) updateSlot(svc, pc, i);
}

/** Close handler: InventoryClosed (InventoryCommon.py:32–43). */
export function closeInventoryWindow(svc) {
	inventoryClosed(svc);
}

/** ToggleInventoryWindow (bg2/GUIINV.py:124) — top window 2, pausing. The
 * pressed button arrives through the keymap's RunFunction seam (GUIScript.cpp
 * passes it); GUIINV.py declares none, but CreateTopWinLoader's closure takes it
 * for OPTBTN. */
export function toggleInventoryWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIINV",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initInventoryWindow(window, svc),
		(window) => updateInventoryWindow(window, svc),
		true,
	)(button);
}

/** OpenInventoryWindow (bg2/GUIINV.py:125) — open once, pausing. */
export function openInventoryWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIINV",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initInventoryWindow(window, svc),
		(window) => updateInventoryWindow(window, svc),
		true,
	)(button);
}

/**
 * RefreshInventoryWindow (bg2/GUIINV.py:127–225): partial redraw without resetting
 * TopIndex — name, class title, paper doll, encumbrance, armour class, hp pair (with
 * their 17184/17378 tooltips, re-set here *and* in Init), gold, the two BASE-stat colour
 * swatches, the dead/unselectable shading (:191–193, :224) and the ground pile's states,
 * values and press handlers (:196–221).
 * — verified, unit-tested (r1893-guiinv-refresh.test.js, r1653-wave10-guis2.test.js).
 */
export function refreshInventoryWindow(window, svc) {
	const pc = svc.GameGetSelectedPCSingle();
	if (!pc) return;
	const set = (id, text) => window.getControl(id)?.setText(String(text));
	// bg2/GUIINV.py:133–134 — `GetPlayerName (pc, 0)` is the short name (REC-1, r2148).
	set(0x10000032, getPlayerName(pc, 0));
	set(0x10000042, getActorClassTitle(pc, svc.gs.gameData, svc.getString)); // class
	const portrait = window.getControl(50);
	if (portrait) updatePaperDoll(svc, pc, portrait);
	setEncumbranceLabels(window, 0x10000043, 0x10000044, pc, svc.getFont);
	displayAC(pc, window, 0x10000038, svc); // bg2/GUIINV.py:164–165
	set(0x10000039, getPlayerStat(pc, IE.IE_HITPOINTS));
	set(0x1000003a, getPlayerStat(pc, IE.IE_MAXHITPOINTS)); // :173 — GetPlayerStat narrows
	// :170/:176 — the refresh re-sets both hp tooltips, not just InitInventoryWindow
	// (:77/:81); a pack whose refresh path runs before the init hook still gets them.
	setViewTooltip(svc.gs, window.getControl(0x10000039), 17184); // hp current
	setViewTooltip(svc.gs, window.getControl(0x1000003a), 17378); // hp max
	updateStatDetails(window, pc, svc, INVENTORY_DETAILS); // port addition (RECBOX-1, STATWHY-1)
	set(0x10000040, gameGetPartyGold({ game: svc.gs.getGame() })); // GemRB.GameGetPartyGold (:180)
	// bg2/GUIINV.py:182–188 — the colour swatches read the BASE stat (& 0xFF).
	for (const [id, stat] of [
		[62, IE.IE_MAJOR_COLOR],
		[63, IE.IE_MINOR_COLOR],
	]) {
		setBAM(svc.gs, window.getControl(id), "COLGRAD", 0, 0, pc.getBase(stat) & 0xff);
	}
	// bg2/GUIINV.py:190–193 — shade a dead character's window without reading the pile.
	if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) {
		window.setDisabled(true);
		return;
	}
	const topIndex = svc.GetVar("TopIndex") ?? 0; // bg2/GUIINV.py:195
	for (let i = 0; i < groundSlots(svc); i++) {
		const button = window.getControl(i + 68);
		if (!button) continue;
		const slot = getContainerItem(svc.gs, pc, i + topIndex);
		if (isDraggingItem(svc.gs)) button.setState(ButtonState.FAKEPRESSED);
		else if (!slot) button.setState(ButtonState.LOCKED);
		else button.setState(ButtonState.UNPRESSED);
		if (slot) button.setValue(i + topIndex);
		bindItemSlotActions(svc, button, i + topIndex, "ground", Boolean(slot));
		updateInventorySlot(svc, button, slot, "ground", pc);
	}
	// GUICommon.AdjustWindowVisibility (GUICommon.py:734–739).
	window.setDisabled(!pc.validTarget(GA.SELECT | GA.NO_DEAD));
}
