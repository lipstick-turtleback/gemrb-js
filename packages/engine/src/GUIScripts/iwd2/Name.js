// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Name.py — character generation, the name step (GUICG5).
//
// The smallest chargen window and the only one with no `CharOverview` dependency: it reads
// and writes the `CHARNAME` token and gates Done on a non-empty field. Back goes to
// `CharGen8`, Done to `CharGen9` (iwd2/Name.py:38–52).

import { ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";

/** Name.py:10–12 — the window, its text edit and the Done button. */
let nameWindow = null;
let nameField = null;
let doneButton = null;

/** Name.py:16 — GUICG window 5. */
const WINDOW_ID = 5;
const WINDOW_PACK = "GUICG";
/** Name.py:17–28 — the three authored controls. */
const DONE_BUTTON = 0;
const NAME_FIELD = 2;
const BACK_BUTTON = 3;

/**
 * BackPress (Name.py:38–42) — close, then the previous step.
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	nameWindow?.close?.();
	svc.setNextScript?.("CharGen8");
}

/**
 * NextPress (Name.py:44–52) — store the typed name in the `CHARNAME` token, close, and
 * move on to the last character-generation page.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	const name = nameField?.queryText?.() ?? "";
	svc.setToken?.("CHARNAME", name); // :49 — "seems like a good idea to store it here"
	nameWindow?.close?.();
	svc.setNextScript?.("CharGen9");
}

/**
 * EditChange (Name.py:54–60) — Done is only live once the field has text. The check is on
 * the raw length (`len(Name)==0`), so a field of spaces still counts as a name upstream.
 */
export function editChange() {
	const name = nameField?.queryText?.() ?? "";
	doneButton?.setState?.(name.length === 0 ? ButtonState.DISABLED : ButtonState.ENABLED);
}

/**
 * OnLoad (Name.py:13–36) — build GUICG 5, seed the field from the `CHARNAME` token, gate
 * Done on the seed, and hand the focus to the field.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when GUICG 5 is unavailable
 */
export function onLoad(svc) {
	nameWindow = svc.loadWindow?.(WINDOW_ID, WINDOW_PACK); // :16
	if (!nameWindow) {
		Log(LogLevel.ERROR, "iwd2/Name", "{} window {} is unavailable", WINDOW_PACK, WINDOW_ID);
		return null;
	}

	const backButton = nameWindow.getControl(BACK_BUTTON); // :17–19
	backButton?.setText?.(svc.getString?.(15416) ?? "");
	backButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // :19 MakeEscape

	doneButton = nameWindow.getControl(DONE_BUTTON); // :21–24
	doneButton?.setText?.(svc.getString?.(11973) ?? "");
	doneButton?.setHotKey?.(GEM_KEY.RETURN, 0, false); // MakeDefault (:24)
	doneButton?.setState?.(ButtonState.DISABLED); // :24

	nameField = nameWindow.getControl(NAME_FIELD); // :26–28
	nameField?.setText?.(svc.getToken?.("CHARNAME") ?? "");
	editChange(); // :28 — the seeded name decides whether Done starts enabled

	doneButton?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :30
	backButton?.setAction?.(ControlAction.Click, () => backPress(svc)); // :31
	nameField?.setAction?.(ControlAction.ValueChange, () => editChange()); // :32 OnChange

	nameWindow.focus?.(); // :33
	nameField?.focus?.(); // :34 — the field takes the keyboard
	return nameWindow;
}

/** The module's window and field (Name.py:10–12), for tests. */
export function getNameWindow() {
	return nameWindow;
}
