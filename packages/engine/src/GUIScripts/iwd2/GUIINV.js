// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUIINV.py — IWD2's inventory window.
//
// Slice 1 (this round) is the window-free core plus the quick-weapon law: the ground-slot
// transposition table (`GUIINV.py:26–31`), the paperdoll stance IWD2 pins at import (`:23`), the
// four-weapon change (`:132–137`) and the `Equipped` variable dance that drives those four radios
// (`:150–160`). The window itself — `InitInventoryWindow`, the ground-item scrollbar and slots, the
// colour pickers — follows in the next slices; nothing here is a stub, these are whole functions.
//
// The stance assignment is an import-time side effect upstream (`PaperDoll.StanceAnim = "G11"`).
// The port loads every GUI module once at boot, before a game type exists, so the stance is applied
// by `applyInventoryStance()` — called by the window slice once an IWD2 mount is known — and the
// value it applies is the same `"G11"`.

import { ButtonState } from "../../core/GUI/Button.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { setStanceAnim } from "../PaperDoll.js";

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
 * UpdateQuickSlots (GUIINV.py:150–160): publish the actor's equipped quick slot into the
 * `Equipped` variable, bind the four radio buttons (109–112) to it, and then paint exactly one of
 * them selected. The second loop exists upstream because `SetVarAssoc` alone does not settle the
 * radio state after the variable is rewritten — the port keeps both loops for the same reason.
 *
 * @param {object} window the GUIINV:2 window
 * @param {object} svc the GUI-script facade
 * @param {object} pc the party member whose quick slots are shown
 */
export function updateQuickSlots(window, svc, pc) {
	const equipped = Number(pc?.getEquippedQuickSlot?.() ?? 0);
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
