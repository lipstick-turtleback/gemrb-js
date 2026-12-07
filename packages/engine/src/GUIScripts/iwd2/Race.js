// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Race.py — character generation, race (GUICG2).
//
// Seven radiobuttons filled straight from `RACETEXT.2DA`: each row's `NAME` becomes the
// label and its `ID` the `BaseRace` dictionary value, so the button press and the stat
// both carry the *game's* race id, not the row index. A race whose `SUBRACES` row says
// `PURE_RACE == 0` shows its description and lets Done go; every other race hands over to
// the subrace page instead (Race.py:56–69), which is the only branch where the window
// itself closes on a press.

import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { BitOp } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { controlSetVarAssoc, GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { getRaceRowName } from "../GUICommon.js";
import { positionCharGenWin } from "./CharOverview.js";

/** Race.py:12–15 — the window, its description area, Done and the subrace table. */
let raceWindow = null;
let textAreaControl = null;
let doneButton = null;
let subRacesTable = null;

/** Race.py:21 — GUICG window 8. */
const WINDOW_ID = 8;
const WINDOW_PACK = "GUICG";
/** Race.py:26–48 — the authored controls: seven race buttons, then the frame. */
const DONE_BUTTON = 0;
const RACE_FIRST = 2;
const RACE_COUNT = 7;
const TEXT_AREA = 9;
const BACK_BUTTON = 11;
/** Race.py:39 — the shared "Back" strref. */
const STR_BACK = 15416;
/** Race.py:43, :48 — Done's label and the page's own blurb. */
const STR_DONE = 36789;
const STR_DESCRIPTION = 17237;

/**
 * Put a 2DA cell on a control. Upstream hands the cell to `SetText`, which takes a strref;
 * the port draws already-resolved text, so a numeric cell is looked up first and a textual
 * one (a `NAME` label) is used as it is — the same two shapes upstream's `GetValue` returns.
 */
function setCellText(svc, control, value) {
	if (typeof value === "number") control?.setText?.(svc.GetString(value));
	else control?.setText?.(String(value ?? ""));
}

/**
 * RacePress (Race.py:56–69) — remember the race, then branch on the subrace table.
 * @param {object} svc the GUI-script facade
 */
export function racePress(svc) {
	const race = svc.GetVar("BaseRace"); // :58
	svc.SetVar("Race", race); // :59
	const slot = svc.GetVar("Slot"); // :60
	const raceId = getRaceRowName(slot, race, getCommonTables()); // :60
	if (!raceId) {
		Log(LogLevel.WARNING, "Race", "RacePress: no racetext row for race id {}", race);
		return;
	}
	if (!subRacesTable) {
		Log(LogLevel.ERROR, "Race", "RacePress: subraces.2da is not loaded");
		return;
	}
	const hasSubRaces = tableGetValue(subRacesTable, raceId, "PURE_RACE"); // :61
	if (hasSubRaces === 0) {
		setCellText(svc, textAreaControl, tableGetValue(getCommonTables()?.Races, raceId, "DESCSTR")); // :63
		doneButton?.setState?.(ButtonState.ENABLED); // :64
		return;
	}
	raceWindow?.close?.(); // :66–67
	svc.SetNextScript("SubRaces"); // :68
}

/**
 * BackPress (Race.py:71–76) — close, back to `CharGen2`, and scrap the race value.
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	raceWindow?.close?.();
	svc.SetNextScript("CharGen2");
	svc.SetVar("BaseRace", 0); // :75 — scrapping the race value
}

/**
 * NextPress (Race.py:78–82) — close and move on to the class page.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	raceWindow?.close?.();
	svc.SetNextScript("CharGen3"); // :81 — class
}

/**
 * OnLoad (Race.py:17–54) — build GUICG 8 from `RACETEXT.2DA`, with Done disabled until a
 * pure race is picked.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	const tables = getCommonTables();
	if (!tables?.Races) {
		Log(LogLevel.ERROR, "Race", "OnLoad: the common tables are not loaded");
		return null;
	}
	const window = svc.LoadWindow?.(WINDOW_ID, WINDOW_PACK); // :21
	if (!window) {
		Log(LogLevel.ERROR, "Race", "OnLoad: GUICG window {} is unavailable", WINDOW_ID);
		return null;
	}
	raceWindow = window;
	positionCharGenWin(window); // :22

	subRacesTable = svc.LoadTable("SUBRACES"); // :24

	for (let i = RACE_FIRST; i < RACE_FIRST + RACE_COUNT; i++) {
		// :26–28 — every race button is a radiobutton (a second loop fills them, upstream).
		window.getControl(i)?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	}

	for (let i = 0; i < RACE_COUNT; i++) {
		const button = window.getControl(i + RACE_FIRST); // :31
		const raceName = tables.Races.getRowName(i); // :32
		setCellText(svc, button, tableGetValue(tables.Races, raceName, "NAME")); // :33
		button?.setState?.(ButtonState.ENABLED); // :34
		button?.setAction?.(ControlAction.Click, () => racePress(svc)); // :35
		controlSetVarAssoc(
			svc.gs ?? svc,
			button,
			"BaseRace",
			tableGetValue(tables.Races, raceName, "ID", GTV.INT), // :36
		);
	}

	const backButton = window.getControl(BACK_BUTTON); // :38–40
	backButton?.setText?.(svc.GetString(STR_BACK));
	backButton?.makeEscape?.();

	doneButton = window.getControl(DONE_BUTTON); // :42–45
	doneButton?.setText?.(svc.GetString(STR_DONE));
	doneButton?.setState?.(ButtonState.DISABLED);
	doneButton?.makeDefault?.();

	textAreaControl = window.getControl(TEXT_AREA); // :47–48
	textAreaControl?.setText?.(svc.GetString(STR_DESCRIPTION));
	window.setEventProxy?.(textAreaControl); // :49 — the description area owns the wheel

	doneButton?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :51
	backButton?.setAction?.(ControlAction.Click, () => backPress(svc)); // :52
	window.focus?.(); // :53
	return window;
}

/** The module's window, description area and tables (Race.py:12–15), for tests. */
export function getRaceWindow() {
	return raceWindow;
}
export function getTextAreaControl() {
	return textAreaControl;
}
export function getDoneButton() {
	return doneButton;
}
export function getSubRacesTable() {
	return subRacesTable;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetRaceState() {
	raceWindow = null;
	textAreaControl = null;
	doneButton = null;
	subRacesTable = null;
}
