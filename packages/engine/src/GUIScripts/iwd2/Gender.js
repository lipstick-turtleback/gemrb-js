// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Gender.py — character generation, gender (GUICG1).
//
// The first page of IWD2's chargen chain, and the one that sets `IE_SEX`: `CharGen` opens
// it, Back returns to `CharGen`, Done records the stat and hands over to the shared
// appearance page (`GUIPortraitCommon`). The window carries two independent radio pairs —
// the two icon buttons (GUICG:7/8) and the two text buttons (GUICG:2/3) — both bound to
// the same `Gender` dictionary variable, so clicking either half selects both.
//
// One upstream asymmetry is kept: Done is disabled on load and only the *icon* pair
// re-enables it (`ClickedMale`/`ClickedFemale`, Gender.py:60–68); the text pair's press
// handlers are the same two functions, so both halves enable it equally.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { WindowPosition } from "../../core/GUI/Window.js";
import { controlSetVarAssoc } from "../../plugins/GUIScript/GUIScript.js";
import { showChoice } from "../CharGenCommon.js";
import { positionCharGenWin } from "./CharOverview.js";

/** Gender.py:11–13 — the window, its description area and the Done button. */
let genderWindow = null;
let textAreaControl = null;
let doneButton = null;

/** Gender.py:18 — GUICG window 1, bottom-centred. */
const WINDOW_ID = 1;
const WINDOW_PACK = "GUICG";
const WINDOW_POS = WindowPosition.Bottom | WindowPosition.Centered;
/** Gender.py:21–53 — the authored control ids. */
const DONE_BUTTON = 0;
const MALE_LABEL = 2;
const FEMALE_LABEL = 3;
const TEXT_AREA = 5;
const BACK_BUTTON = 6;
const MALE_ICON = 7;
const FEMALE_ICON = 8;

/** The strrefs the page draws (Gender.py:22, :26, :30, :44, :48, :61, :66). */
const STR = Object.freeze({
	BACK: 15416,
	DONE: 36789,
	DESCRIPTION: 17236,
	MALE_LABEL: 1050,
	FEMALE_LABEL: 1051,
	MALE_TEXT: 13083,
	FEMALE_TEXT: 13084,
});

/**
 * The `GemRB` module surface the page calls (`Gender.py:18–83`). A facade missing one of
 * these used to fail as a `TypeError` inside a press handler, after the window was up;
 * rule 12 wants the refusal named before anything is built.
 */
const FACADE = Object.freeze([
	"LoadWindow",
	"GetVar",
	"SetVar",
	"SetPlayerStat",
	"SetNextScript",
	"GetString",
]);

function requireFacade(svc) {
	for (const name of FACADE) {
		if (typeof svc?.[name] !== "function") {
			Log(LogLevel.ERROR, "Gender", "OnLoad: the GemRB facade has no {}", name);
			return null;
		}
	}
	return svc;
}

/**
 * ClickedMale (Gender.py:60–63) — swap the description and let Done go.
 * @param {object} svc the GUI-script facade
 */
export function clickedMale(svc) {
	textAreaControl?.setText?.(svc.GetString(STR.MALE_TEXT));
	doneButton?.setState?.(ButtonState.ENABLED);
}

/**
 * ClickedFemale (Gender.py:65–68) — the other half of the pair.
 * @param {object} svc the GUI-script facade
 */
export function clickedFemale(svc) {
	textAreaControl?.setText?.(svc.GetString(STR.FEMALE_TEXT));
	doneButton?.setState?.(ButtonState.ENABLED);
}

/**
 * BackPress (Gender.py:70–75) — close, back to `CharGen`, and scrap the gender value.
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	genderWindow?.close?.();
	svc.SetNextScript("CharGen");
	svc.SetVar("Gender", 0); // :74 — scrapping the gender value
}

/**
 * NextPress (Gender.py:77–84) — store the choice on the character (`IE_SEX`) and move to
 * the appearance page.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	genderWindow?.close?.();
	const gender = svc.GetVar("Gender"); // :80
	const myChar = svc.GetVar("Slot"); // :81
	svc.SetPlayerStat(myChar, IE.IE_SEX, gender); // :82
	svc.SetNextScript("GUIPortraitCommon"); // :83 — appearance
}

/**
 * OnLoad (Gender.py:15–58) — build GUICG 1: the two radio pairs, the description area,
 * and Done disabled until a gender is picked.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	if (!requireFacade(svc)) return null;
	const window = svc.LoadWindow?.(WINDOW_ID, WINDOW_PACK, WINDOW_POS);
	if (!window) {
		Log(LogLevel.ERROR, "Gender", "OnLoad: GUICG window {} is unavailable", WINDOW_ID);
		return null;
	}
	genderWindow = window;
	positionCharGenWin(window); // :19

	const backButton = window.getControl(BACK_BUTTON); // :21–23
	backButton?.setText?.(svc.GetString(STR.BACK));
	backButton?.makeEscape?.();

	doneButton = window.getControl(DONE_BUTTON); // :25–27
	doneButton?.setText?.(svc.GetString(STR.DONE));
	doneButton?.makeDefault?.();

	textAreaControl = window.getControl(TEXT_AREA); // :29–30
	textAreaControl?.setText?.(svc.GetString(STR.DESCRIPTION));

	// :32–39 — the two icon radiobuttons. They carry no text, only the picture the CHU
	// authored, and they are the pair whose handlers enable Done.
	const maleIcon = window.getControl(MALE_ICON);
	maleIcon?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	maleIcon?.setAction?.(ControlAction.Click, () => clickedMale(svc));
	const femaleIcon = window.getControl(FEMALE_ICON);
	femaleIcon?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	femaleIcon?.setAction?.(ControlAction.Click, () => clickedFemale(svc));
	controlSetVarAssoc(svc.gs ?? svc, maleIcon, "Gender", 1); // :38
	controlSetVarAssoc(svc.gs ?? svc, femaleIcon, "Gender", 2); // :39

	// :42–53 — the two labelled radiobuttons, bound to the same variable.
	const maleLabel = window.getControl(MALE_LABEL);
	maleLabel?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	maleLabel?.setText?.(svc.GetString(STR.MALE_LABEL));
	const femaleLabel = window.getControl(FEMALE_LABEL);
	femaleLabel?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	femaleLabel?.setText?.(svc.GetString(STR.FEMALE_LABEL));
	controlSetVarAssoc(svc.gs ?? svc, maleLabel, "Gender", 1); // :50
	controlSetVarAssoc(svc.gs ?? svc, femaleLabel, "Gender", 2); // :51
	showChoice(window, "Gender", 0);
	maleLabel?.setAction?.(ControlAction.Click, () => clickedMale(svc)); // :52
	femaleLabel?.setAction?.(ControlAction.Click, () => clickedFemale(svc)); // :53

	doneButton?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :54
	backButton?.setAction?.(ControlAction.Click, () => backPress(svc)); // :55
	doneButton?.setState?.(ButtonState.DISABLED); // :56
	window.focus?.(); // :57
	return window;
}

/** The module's window, its description area and Done (Gender.py:11–13), for tests. */
export function getGenderWindow() {
	return genderWindow;
}
export function getTextAreaControl() {
	return textAreaControl;
}
export function getDoneButton() {
	return doneButton;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetGenderState() {
	genderWindow = null;
	textAreaControl = null;
	doneButton = null;
}
