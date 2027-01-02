// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUIINV.py — IWD2's inventory window.
//
// Slice 1 was the window-free core plus the quick-weapon law: the ground-slot transposition table
// (`GUIINV.py:26–31`), the paperdoll stance IWD2 pins at import (`:23`), the four-weapon change
// (`:132–137`) and the `Equipped` variable dance (`:150–160`). Slice 2 (this round) is the window
// itself: `InitInventoryWindow` (`:32–129`), `UpdateInventoryWindow` (`:139–170`) and
// `RefreshInventoryWindow` (`:172–264`), plus the two top-window loaders (`:169–170`, no pause
// argument — unlike bg2's `True`). Nothing here is a stub; the whole module is now under test.
//
// The stance assignment is an import-time side effect upstream (`PaperDoll.StanceAnim = "G11"`).
// The port loads every GUI module once at boot, before a game type exists, so the stance is applied
// by `applyInventoryStance()` from `InitInventoryWindow` (the IWD2-only mount point) and the value
// it applies is the same `"G11"`.

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Size } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { WindowAction } from "../../core/GUI/Window.js";
import {
	controlSetColor,
	controlSetVarAssoc,
	gameGetPartyGold,
	getContainer,
	getContainerItem,
	getPlayerPortrait,
	getPlayerStat,
	getSlotType,
	isDraggingItem,
	setAnimation,
	setBAM,
	setSprites,
	setViewTooltip,
} from "../../plugins/GUIScript/GUIScript.js";
import { deleteControl } from "../GUIClasses.js";
import { adjustWindowVisibility, getPlayerName } from "../GUICommon.js";
import {
	createTopWinLoader,
	defaultWinPos,
	openWindowOnce,
	toggleWindow,
} from "../GUICommonWindows.js";
import {
	bindItemSlotActions,
	inventoryClosed,
	mouseEnterGround,
	mouseEnterSlot,
	mouseLeaveGround,
	mouseLeaveSlot,
	onAutoEquip,
	setEncumbranceLabels,
	updateInventorySlot,
	updateSlot,
} from "../InventoryCommon.js";
import { RES } from "../ieRestype.js";
import { updateControlStatus } from "../MessageWindow.js";
import { getActorPaperDoll, selectPickerColor, setStanceAnim } from "../PaperDoll.js";

/** GUIINV.py:23 — IWD2's paperdoll stance. */
export const IWD2_STANCE = "G11";

/**
 * GUIINV.py:29–31 — IWD2 authors its five ground slots transposed with one outlier, and stores
 * the real order in the Cycle field: 68 71 → 68 69, 69 72 → 70 71, 70 81 → 72 81. 81 maps to
 * itself. This table is the whole correction.
 */
export const HORIZONTAL_SLOTS = Object.freeze({ 68: 68, 69: 70, 70: 72, 71: 69, 72: 71, 81: 81 });

/** The slot a ground control id belongs to, or null when the id is not a ground slot (`:37`). */
export function horizontalSlot(controlId) {
	const slot = HORIZONTAL_SLOTS[controlId];
	return slot === undefined ? null : slot;
}

/** PaperDoll.StanceAnim = "G11" (`:23`) — applied when an IWD2 mount opens the window. */
export function applyInventoryStance() {
	setStanceAnim(IWD2_STANCE);
}

/**
 * ChangeWeaponPressed (GUIINV.py:132–137): the radio the player just picked is read back out of
 * the GUI dictionary and handed to the actor. `-1` is upstream's "no header override" (the
 * quick-slot's own header wins), not an error.
 *
 * @param {object} svc the GUI-script facade
 */
export function changeWeaponPressed(svc) {
	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	const equipped = Number(svc.getVar?.("Equipped") ?? 0);
	if (!pc) {
		Log(LogLevel.WARNING, "iwd2/GUIINV", "ChangeWeaponPressed: no PC is selected");
		return;
	}
	pc.setEquippedQuickSlot?.(equipped, -1);
}

/**
 * the equipped quick slot, read back from GetEquippedQuickSlot (iwd2/GUIINV.py:148),
 * published into the
 * `Equipped` variable, bind the four radio buttons (109–112) to it, and then paint exactly one of
 * them selected. The second loop exists upstream because `SetVarAssoc` alone does not settle the
 * radio state after the variable is rewritten — the port keeps both loops for the same reason.
 *
 * @param {object} window the GUIINV:2 window
 * @param {object} svc the GUI-script facade
 * @param {object} pc the party member whose quick slots are shown
 */
export function updateQuickSlots(window, svc, pc) {
	// GemRB.GetEquippedQuickSlot(pc, 1) — the *quick-weapon index*, not the inventory slot
	// (GUIScript.cpp:11023–11047; `noTrans = 1` returns 0–3).
	const equipped = Number(svc.getEquippedQuickSlot?.(pc, 1) ?? 0);
	svc.setVar?.("Equipped", equipped); // :152
	for (let i = 0; i < 4; i++) {
		const button = window.getControl?.(109 + i) ?? null;
		if (!button) {
			Log(LogLevel.WARNING, "iwd2/GUIINV", "UpdateQuickSlots: control {} is missing", 109 + i);
			continue;
		}
		button.bindDictVariable?.("Equipped", i); // :155
	}
	for (let i = 0; i < 4; i++) {
		const button = window.getControl?.(109 + i) ?? null;
		if (!button) continue;
		// :158–161 — "eeh, radio buttons": the selected one is the equipped one.
		button.setState?.(i === equipped ? ButtonState.SELECTED : ButtonState.ENABLED);
	}
}

/* ------------------------------------------------------------------ the window --- */

/** The window `InitInventoryWindow` aliased, for the zero-argument refresh (`:19`). */
let inventoryWindow = null;

/** `InventoryWindow` (`:19`) — read by the refresh and by tests. */
export function getInventoryWindow() {
	return inventoryWindow;
}

/**
 * InitInventoryWindow (iwd2/GUIINV.py:32–129). IWD2's window is not the BG2 one: the five ground
 * slots are the transposed `HorizontalSlots` order with *no* `STONSLOT` sprites, the colour page has
 * four pickers (clothing major/minor + hair/skin, 62/63/82/83) instead of two, the portrait is
 * control 84 (BG2's paperdoll is 50 there too), and the pack's baked-in info label (0x1000003f) is
 * *removed* from the subview list and the window shrunk by 167 pixels so the leftover background art
 * cannot show. The four quick-weapon radios (109–112) are IWD2's alone: `INVBUT3` sprites, the
 * `Equipped` variable and `ChangeWeaponPressed`.
 * — ported whole (r2016), unit-tested (r2016-iwd2-guiinv-window.test.js).
 */
export function initInventoryWindow(window, svc) {
	// :36–38 — alias + the module global the refresh reads.
	viewAddAlias(window, "WIN_INV", 0, true);
	inventoryWindow = window;
	// :23 — IWD2's paperdoll stance, installed where the pack mounts the window.
	applyInventoryStance();
	// :40–42 — the ground scrollbar's two-column OnChange.
	window.getControl(66)?.setAction(ControlAction.ValueChange, () => refreshInventoryWindow(svc));
	// :44–48 — the six ground controls, in the authored transposition (no SetSprites: the
	// IWD2 CHU carries its own art).
	for (const cid of Object.keys(HORIZONTAL_SLOTS)) {
		const button = window.getControl(Number(cid));
		if (!button) {
			Log(
				LogLevel.WARNING,
				"iwd2/GUIINV",
				"InitInventoryWindow: ground control {} is missing",
				cid,
			);
			continue;
		}
		button.setAction(ControlAction.HoverBegin, () => mouseEnterGround(svc, button));
		button.setAction(ControlAction.HoverEnd, () => mouseLeaveGround(svc, button));
	}
	// :50–66 — the four colour pickers: picture-flagged, tooltip and SelectPickerColor.
	for (const [id, stat, tip] of [
		[62, IE.IE_MAJOR_COLOR, 12007],
		[63, IE.IE_MINOR_COLOR, 12008],
		[82, IE.IE_HAIR_COLOR, 37560],
		[83, IE.IE_SKIN_COLOR, 37559],
	]) {
		const button = window.getControl(id);
		if (!button) {
			Log(LogLevel.WARNING, "iwd2/GUIINV", "InitInventoryWindow: colour control {} is missing", id);
			continue;
		}
		button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		button.setAction(ControlAction.Click, () =>
			selectPickerColor(svc, stat, svc.GameGetSelectedPCSingle?.()),
		);
		setViewTooltip(svc.gs, button, tip);
	}
	// :68–71 — the paperdoll is the auto-equip drop target.
	const paperdoll = window.getControl(50);
	if (paperdoll) {
		paperdoll.setState(ButtonState.LOCKED);
		paperdoll.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		paperdoll.setAction(ControlAction.DragDropDest, () => onAutoEquip(svc));
	}
	// :73–77 — the portrait control (84; BG2 paints it as part of the paperdoll block).
	const portrait = window.getControl(84);
	if (portrait) {
		portrait.setState(ButtonState.LOCKED);
		portrait.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
	}
	// :79–88 — AC and the hp pair get their tooltips here, in this order.
	setViewTooltip(svc.gs, window.getControl(0x10000038), 17183); // armor class
	setViewTooltip(svc.gs, window.getControl(0x10000039), 17184); // hp current
	setViewTooltip(svc.gs, window.getControl(0x1000003a), 17378); // hp max
	// :90–101 — the pack ships a sliver of a label below the window; IWD2 removes it and then
	// shrinks the window so the baked-in background art cannot show through.
	const infoLabel = window.getControl(0x1000003f);
	if (infoLabel) {
		deleteControl(window, infoLabel, "iwd2/GUIINV"); // :98 Window.RemoveSubview(Label, True): it dies, and its name is free
	} else {
		Log(LogLevel.DEBUG, "iwd2/GUIINV", "InitInventoryWindow: no info label (0x1000003f) to remove");
	}
	updateControlStatus(); // :99 MessageWindow.UpdateControlStatus()
	const { w, h } = window.Dimensions();
	window.setFrameSize(new Size(w, h - 167)); // :101–104 SetSize(width, height - 167)
	window.setPosition(defaultWinPos(svc)); // the page was placed at its full height (IWD2CENTRE-1)
	// :106–115 — every inventory slot: hover pair, the ItemButton association and NUMFONT (the
	// stack count label the other packs get from the CHU's own font).
	const slotCount = getSlotType(svc.gs, -1).Count;
	for (let slot = 0; slot < slotCount; slot++) {
		const slotType = getSlotType(svc.gs, slot + 1);
		if (!slotType.ID) continue;
		const button = window.getControl(slotType.ID);
		if (!button) continue;
		button.setAction(ControlAction.HoverBegin, () => mouseEnterSlot(svc, button));
		button.setAction(ControlAction.HoverEnd, () => mouseLeaveSlot(svc, button));
		// Port deviation (DRAGDROP-1): upstream binds the slots to `ItemButton` (:117), and a control takes only what is
		// dragged from one of the same variable (Control.cpp:253–263): a drag to the ground or to the figure was refused.
		button.value = slot + 1;
		button.setFont(svc.getFont?.("NUMFONT") ?? null);
	}
	svc.setVar?.("TopIndex", 0); // :117
	// :119–128 — the four quick-weapon radios.
	for (let i = 0; i < 4; i++) {
		const button = window.getControl(109 + i);
		if (!button) {
			Log(
				LogLevel.WARNING,
				"iwd2/GUIINV",
				"InitInventoryWindow: quick slot {} is missing",
				109 + i,
			);
			continue;
		}
		button.setAction(ControlAction.Click, () => changeWeaponPressed(svc));
		controlSetVarAssoc(svc.gs, button, "Equipped", i);
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		setSprites(svc.gs, button, "INVBUT3", i, 0, 1, 2, 3);
	}
}

/**
 * UpdateInventoryWindow (iwd2/GUIINV.py:139–167): the close hook, the two-column TopIndex clamp
 * (`max(0, (Count - 6 + 1) // 2)` — a *different* law from bg2's four-row `count - 4`), the
 * `Equipped` variable and its radios, the message pane's status, then the refresh and every slot.
 * — ported whole (r2016), unit-tested (r2016-iwd2-guiinv-window.test.js).
 */
export function updateInventoryWindow(window, svc) {
	window.setEventHandler(WindowAction.Closed, () => inventoryClosed(svc, window)); // :140
	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.WARNING, "iwd2/GUIINV", "UpdateInventoryWindow: no PC is selected");
		return;
	}
	const count = getContainer(svc.gs, pc, 1)?.ItemCount ?? 0; // :142
	// :145–146 — the two columns: six visible rows, so ceil((Count - 6) / 2) is the last page.
	const top = Math.max(0, Math.floor((count - 6 + 1) / 2));
	// Port deviation (GROUNDLIST-1): upstream passes the last row as the *value* (:146), so the list jumped to its end
	// with every item moved, and the bar kept the range of an empty one. The other games pass value and range.
	const shown = Math.min(svc.getVar?.("TopIndex") ?? 0, top);
	controlSetVarAssoc(svc.gs, window.getControl(66), "TopIndex", shown, 0, top);
	updateQuickSlots(window, svc, pc); // :150–160
	updateControlStatus(); // :162
	refreshInventoryWindow(svc); // :163
	const slotCount = getSlotType(svc.gs, -1).Count;
	for (let i = 0; i < slotCount; i++) updateSlot(svc, pc, i); // :165–167
}

/**
 * RefreshInventoryWindow (iwd2/GUIINV.py:172–264) — zero-argument upstream, reading the module's
 * `InventoryWindow`; the port keeps that shape (the window is the one the init aliased). Paints the
 * name, the animated paperdoll (`SetAnimation(pdoll, 1, A_ANI_ACTIVE, pal)` over
 * METAL_COLOR..HAIR_COLOR), portrait 84, one encumbrance label, AC/hp pair, gold, the four COLGRAD
 * swatches, then the ground pile in `HorizontalSlots` order with `TopIndex * 2`.
 * — ported whole (r2016), unit-tested (r2016-iwd2-guiinv-window.test.js).
 */
export function refreshInventoryWindow(svc) {
	const window = inventoryWindow;
	if (!window) {
		Log(LogLevel.WARNING, "iwd2/GUIINV", "RefreshInventoryWindow: the window is not initialised");
		return null;
	}
	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.WARNING, "iwd2/GUIINV", "RefreshInventoryWindow: no PC is selected");
		return null;
	}
	// iwd2/GUIINV.py:178–179 — `GetPlayerName (pc, 0)` is the short name (REC-1, r2148).
	window.getControl(0x10000032)?.setText(getPlayerName(pc, 0));
	// :182–188 — paperdoll: CENTER_PICTURES is OR'd every refresh, and the animation is only
	// replaced when the doll's BAM exists (the palette is METAL_COLOR..HAIR_COLOR *inclusive*).
	const paperdoll = window.getControl(50);
	if (paperdoll) {
		paperdoll.setFlags(ButtonFlags.CENTER_PICTURES, BitOp.OR);
		const pdoll = getActorPaperDoll(svc, pc);
		if (svc.hasResource?.(pdoll, RES.RES_BAM)) {
			const pal = [];
			for (let c = IE.IE_METAL_COLOR; c <= IE.IE_HAIR_COLOR; c++) pal.push(pc.getStat(c));
			setAnimation(svc.gs, paperdoll, pdoll, 1, AnimationFlags.Active, pal);
		}
	}
	// :190–192 — the portrait control, separate from the paperdoll in IWD2.
	const portrait = window.getControl(84);
	if (portrait) {
		portrait.setPicture(getPlayerPortrait(svc.gs, pc.InParty, 0)?.Sprite ?? null);
	}
	// :194–195 — IWD2 has ONE label (`None` as the second control), so the shared helper
	// needs its family context: the "x/y" text, the 39537 suffix and the three-colour law.
	setEncumbranceLabels(window, 0x10000042, null, pc, svc.getFont, {
		isIWD2: true,
		getString: (ref) => svc.getString(ref),
		setColor: (control, color) => controlSetColor(svc.gs, control, color),
	});
	window.getControl(0x10000038)?.setText(String(getPlayerStat(pc, IE.IE_ARMORCLASS))); // :197–199 — GetPlayerStat
	window.getControl(0x10000039)?.setText(String(getPlayerStat(pc, IE.IE_HITPOINTS))); // :201–203
	window.getControl(0x1000003a)?.setText(String(getPlayerStat(pc, IE.IE_MAXHITPOINTS))); // :205–207 — GetPlayerStat
	window.getControl(0x10000040)?.setText(String(gameGetPartyGold({ game: svc.gs.getGame() }))); // :209–211
	// :213–230 — the four swatches read the BASE stat and keep the low byte.
	for (const [id, stat] of [
		[62, IE.IE_MAJOR_COLOR],
		[63, IE.IE_MINOR_COLOR],
		[82, IE.IE_HAIR_COLOR],
		[83, IE.IE_SKIN_COLOR],
	]) {
		setBAM(svc.gs, window.getControl(id), "COLGRAD", 0, 0, pc.getBase(stat) & 0xff);
	}
	// :232–256 — the ground pile: `TopIndex * 2`, six controls in HorizontalSlots order, each
	// mapped to its left-to-right index through the transposition table.
	const topIndex = Number(svc.getVar?.("TopIndex") ?? 0) * 2;
	for (const cid of Object.keys(HORIZONTAL_SLOTS)) {
		const button = window.getControl(Number(cid));
		if (!button) continue;
		const index = Math.min(5, HORIZONTAL_SLOTS[cid] - 68);
		const slotID = index + topIndex;
		const slot = getContainerItem(svc.gs, pc, slotID);
		if (isDraggingItem(svc.gs))
			button.setState(ButtonState.FAKEPRESSED); // :241–242
		else if (!slot)
			button.setState(ButtonState.LOCKED); // :243–244
		else button.setState(ButtonState.ENABLED); // :245–246
		bindItemSlotActions(svc, button, slotID, "ground", Boolean(slot)); // :247
		if (slot) button.setValue(slotID); // :254
		updateInventorySlot(svc, button, slot, "ground", pc); // :259
	}
	// :261–262 — graying for an uncontrollable actor.
	adjustWindowVisibility(window, pc, false, svc);
	return window;
}

/** ToggleInventoryWindow (iwd2/GUIINV.py:169) — no pause argument upstream, unlike bg2's `True`. */
export function toggleInventoryWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIINV",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initInventoryWindow(window, svc),
		(window) => updateInventoryWindow(window, svc),
	)(button);
}

/** OpenInventoryWindow (iwd2/GUIINV.py:170) — open once, no pause. */
export function openInventoryWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIINV",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initInventoryWindow(window, svc),
		(window) => updateInventoryWindow(window, svc),
	)(button);
}
