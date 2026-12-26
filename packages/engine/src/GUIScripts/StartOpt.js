// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/StartOpt.py — the main menu's Options page.
//
// Faithful 1:1 port (w9-GUISC-2). Start2.py:74's `SetNextScript("StartOpt")` was
// the only unregistered target in the tree, so the BG2:EE main-menu Options button
// dead-ended on a "not available" warning. The page is GUIOPT window 13: the
// options buttons reuse the GUIOPT screens (audio/gameplay/video) and the GemRB
// extras button. Window 13 belongs to the authored GUIOPT.CHU tree, so a host
// without it gets the rule-12 refusal from LoadWindow rather than a dead button.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { viewSetBackground } from "../plugins/GUIScript/GUIScript.js";
import { hasTOB, isAnyEE, isBG2, isBG2EE, isBGEE } from "./GameCheck.js";
import { deleteControl } from "./GUIClasses.js";
import { openAudioOptions, openGameplayOptions, openVideoOptions } from "./GUIOPT.js";
import { addGemRBOptionsButton } from "./GUIOPTExtra.js";
import { addBG2EEVersionLabel, addVersionLabel, showCampaignTitle } from "./Start2.js";

/**
 * OnLoad (StartOpt.py:12–56).
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 */
export function onLoad(svc) {
	const optionsWindow = svc.loadWindow(13, "GUIOPT");
	if (!optionsWindow) {
		Log(LogLevel.ERROR, "StartOpt", "GUIOPT window 13 is unavailable");
		return null;
	}
	// Port deviation (rule 25, OPTTITLE-1): not on BG2:EE, where Start2.py:13 leaves it out as well.
	// There STARTOLD has both logos painted in, and the page's own title landed on top of them.
	if (hasTOB(svc) && svc.getVar("oldgame") === 1 && !isBG2EE(svc))
		// StartOpt.py:15 — the same night-time MOS background as Start2.py:14, resolved
		// by the binding (SFB-1, r1968).
		viewSetBackground(optionsWindow, "STARTOLD", svc.gs ?? svc);

	// StartOpt.py:19–26 — the version label sits at the screen bottom on the EEs.
	let y = 450;
	let w = 640;
	if (isBGEE(svc)) {
		const screen = svc.getScreenSize?.() ?? { w, h: y };
		y = screen.h - 55;
		w = screen.w;
	}
	if (isBG2EE(svc)) {
		addBG2EEVersionLabel(optionsWindow, svc);
		// OPTTITLE-1: upstream always drops the page's general title (15) and leaves the first frame of
		// the other (13), "Shadows of Amn". Here the campaign's menu behind the page decides.
		if (svc.GetView?.("START2")) showCampaignTitle(optionsWindow, svc, 13, 14);
	} else addVersionLabel(optionsWindow, svc, y, w);

	const soundButton = optionsWindow.getControl(8);
	const gameButton = optionsWindow.getControl(9);
	const graphicButton = optionsWindow.getControl(7);
	const backButton = optionsWindow.getControl(11);

	if (isAnyEE(svc)) {
		const moviesButton = optionsWindow.getControl(12);
		if (moviesButton) {
			moviesButton.setText(svc.getString(15415));
			moviesButton.setAction(ControlAction.Click, () => svc.setNextScript("GUIMOVIE"));
		}
		if (isBG2EE(svc)) deleteControl(optionsWindow, svc.GetView?.("START2") ? 15 : 13, "StartOpt");
		const frame = soundButton?.frame ?? null;
		if (frame) addGemRBOptionsButton(optionsWindow, frame, 0, 80, "STARTMBT", 1, svc);
	} else if (isBG2(svc)) {
		const frame = soundButton?.frame ?? null;
		// StartOpt.py:40–42 — the non-EE page shortens the frame by 25 px.
		if (frame)
			addGemRBOptionsButton(
				optionsWindow,
				{ ...frame, w: frame.w - 25 },
				0,
				50,
				"GMPCONNC",
				2,
				svc,
			);
	}

	for (const [button, ref, onPress] of [
		[soundButton, 17164, () => openAudioOptions(svc)],
		[gameButton, 17165, () => openGameplayOptions(svc)],
		[graphicButton, 17162, () => openVideoOptions(svc)],
	]) {
		if (!button) continue;
		// :48–50 SetStatus(IE_GUI_BUTTON_ENABLED) → Button::SetState (GUIScript.cpp:1772–1795)
		button.setState(ButtonState.UNPRESSED);
		button.setText(svc.getString(ref));
		button.setAction(ControlAction.Click, onPress);
	}
	if (backButton) {
		backButton.setState(ButtonState.UNPRESSED); // :51
		backButton.setText(svc.getString(12896));
		backButton.setAction(ControlAction.Click, () => optionsWindow.close());
		backButton.makeEscape();
	}
	optionsWindow.focus();
	return optionsWindow;
}
