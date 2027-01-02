// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/SubRaces.py — character generation, the subrace page
// (GUICG54), which `Race.py:68` hands over to when `SUBRACES.PURE_RACE` is non-zero.
//
// Four buttons: control 1 is always the pure race the player came from, and controls 2–4
// are the up-to-three subraces the table names. All four bind one `Race` value — the
// `RACETEXT.ID` of whichever row they show — and it is that id `CharGen3` copies into
// `IE_RACE`/`IE_SUBRACE`. A subrace that does not exist is not hidden but emptied: its
// button keeps its place in the window and loses its picture and label
// (`:46–49`), which is why the page draws the same layout for every race.
//
// `PURE_RACE` is a row **name**, not a flag: on a race that has subraces it holds the name
// of the pure row (e.g. `ELF`) which this page then reads `UPPERCASE`, `ID` and `DESCSTR`
// from; only 0 means "this race has no subraces" (`Race.py:62`).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { controlSetVarAssoc, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { showChoice } from "../CharGenCommon.js";
import { getCommonTables } from "../CommonTables.js";
import { setCellText } from "../GUIClasses.js";
import { getRaceRowName } from "../GUICommon.js";
import { positionCharGenWin } from "./CharOverview.js";

/** SubRaces.py:12–15 — the window, its description area, Done and the subrace table. */
let raceWindow = null;
let textAreaControl = null;
let doneButton = null;
let subRacesTable = null;

/** SubRaces.py:21 — GUICG window 54, the page Race hands over to. */
const WINDOW_ID = 54;
const WINDOW_PACK = "GUICG";
/** SubRaces.py:26–73 — the authored controls: the pure race, three subraces, the frame. */
const DONE_BUTTON = 0;
const PURE_BUTTON = 1;
const SUBRACE_FIRST = 2;
const SUBRACE_COUNT = 3;
const TEXT_AREA = 6;
const BACK_BUTTON = 8;
/** SubRaces.py:60, :64 — the shared Back strref and Done's label. */
const STR_BACK = 15416;
const STR_DONE = 36789;

/**
 * `Table::GetValue` answers 0 for a cell the table does not have; the 2DA default marker
 * (`*`) is that same "no value" case here, while any name ("WILD") means a real subrace.
 */
function cellInt(value) {
	return value === "*" || value === undefined ? 0 : value;
}

/**
 * SubRacePress (SubRaces.py:77–81) — describe the subrace just picked.
 * @param {object} svc the GUI-script facade
 */
export function subRacePress(svc) {
	const slot = svc.GetVar("Slot"); // :79
	const race = svc.GetVar("Race");
	const raceName = getRaceRowName(slot, race, getCommonTables());
	if (!raceName) {
		Log(LogLevel.WARNING, "SubRaces", "SubRacePress: no racetext row for race id {}", race);
		return;
	}
	setCellText(
		textAreaControl,
		tableGetValue(getCommonTables()?.Races, raceName, "DESCSTR"),
		svc.GetString,
	); // :80
}

/**
 * BackPress (SubRaces.py:83–89) — back to the race page, scrapping both race values.
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	raceWindow?.close?.();
	svc.SetNextScript("Race"); // :86
	svc.SetVar("Race", 0); // :87 — scrapping the subrace value
	svc.SetVar("BaseRace", 0); // :88 — scrapping the race value
}

/**
 * NextPress (SubRaces.py:91–95) — close and on to the class page.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	raceWindow?.close?.();
	svc.SetNextScript("CharGen3"); // :94 — class
}

/**
 * OnLoad (SubRaces.py:17–75) — build GUICG 54 from the `SUBRACES` row of the race the
 * previous page recorded.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	const tables = getCommonTables();
	if (!tables?.Races) {
		Log(LogLevel.ERROR, "SubRaces", "OnLoad: the common tables are not loaded");
		return null;
	}
	const window = svc.LoadWindow?.(WINDOW_ID, WINDOW_PACK); // :21
	if (!window) {
		Log(LogLevel.ERROR, "SubRaces", "OnLoad: GUICG window {} is unavailable", WINDOW_ID);
		return null;
	}
	raceWindow = window;
	positionCharGenWin(window); // :22

	subRacesTable = svc.LoadTable("SUBRACES"); // :24
	if (!subRacesTable) {
		Log(LogLevel.ERROR, "SubRaces", "OnLoad: subraces.2da is not loaded");
		return null;
	}

	for (let i = PURE_BUTTON; i <= PURE_BUTTON + SUBRACE_COUNT; i++) {
		// :26–28 — the pure race and its three subraces are all radiobuttons
		window.getControl(i)?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	}

	const slot = svc.GetVar("Slot"); // :30
	const baseRace = svc.GetVar("BaseRace");
	const raceName = getRaceRowName(slot, baseRace, tables);
	if (!raceName) {
		Log(LogLevel.ERROR, "SubRaces", "OnLoad: no racetext row for base race {}", baseRace);
		window.close?.();
		return null;
	}
	const pureRace = tableGetValue(subRacesTable, raceName, "PURE_RACE"); // :31

	// :32–38 — control 1 is the pure race the player came from.
	const pureButton = window.getControl(PURE_BUTTON);
	setCellText(pureButton, tableGetValue(tables.Races, pureRace, "UPPERCASE"), svc.GetString); // :33–34
	pureButton?.setState?.(ButtonState.ENABLED); // :35
	pureButton?.setAction?.(ControlAction.Click, () => subRacePress(svc)); // :36
	controlSetVarAssoc(
		svc.gs ?? svc,
		pureButton,
		"Race",
		tableGetValue(tables.Races, pureRace, "ID"), // :37–38
	);

	// :42–57 — the three subraces, each named "{PURE}_{SUBRACE<n>}" in racetext.
	for (let i = 1; i <= SUBRACE_COUNT; i++) {
		const label = `SUBRACE${i}`; // :43
		const hasSubRace = cellInt(tableGetValue(subRacesTable, raceName, label)); // :44
		const button = window.getControl(i + 1); // :45
		if (!button) {
			Log(LogLevel.WARNING, "SubRaces", "OnLoad: GUICG:54 control {} is missing", i + 1);
			continue;
		}
		if (hasSubRace === 0) {
			// :47–49 — an absent subrace keeps its place, emptied.
			button.setState?.(ButtonState.DISABLED);
			button.setFlags?.(ButtonFlags.NO_IMAGE, BitOp.OR);
			button.setText?.("");
			continue;
		}
		const subRaceName = `${pureRace}_${hasSubRace}`; // :51
		setCellText(button, tableGetValue(tables.Races, subRaceName, "UPPERCASE"), svc.GetString); // :52–53
		button.setState?.(ButtonState.ENABLED); // :54
		button.setAction?.(ControlAction.Click, () => subRacePress(svc)); // :55
		controlSetVarAssoc(
			svc.gs ?? svc,
			button,
			"Race",
			tableGetValue(tables.Races, subRaceName, "ID"),
		); // :56–57
	}
	showChoice(window, "Race", tableGetValue(tables.Races, pureRace, "ID")); // the one the text describes

	const backButton = window.getControl(BACK_BUTTON); // :59–61
	backButton?.setText?.(svc.GetString(STR_BACK));
	backButton?.makeEscape?.();

	doneButton = window.getControl(DONE_BUTTON); // :63–66
	doneButton?.setText?.(svc.GetString(STR_DONE));
	doneButton?.setState?.(ButtonState.ENABLED); // :65 — the page always has a choice
	doneButton?.makeDefault?.();

	textAreaControl = window.getControl(TEXT_AREA); // :68–69
	setCellText(textAreaControl, tableGetValue(tables.Races, raceName, "DESCSTR"), svc.GetString);
	window.setEventProxy?.(textAreaControl); // :70

	doneButton?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :72
	backButton?.setAction?.(ControlAction.Click, () => backPress(svc)); // :73
	window.focus?.(); // :74
	return window;
}

/** The module's window and controls (SubRaces.py:12–15), for tests. */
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
export function resetSubRacesState() {
	raceWindow = null;
	textAreaControl = null;
	doneButton = null;
	subRacesTable = null;
}
