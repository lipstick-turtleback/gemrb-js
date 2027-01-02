// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Alignment.py — character generation, alignment (GUICG3).
//
// Nine radiobuttons, but which of them is live is decided by the *class*: `ALIGNMNT.2DA`
// is a class-row × alignment-column matrix of 0/1, so a class that cannot be lawful good
// gets a disabled button rather than a hidden one (Alignment.py:26–35). The dictionary
// value bound to each live button is `i + 1` (the 1-based IDS alignment), and `NextPress`
// turns that back into the row index to read the real `IE_ALIGNMENT` value from
// `ALIGNS.2DA`'s fourth column.
//
// The page keeps its own class lookup: `GetVar("Class") - 1` is the *row index* into
// `CLASSTEXT`, not a class id (Alignment.py:19–20), which is why the kit name is read
// straight off the table.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { controlSetVarAssoc } from "../../plugins/GUIScript/GUIScript.js";
import { showChoice } from "../CharGenCommon.js";
import { getCommonTables } from "../CommonTables.js";
import { positionCharGenWin } from "./CharOverview.js";

/** Alignment.py:12–14 — the window, its description area and the Done button. */
let alignmentWindow = null;
let textAreaControl = null;
let doneButton = null;

/** Alignment.py:24 — GUICG window 3. */
const WINDOW_ID = 3;
const WINDOW_PACK = "GUICG";
/** Alignment.py:26–51 — the authored controls: nine alignments, then the frame. */
const DONE_BUTTON = 0;
const ALIGN_FIRST = 2;
const ALIGN_COUNT = 9;
const TEXT_AREA = 11;
const BACK_BUTTON = 13;
const STR_BACK = 15416;
const STR_DONE = 36789;
/** Alignment.py:46 — the page's opening blurb. */
const STR_DESCRIPTION = 9602;

/**
 * AlignmentPress (Alignment.py:55–59) — describe the chosen alignment and unlock Done.
 * @param {object} svc the GUI-script facade
 */
export function alignmentPress(svc) {
	const aligns = getCommonTables()?.Aligns;
	if (!aligns) {
		Log(LogLevel.ERROR, "Alignment", "AlignmentPress: aligns.2da is not loaded");
		return;
	}
	const alignment = svc.GetVar("Alignment") - 1; // :56
	textAreaControl?.setText?.(svc.GetString(aligns.queryFieldAsStrRef(alignment, 1))); // :57
	doneButton?.setState?.(ButtonState.ENABLED); // :58
}

/**
 * BackPress (Alignment.py:61–68) — close, back to the class page, and clear both the
 * dictionary value and the stat.
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	alignmentWindow?.close?.();
	svc.SetNextScript("CharGen4"); // :64
	svc.SetVar("Alignment", -1); // :65 — scrapping the alignment value
	const pc = svc.GetVar("Slot"); // :66
	svc.SetPlayerStat(pc, IE.IE_ALIGNMENT, 0); // :67
}

/**
 * NextPress (Alignment.py:70–78) — close, hand over to the appearance page, and write the
 * alignment value the chosen row carries.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	alignmentWindow?.close?.();
	svc.SetNextScript("CharGen5"); // :73 — appearance
	const aligns = getCommonTables()?.Aligns;
	if (!aligns) {
		Log(LogLevel.ERROR, "Alignment", "NextPress: aligns.2da is not loaded");
		return;
	}
	const pc = svc.GetVar("Slot"); // :75
	const idx = svc.GetVar("Alignment") - 1; // :76
	svc.SetPlayerStat(pc, IE.IE_ALIGNMENT, aligns.queryFieldSigned(idx, 3)); // :77
}

/**
 * OnLoad (Alignment.py:16–53) — build GUICG 3 and enable only the alignments this class
 * allows.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	const tables = getCommonTables();
	const aligns = tables?.Aligns;
	const classIndex = (svc.GetVar("Class") ?? 0) - 1; // :19
	const kitName = tables?.Classes?.getRowName(classIndex) ?? null; // :20
	const alignmentOk = svc.LoadTable?.("ALIGNMNT"); // :22
	if (!aligns || !alignmentOk || !kitName) {
		Log(LogLevel.ERROR, "Alignment", "OnLoad: aligns, ALIGNMNT or the class row is missing");
		return null;
	}
	const window = svc.LoadWindow?.(WINDOW_ID, WINDOW_PACK); // :24
	if (!window) {
		Log(LogLevel.ERROR, "Alignment", "OnLoad: GUICG window {} is unavailable", WINDOW_ID);
		return null;
	}
	alignmentWindow = window;
	positionCharGenWin(window); // :25

	for (let i = 0; i < ALIGN_COUNT; i++) {
		const button = window.getControl(i + ALIGN_FIRST); // :27
		if (!button) {
			Log(LogLevel.ERROR, "Alignment", "OnLoad: GUICG:3 control {} is missing", i + ALIGN_FIRST);
			continue;
		}
		button.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR); // :28
		button.setState?.(ButtonState.DISABLED); // :29
		button.setText?.(svc.GetString(aligns.queryFieldAsStrRef(i, 0))); // :30
		// :32 — the class row's column for this alignment is non-zero when it is allowed.
		if (alignmentOk.queryFieldSigned(kitName, aligns.queryField(i, 4)) !== 0) {
			button.setState?.(ButtonState.ENABLED); // :33
			button.setAction?.(ControlAction.Click, () => alignmentPress(svc)); // :34
			controlSetVarAssoc(svc.gs ?? svc, button, "Alignment", i + 1); // :35
		}
	}
	showChoice(window, "Alignment", 0);

	const backButton = window.getControl(BACK_BUTTON); // :37–39
	backButton?.setText?.(svc.GetString(STR_BACK));
	backButton?.makeEscape?.();

	doneButton = window.getControl(DONE_BUTTON); // :41–43
	doneButton?.setText?.(svc.GetString(STR_DONE));
	doneButton?.makeDefault?.();

	textAreaControl = window.getControl(TEXT_AREA); // :45–46
	textAreaControl?.setText?.(svc.GetString(STR_DESCRIPTION));
	window.setEventProxy?.(textAreaControl); // :47

	doneButton?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :49
	backButton?.setAction?.(ControlAction.Click, () => backPress(svc)); // :50
	doneButton?.setState?.(ButtonState.DISABLED); // :51
	window.focus?.(); // :52
	return window;
}

/** The module's window and controls (Alignment.py:12–14), for tests. */
export function getAlignmentWindow() {
	return alignmentWindow;
}
export function getTextAreaControl() {
	return textAreaControl;
}
export function getDoneButton() {
	return doneButton;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetAlignmentState() {
	alignmentWindow = null;
	textAreaControl = null;
	doneButton = null;
}
