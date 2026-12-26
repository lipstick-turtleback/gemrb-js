// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/ImportFile.py — character generation, import (GUICG20).
//
// The "Import" button of the overview frame opens this page instead of walking the steps:
// the main chargen window stays up behind it with its own three frame buttons disabled
// (`:44–47`), and the player picks an exported `.CHR` from the list. Selecting one creates
// the character *into the chargen slot* — `CreatePlayer(name, slot | 0x8000, 1)`, the
// high bit being GemRB's "this is a PC being created" flag (`:81`) — and copies its
// portraits into the tokens the rest of the chain reads.
//
// Only a selection unlocks Done, and Done does not save: it sets `ImportedChar` and hands
// over to `CharGen7`, which is where the imported character is picked up. Cancel returns
// to whatever opened the page, which the overview recorded in the `NextScript` token
// (`CharOverview.py:294`).
//
// Upstream keeps a comment at `:60–65` admitting the hand-off is fuzzy — the character
// exists as a complete object but chargen has no object of its own. The port keeps the
// behaviour (and the comment's meaning) rather than inventing a merge.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { RESOURCE_DIRECTORY } from "../../core/Interface.js";
import { textAreaListResources } from "../../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin } from "./CharOverview.js";

/** ImportFile.py:12–16 — the two windows and the controls they keep. */
let mainWindow = null;
let portraitButton = null;
let importWindow = null;
let textAreaControl = null;
let doneButton = null;

/** ImportFile.py:22, :27 — the overview frame and the page itself. */
const MAIN_WINDOW_ID = 0;
const IMPORT_WINDOW_ID = 20;
const WINDOW_PACK = "GUICG";
/** ImportFile.py:24–41 — the authored controls. */
const PORTRAIT_BUTTON = 12;
const LIST_CONTROL = 2;
const TEXT_CONTROL = 4;
const DONE_BUTTON = 0;
const CANCEL_BUTTON = 1;
/** ImportFile.py:45 — the overview frame's buttons this page switches off. */
const DISABLED_MAIN_BUTTONS = Object.freeze([16, 13, 15]);
/** ImportFile.py:31, :37, :41 — the strrefs. */
const STR_HELP = 10963;
const STR_DONE = 36789;
const STR_CANCEL = 15416;
/** ImportFile.py:81 — the "creating a PC" flag CreatePlayer's slot argument carries. */
const CREATE_PC_FLAG = 0x8000;

/**
 * DonePress (ImportFile.py:55–68) — both windows close and the chain continues; the
 * imported character is flagged for whoever reads `ImportedChar` later.
 * @param {object} svc the GUI-script facade
 */
export function donePress(svc) {
	importWindow?.close?.(); // :56–57
	mainWindow?.close?.(); // :58–59
	svc.SetVar("ImportedChar", 1); // :66
	svc.SetNextScript("CharGen7"); // :67
}

/**
 * CancelPress (ImportFile.py:70–76) — back to the script that opened the page.
 * @param {object} svc the GUI-script facade
 */
export function cancelPress(svc) {
	importWindow?.close?.(); // :71–72
	mainWindow?.close?.(); // :73–74
	svc.SetNextScript(svc.GetToken("NextScript")); // :75
}

/**
 * SelectFile (ImportFile.py:78–90) — create the picked `.CHR` into the chargen slot and
 * mirror its portraits into the tokens the rest of the chain reads.
 * @param {object} svc the GUI-script facade
 */
export function selectFile(svc) {
	const fileName = textAreaControl?.queryText?.() ?? ""; // :79
	const slot = svc.GetVar("Slot"); // :80
	if (!fileName) {
		Log(LogLevel.WARNING, "ImportFile", "SelectFile: no .CHR selected");
		return;
	}
	svc.CreatePlayer(fileName, slot | CREATE_PC_FLAG, 1); // :81
	svc.SetToken("CHARNAME", svc.GetPlayerName(slot)); // :82
	const portrait = svc.GetPlayerPortrait(slot, 0); // :83
	svc.SetToken("SmallPortrait", svc.GetPlayerPortrait(slot, 1)?.ResRef ?? ""); // :84
	svc.SetToken("LargePortrait", portrait?.ResRef ?? ""); // :85
	portraitButton?.setPicture?.(portrait?.Sprite ?? null, "NOPORTLG"); // :87
	importWindow?.focus?.(); // :88 — bring the page to the front
	doneButton?.setState?.(ButtonState.ENABLED); // :89
}

/**
 * OnLoad (ImportFile.py:18–53) — build the page over the overview frame.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the import window, or null when it could not be built
 */
export function onLoad(svc) {
	mainWindow = svc.LoadWindow?.(MAIN_WINDOW_ID, WINDOW_PACK); // :22
	if (!mainWindow) {
		Log(LogLevel.ERROR, "ImportFile", "OnLoad: GUICG window 0 is unavailable");
		return null;
	}
	portraitButton = mainWindow.getControl(PORTRAIT_BUTTON); // :24
	portraitButton?.setFlags?.(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET); // :25

	const window = svc.LoadWindow?.(IMPORT_WINDOW_ID, WINDOW_PACK); // :27
	if (!window) {
		Log(LogLevel.ERROR, "ImportFile", "OnLoad: GUICG window 20 is unavailable");
		mainWindow.close?.();
		return null;
	}
	importWindow = window;
	positionCharGenWin(window); // :28

	window.getControl(TEXT_CONTROL)?.setText?.(svc.GetString(STR_HELP)); // :30–31

	textAreaControl = window.getControl(LIST_CONTROL); // :33
	if (!textAreaControl) {
		Log(LogLevel.ERROR, "ImportFile", "OnLoad: GUICG:20 has no export list");
		importWindow.close?.();
		mainWindow.close?.();
		return null;
	}
	textAreaListResources(svc.gs ?? svc, textAreaControl, RESOURCE_DIRECTORY.CHR_EXPORTS); // :34

	doneButton = window.getControl(DONE_BUTTON); // :36–38
	doneButton?.setText?.(svc.GetString(STR_DONE));
	doneButton?.setState?.(ButtonState.DISABLED);

	const cancelButton = window.getControl(CANCEL_BUTTON); // :40–42
	cancelButton?.setText?.(svc.GetString(STR_CANCEL));
	cancelButton?.makeEscape?.();

	// :44–47 — the overview frame's three extraneous buttons go dark behind the page.
	for (const id of DISABLED_MAIN_BUTTONS) {
		mainWindow.getControl(id)?.setState?.(ButtonState.DISABLED);
	}

	doneButton?.setAction?.(ControlAction.Click, () => donePress(svc)); // :49
	cancelButton?.setAction?.(ControlAction.Click, () => cancelPress(svc)); // :50
	textAreaControl.setAction?.(ControlAction.Select, () => selectFile(svc)); // :51 — OnSelect
	window.focus?.(); // :52
	return window;
}

/** The module state (ImportFile.py:12–16), for tests. */
export function getMainWindow() {
	return mainWindow;
}
export function getImportWindow() {
	return importWindow;
}
export function getPortraitButton() {
	return portraitButton;
}
export function getTextAreaControl() {
	return textAreaControl;
}
export function getDoneButton() {
	return doneButton;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetImportFileState() {
	mainWindow = null;
	portraitButton = null;
	importWindow = null;
	textAreaControl = null;
	doneButton = null;
}
