// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/GUICG23.py — edit the new character's biography.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextArea, TextAreaFlags } from "../core/GUI/TextArea.js";
import { gameProfile, textRef } from "../games/index.js";
import { getCharGenWindow, positionCharGenWin, slotActor } from "./CharGenCommon.js";
import { deleteControl, replaceSubview } from "./GUIClasses.js";
import { classBiographyRef } from "./GUIRECCommon.js";

/** OnLoad (GUICG23.py:11–45). */
export function onLoad(svc) {
	const overview = getCharGenWindow();
	if (
		!overview ||
		!svc?.loadWindow ||
		!svc.getString ||
		!svc.GetToken ||
		!svc.SetToken ||
		!svc.setNextScript
	) {
		Log(LogLevel.ERROR, "GUICG23", "OnLoad requires the chargen overview and script services");
		return null;
	}
	const window = svc.loadWindow(23, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "GUICG23", "GUICG window 23 is unavailable");
		return null;
	}
	positionCharGenWin(window, overview);
	deleteControl(window, 5, "GUICG23");
	const area = replaceSubview(window, 3, (_id, frame) => {
		const font = svc.getFont?.("NORMAL") ?? null;
		if (!font) Log(LogLevel.WARNING, "GUICG23", "NORMAL font is unavailable");
		return new TextArea(frame, font);
	});
	const done = window.getControl(1);
	const cancel = window.getControl(2);
	const clear = window.getControl(4);
	if (!area || !done || !cancel || !clear) {
		Log(LogLevel.ERROR, "GUICG23", "GUICG window 23 is missing biography controls");
		window.close();
		return null;
	}

	viewAddAlias(area, "BIO");
	area.setFlags(TextAreaFlags.Editable, BitOp.OR);
	area.setColor(new Color(215, 215, 215, 255), COLOR_TYPE.NORMAL); // GUIDefines.py:71
	// CLASSBIO-1: upstream begins with the mage's story of BG1, whatever the class.
	const own = gameProfile(svc).classBiographies ? classBiographyRef(slotActor(svc, "GUICG23")) : 0;
	area.setText(svc.GetToken("BIO") || svc.getString(own || textRef(svc, 15882)));
	const backToReview = () => {
		window.close();
		svc.setNextScript("CharGen9");
	};
	done.setText(svc.getString(11973));
	done.setAction(ControlAction.Click, () => {
		svc.SetToken("BIO", area.queryText()); // GUICG23.py:52–62
		backToReview();
	});
	clear.setText(svc.getString(textRef(svc, 34881)));
	clear.setAction(ControlAction.Click, () => {
		area.clearText(); // GUICG23.py:47–50
		area.setFocus();
	});
	cancel.setText(svc.getString(12896));
	cancel.setHotKey(GEM_KEY.ESCAPE);
	cancel.setAction(ControlAction.Click, backToReview); // GUICG23.py:64–68
	area.setFocus();
	return window;
}
