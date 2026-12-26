// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CSound.py — character generation, character sound (GUICG19).
//
// The voice-set page, and the only chargen page whose content comes from the sound
// directories rather than a table: the list is `CHR_SOUNDS` (`:41`), the *ordering* of the
// previews comes from `CHARSND.2DA`'s row names (`:24–25`), and the default entry depends
// on the gender picked three pages earlier — 0 (the first female set) or 21 (`:42–45`).
//
// "Play" and "select" are the same action upstream (`SelectSound` simply calls
// `PlayPress`, `:70–72`), so a click on the list previews the set with the next `CHARSND`
// verbal constant and advances the index; `SetPlayerSound` writes the set on the character
// there and then, and Done only moves on. `SoundIndex` is module state that wraps, and the
// wrap is the only bound this page needs (`:87–92`).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { RESOURCE_DIRECTORY } from "../../core/Interface.js";
import { controlSetVarAssoc, textAreaListResources } from "../../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin } from "./CharOverview.js";

/** CSound.py:11–15 — the window, its list, Done and the preview cursor. */
let soundWindow = null;
let textAreaControl = null;
let doneButton = null;
let soundIndex = 0;
let verbalConstants = [];

/** CSound.py:21 — GUICG window 19; `:27–49` the authored controls. */
const WINDOW_ID = 19;
const WINDOW_PACK = "GUICG";
const DONE_BUTTON = 0;
const BACK_BUTTON = 10;
const LIST_CONTROL = 45;
const HELP_CONTROL = 50;
const PLAY_BUTTON = 47;
/** CSound.py:28, :32, :36, :49 — the strrefs. */
const STR_BACK = 15416;
const STR_DONE = 36789;
const STR_HELP = 17236;
const STR_PLAY = 17318;
/** CSound.py:43, :45 — the first female set and the first male one. */
const FEMALE_FIRST_SOUND = 0;
const MALE_FIRST_SOUND = 21;

/**
 * BackPress (CSound.py:57–62) — close, back to the colour page, and scrap the sound value.
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	soundWindow?.close?.(); // :59
	svc.SetNextScript("Appearance"); // :60
	svc.SetVar("Sound", 0); // :61 — scrapping the sound value
}

/**
 * NextPress (CSound.py:64–68) — close and on to the name page.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	soundWindow?.close?.(); // :66
	svc.SetNextScript("CharGen8"); // :67 — name
}

/**
 * PlayPress (CSound.py:74–85) — write the chosen set on the character and speak the next
 * `CHARSND` constant in the list's order.
 * @param {object} svc the GUI-script facade
 */
export function playPress(svc) {
	const charSound = textAreaControl?.queryText?.() ?? ""; // :77
	const myChar = svc.GetVar("Slot"); // :78
	svc.SetPlayerSound(myChar, charSound); // :80
	// :82 — play it as a sound slot, so any previous yells are quieted
	const constant = Number.parseInt(verbalConstants[soundIndex], 10);
	if (Number.isNaN(constant)) {
		Log(
			LogLevel.WARNING,
			"CSound",
			"PlayPress: CHARSND row '{}' is not a number",
			verbalConstants[soundIndex],
		);
	} else svc.VerbalConstant(myChar, constant);
	nextSound(); // :84
}

/**
 * SelectSound (CSound.py:70–72) — picking a list entry is the same as pressing Play.
 * @param {object} svc the GUI-script facade
 */
export function selectSound(svc) {
	playPress(svc);
}

/**
 * NextSound (CSound.py:87–92) — advance the preview cursor, wrapping at the table's size.
 * The wrap is the loop bound: `soundIndex` is never more than `verbalConstants.length`.
 */
export function nextSound() {
	soundIndex += 1; // :89
	if (soundIndex >= verbalConstants.length) soundIndex = 0; // :90–91
	return soundIndex;
}

/**
 * OnLoad (CSound.py:17–55) — build GUICG 19, list the sound folders, and preselect the
 * gender's first set.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	soundWindow = svc.LoadWindow?.(WINDOW_ID, WINDOW_PACK); // :21
	if (!soundWindow) {
		Log(LogLevel.ERROR, "CSound", "OnLoad: GUICG window {} is unavailable", WINDOW_ID);
		return null;
	}
	positionCharGenWin(soundWindow); // :22

	const charSoundTable = svc.LoadTable?.("CHARSND"); // :24
	if (!charSoundTable) {
		Log(LogLevel.ERROR, "CSound", "OnLoad: charsnd.2da is not loaded");
		soundWindow.close?.();
		return null;
	}
	verbalConstants = []; // :25 — the verbal-constant order is the table's row order
	for (let i = 0; i < charSoundTable.getRowCount(); i++)
		verbalConstants.push(charSoundTable.getRowName(i));
	// `SoundIndex` is NOT reset here: upstream only zeroes it at module scope (CSound.py:14), and
	// GUIScript::LoadScript re-imports through the module cache (GUIScript.cpp:13299), so a return
	// visit to this screen resumes the cycle where the last one stopped.

	const backButton = soundWindow.getControl(BACK_BUTTON); // :27–29
	backButton?.setText?.(svc.GetString(STR_BACK));
	backButton?.makeEscape?.();

	doneButton = soundWindow.getControl(DONE_BUTTON); // :31–33
	doneButton?.setText?.(svc.GetString(STR_DONE));
	doneButton?.makeDefault?.();

	soundWindow.getControl(HELP_CONTROL)?.setText?.(svc.GetString(STR_HELP)); // :35–36

	textAreaControl = soundWindow.getControl(LIST_CONTROL); // :38–39
	if (!textAreaControl) {
		Log(LogLevel.ERROR, "CSound", "OnLoad: GUICG:19 has no sound list");
		soundWindow.close?.();
		return null;
	}
	textAreaControl.setAction?.(ControlAction.Select, () => selectSound(svc)); // :39 — OnSelect
	textAreaListResources(svc.gs ?? svc, textAreaControl, RESOURCE_DIRECTORY.CHR_SOUNDS); // :41
	svc.SetVar("Sound", svc.GetVar("Gender") === 2 ? FEMALE_FIRST_SOUND : MALE_FIRST_SOUND); // :42–45
	controlSetVarAssoc(svc.gs ?? svc, textAreaControl, "Sound", 0); // :46

	const playButton = soundWindow.getControl(PLAY_BUTTON); // :48–49
	playButton?.setText?.(svc.GetString(STR_PLAY));

	doneButton?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :51
	backButton?.setAction?.(ControlAction.Click, () => backPress(svc)); // :52
	playButton?.setAction?.(ControlAction.Click, () => playPress(svc)); // :53
	soundWindow.focus?.(); // :54
	return soundWindow;
}

/** The module state (CSound.py:11–15), for tests and the sibling pages. */
export function getSoundWindow() {
	return soundWindow;
}
export function getTextAreaControl() {
	return textAreaControl;
}
export function getDoneButton() {
	return doneButton;
}
export function getSoundIndex() {
	return soundIndex;
}
export function getVerbalConstants() {
	return verbalConstants;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetCSoundState() {
	soundWindow = null;
	textAreaControl = null;
	doneButton = null;
	soundIndex = 0;
	verbalConstants = [];
}
