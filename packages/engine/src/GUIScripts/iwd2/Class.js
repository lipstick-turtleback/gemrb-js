// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Class.py — character generation, class and kit (GUICG2).
//
// IWD2 picks a class in two passes over the *same* buttons. `SetupClassList` fills GUICG:2
// with the base classes a race may take (row `CLASS` column 0, `clsrcreq` non-zero for the
// race), binding each to its **1-based row index** in `Class`; picking one that has kits
// then rewrites those buttons with that class's kit rows (`CLASS` == the base class's
// `CLASSID`), which bind the same variable the same way. Done therefore means two
// different things in the two passes: a kit still has to be chosen, so the first pass
// leaves it disabled whenever the class has subclasses (`HasSubClass`), and only the
// second pass' press enables it (`ClassPress2`).
//
// `NextPress` is where the two values separate for good: `BaseClass` gets the `CLASS`
// column when the pick was a kit (it is the base class' *index*) and otherwise the picked
// index itself, which is what `iwd2/CharGen4.py` turns into `IE_CLASS` + `IE_KIT`.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { controlSetVarAssoc, GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { showChoice } from "../CharGenCommon.js";
import { getCommonTables } from "../CommonTables.js";
import { setCellText } from "../GUIClasses.js";
import { getClassRowName, getRaceRowName } from "../GUICommon.js";
import { positionCharGenWin } from "./CharOverview.js";

/** Class.py:13–19 — the window, its description area, the two frame buttons and the state. */
const state = {
	window: null,
	textArea: null,
	done: null,
	back: null,
	classCount: 0,
	hasSubClass: 0,
	classId: 0,
};

/** Class.py:50 — GUICG window 2; `:53–56` the authored controls. */
const WINDOW_ID = 2;
const WINDOW_PACK = "GUICG";
const DONE_BUTTON = 0;
const TEXT_AREA = 16;
const BACK_BUTTON = 17;
/** Class.py:95, :98 — the shared Back strref and Done's label. */
const STR_BACK = 15416;
const STR_DONE = 36789;
/** Class.py:103 — the "pick a class" blurb shown while nothing is chosen. */
const STR_PICK_CLASS = 17242;

/**
 * The `CLASS` column of `classes.2da`: 0 on a base class, the base class' row index on a
 * kit. `GetValue` in the oracle is an int read, so the port asks for one explicitly — the
 * cell is compared, never displayed.
 */
function classColumn(table, rowName) {
	return tableGetValue(table, rowName, "CLASS", GTV.INT);
}

/** The control a class row lands on (Class.py:70, :84 — `j + 2`). */
function listButton(index) {
	const button = state.window?.getControl?.(index + 2) ?? null;
	if (!button) Log(LogLevel.ERROR, "Class", "GUICG:2 control {} is missing", index + 2);
	return button;
}

/**
 * AdjustTextArea (Class.py:21–42) — describe the picked row, and decide whether it still
 * owes a kit: a class whose `CLASSID` no row names as its `CLASS` has no subclasses, so
 * Done unlocks; every other class keeps Done shut until a kit is picked.
 * @param {object} svc the GUI-script facade
 * @returns {number} HasSubClass (0/1)
 */
export function adjustTextArea(svc) {
	const tables = getCommonTables();
	const className = getClassRowName((svc.GetVar("Class") ?? 0) - 1, "index", tables); // :24
	setCellText(
		state.textArea,
		tableGetValue(tables?.ClassText, className, "DESCSTR"),
		svc.GetString,
	); // :25
	state.classId = tableGetValue(tables?.ClassText, className, "CLASSID", GTV.INT); // :26
	state.hasSubClass = 0; // :28
	for (let i = 1; i < state.classCount; i++) {
		const name = tables.Classes.getRowName(i - 1); // :30
		if (classColumn(tables.Classes, name) !== state.classId) continue; // :33–34
		state.hasSubClass = 1; // :35
		break; // :36
	}
	state.done?.setState?.(state.hasSubClass === 0 ? ButtonState.ENABLED : ButtonState.DISABLED); // :38–41
	return state.hasSubClass;
}

/**
 * ClassPress (Class.py:113–149) — the base-class press. A class without kits is done; one
 * with kits clears every button and refills them from that class's kit rows.
 * @param {object} svc the GUI-script facade
 */
export function classPress(svc) {
	adjustTextArea(svc); // :116
	if (state.hasSubClass === 0) return; // :117–118

	state.done?.setState?.(ButtonState.DISABLED); // :120
	const tables = getCommonTables();

	// :121–131 — every base-class button is reset: no radio flag, disabled, unlabelled.
	let j = 0;
	for (let i = 1; i < state.classCount; i++) {
		const name = tables.Classes.getRowName(i - 1); // :123
		if (classColumn(tables.Classes, name) > 0) continue; // :125–126
		const button = listButton(j); // :127
		j++;
		button?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.SET); // :129 — OP_SET, not OR
		button?.setState?.(ButtonState.DISABLED); // :130
		button?.setText?.(""); // :131
	}

	const rows = j;
	const picked = svc.GetVar("Class") ?? 0;
	// :133–146 — the kit rows of the picked class fill the same buttons from the top.
	j = 0;
	for (let i = 1; i < state.classCount; i++) {
		const name = tables.Classes.getRowName(i - 1); // :135
		if (classColumn(tables.Classes, name) !== state.classId) continue; // :138–139
		const button = listButton(j); // :140
		j++;
		setCellText(button, tableGetValue(tables.ClassText, name, "LOWER"), svc.GetString); // :142–143
		button?.setState?.(ButtonState.ENABLED); // :144
		button?.setAction?.(ControlAction.Click, () => classPress2(svc)); // :145
		controlSetVarAssoc(svc.gs ?? svc, button, "Class", i); // :146 — the same 1-based index
	}
	// Port deviation (rule 25; EMPTYROW-1): a class has fewer kits than there are buttons. SubRaces.py:47–49 hides such
	// buttons, this page left them as empty grey bars.
	for (; j < rows; j++) listButton(j)?.setFlags?.(ButtonFlags.NO_IMAGE, BitOp.OR);
	showChoice(state.window, "Class", picked);
	state.back?.setAction?.(ControlAction.Click, () => backPress2(svc)); // :148
}

/**
 * ClassPress2 (Class.py:151–155) — the kit press: describe the kit and let Done go.
 * @param {object} svc the GUI-script facade
 */
export function classPress2(svc) {
	const tables = getCommonTables();
	const className = getClassRowName((svc.GetVar("Class") ?? 0) - 1, "index", tables); // :152
	setCellText(
		state.textArea,
		tableGetValue(tables?.ClassText, className, "DESCSTR"),
		svc.GetString,
	); // :153
	state.done?.setState?.(ButtonState.ENABLED); // :154
}

/**
 * BackPress2 (Class.py:157–160) — from the kit pass back to the class list.
 * @param {object} svc the GUI-script facade
 */
export function backPress2(svc) {
	state.done?.setState?.(ButtonState.DISABLED); // :158
	setupClassList(svc); // :159
}

/**
 * SetupClassList (Class.py:60–111) — build GUICG:2 from `classes.2da`, `clsrcreq` and the
 * race the player already picked.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when the tables are missing
 */
export function setupClassList(svc) {
	const tables = getCommonTables();
	const raceName = getRaceRowName(svc.GetVar("Slot"), svc.GetVar("BaseRace"), tables); // :61
	if (!tables?.Classes || !raceName) {
		Log(LogLevel.ERROR, "Class", "SetupClassList: classes.2da or the race row is missing");
		return null;
	}

	// :63–73 — every base-class button is a radiobutton and starts disabled.
	let j = 0;
	for (let i = 1; i < state.classCount; i++) {
		const name = tables.Classes.getRowName(i - 1); // :66
		if (classColumn(tables.Classes, name) > 0) continue; // :68–69 — kits wait for the second pass
		const button = listButton(j); // :70
		j++;
		button?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.SET); // :72
		button?.setState?.(ButtonState.DISABLED); // :73
	}

	// :75–93 — label them from `ClassText.LOWER` and enable the ones this race may take.
	const classRaceTable = svc.LoadTable?.("clsrcreq"); // :76
	if (!classRaceTable) {
		Log(LogLevel.ERROR, "Class", "SetupClassList: clsrcreq.2da is not loaded");
		return null;
	}
	j = 0;
	const before = svc.GetVar("Class") ?? 0;
	for (let i = 1; i < state.classCount; i++) {
		const name = tables.Classes.getRowName(i - 1); // :78
		if (classColumn(tables.Classes, name) > 0) continue; // :81–82
		const allowed = tableGetValue(classRaceTable, name, raceName, GTV.INT); // :83
		const button = listButton(j); // :84
		j++;
		setCellText(button, tableGetValue(tables.ClassText, name, "LOWER"), svc.GetString); // :86–87
		if (allowed === 0) continue; // :89–90 — the label stays, the button stays disabled
		button?.setState?.(ButtonState.ENABLED); // :91
		button?.setAction?.(ControlAction.Click, () => classPress(svc)); // :92
		controlSetVarAssoc(svc.gs ?? svc, button, "Class", i); // :93 — the 1-based row index
	}
	showChoice(state.window, "Class", before);

	state.back?.setText?.(svc.GetString(STR_BACK)); // :95
	state.back?.makeEscape?.(); // :96
	state.done?.setText?.(svc.GetString(STR_DONE)); // :98
	state.done?.makeDefault?.(); // :99

	const chosen = (svc.GetVar("Class") ?? 0) - 1; // :101
	if (chosen < 0) {
		state.textArea?.setText?.(svc.GetString(STR_PICK_CLASS)); // :103
		state.done?.setState?.(ButtonState.DISABLED); // :104
	} else adjustTextArea(svc); // :105–106

	state.done?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :108
	state.back?.setAction?.(ControlAction.Click, () => backPress(svc)); // :109
	state.window?.focus?.(); // :110
	return state.window;
}

/**
 * BackPress (Class.py:162–170) — back to the race step, scrapping the class and both stats.
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	state.window?.close?.();
	svc.SetNextScript("CharGen3"); // :165
	svc.SetVar("Class", 0); // :166 — scrapping the class value
	const myChar = svc.GetVar("Slot"); // :167
	svc.SetPlayerStat(myChar, IE.IE_CLASS, 0); // :168
	svc.SetPlayerStat(myChar, IE.IE_KIT, 0); // :169
}

/**
 * NextPress (Class.py:172–181) — record which class the next step should build on. A kit's
 * `CLASS` column is already the base class' index; a base class pick is its own index.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	const tables = getCommonTables();
	const className = getClassRowName((svc.GetVar("Class") ?? 0) - 1, "index", tables); // :174
	let baseClass = classColumn(tables.Classes, className); // :175
	if (baseClass <= 0) baseClass = svc.GetVar("Class"); // :176–177
	svc.SetVar("BaseClass", baseClass); // :178
	state.window?.close?.(); // :179–180
	svc.SetNextScript("CharGen4"); // :181 — alignment
}

/**
 * OnLoad (Class.py:44–58) — build GUICG 2 and the class list.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	const tables = getCommonTables();
	if (!tables?.Classes) {
		Log(LogLevel.ERROR, "Class", "OnLoad: classes.2da is not loaded");
		return null;
	}
	state.classCount = tables.Classes.getRowCount() + 1; // :49
	const window = svc.LoadWindow?.(WINDOW_ID, WINDOW_PACK); // :50
	if (!window) {
		Log(LogLevel.ERROR, "Class", "OnLoad: GUICG window {} is unavailable", WINDOW_ID);
		return null;
	}
	state.window = window;
	positionCharGenWin(window); // :51

	state.done = window.getControl(DONE_BUTTON); // :53
	state.textArea = window.getControl(TEXT_AREA); // :54
	window.setEventProxy?.(state.textArea); // :55
	state.back = window.getControl(BACK_BUTTON); // :56

	return setupClassList(svc); // :58
}

/** The module state (Class.py:13–19), for tests and the sibling pages. */
export function getClassWindow() {
	return state.window;
}
export function getTextAreaControl() {
	return state.textArea;
}
export function getDoneButton() {
	return state.done;
}
export function getBackButton() {
	return state.back;
}
export function getClassState() {
	return { classCount: state.classCount, hasSubClass: state.hasSubClass, classId: state.classId };
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetClassState() {
	state.window = null;
	state.textArea = null;
	state.done = null;
	state.back = null;
	state.classCount = 0;
	state.hasSubClass = 0;
	state.classId = 0;
}
