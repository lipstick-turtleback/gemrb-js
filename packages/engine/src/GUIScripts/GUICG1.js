// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG1.py
// Purpose: BG2 character-generation gender selection window (GUICG 1).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { WindowFlags } from "../core/GUI/Window.js";
import { positionCharGenWin, setPlayerStat, showChoice, slotActor } from "./CharGenCommon.js";
import { showHint } from "./Descriptions.js";

/** OnLoad (GUICG1.py:17–53). Gender is bound to the shared GUI dictionary
 * (SetVarAssoc, Control.cpp:179–199), the same store GemRB.GetVar reads. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG1");
	if (!pc || typeof svc.loadWindow !== "function" || typeof svc.setNextScript !== "function") {
		Log(LogLevel.ERROR, "GUICG1", "OnLoad: actor, window or script service is missing");
		return null;
	}
	const genderWindow = svc.loadWindow(1, "GUICG");
	if (!genderWindow) {
		Log(LogLevel.ERROR, "GUICG1", "OnLoad: GUICG window 1 is unavailable");
		return null;
	}
	genderWindow.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
	positionCharGenWin(genderWindow);

	const backButton = genderWindow.getControl(6);
	const doneButton = genderWindow.getControl(0);
	const textAreaControl = genderWindow.getControl(5);
	const maleButton = genderWindow.getControl(2);
	const femaleButton = genderWindow.getControl(3);
	if (!backButton || !doneButton || !textAreaControl || !maleButton || !femaleButton) {
		Log(LogLevel.ERROR, "GUICG1", "OnLoad: GUICG:1 is missing gender controls");
		genderWindow.close();
		return null;
	}
	backButton.setText(svc.getString(15416));
	backButton.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	doneButton.setText(svc.getString(11973));
	doneButton.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault
	showHint(textAreaControl, svc.getString(17236), svc);

	maleButton.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	femaleButton.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	maleButton.bindDictVariable("Gender", 1);
	femaleButton.bindDictVariable("Gender", 2);
	showChoice(genderWindow, "Gender", 0);

	// ClickedMale / ClickedFemale (GUICG1.py:54–62).
	maleButton.setAction(ControlAction.Click, () => {
		showHint(textAreaControl, svc.getString(13083), svc);
		doneButton.setDisabled(false);
	});
	femaleButton.setAction(ControlAction.Click, () => {
		showHint(textAreaControl, svc.getString(13084), svc);
		doneButton.setDisabled(false);
	});
	// NextPress (GUICG1.py:68–76).
	doneButton.setAction(ControlAction.Click, () => {
		genderWindow.close();
		const gender = getGuiDictionary().get("Gender");
		setPlayerStat(svc, pc, IE.IE_SEX, gender);
		svc.setNextScript("GUIPortraitCommon"); // appearance
	});
	// BackPress (GUICG1.py:59–66).
	backButton.setAction(ControlAction.Click, () => {
		genderWindow.close();
		svc.setNextScript("CharGen");
		setPlayerStat(svc, pc, IE.IE_SEX, 0);
		getGuiDictionary().set("Gender", 0); // scrapping the gender value
	});
	doneButton.setDisabled(true);
	genderWindow.focus();
	return genderWindow;
}
