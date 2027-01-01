// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: (rule 25; PARTYSTART-1) GemRB has no scripts for Icewind Dale: Enhanced Edition. Its START.CHU has the
// chooser of Baldur's Gate II's (window 11) with the emblems of Icewind Dale and Heart of Winter; what the choice means is
// iwd/Start.py's `ExpansionGame` (:150–190, :228–232).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { runStart2 } from "../Start.js";
import { addVersionLabel } from "../Start2.js";

const CHOOSER = 11;
const [MAIN_GAME, EXPANSION, OPTIONS, QUIT] = [1, 2, 4, 5];

/** OnLoad — the logo once, then the chooser. */
export function onLoad(svc) {
	if (svc.getVar("SkipIntroVideos") || svc.getVar("SeenIntroVideos")) return openChooser(svc);
	const playback = svc.playMovie("logo", 1);
	const finish = () => {
		svc.setVar("SeenIntroVideos", 1);
		return openChooser(svc);
	};
	return playback?.then ? playback.then(finish) : finish();
}

/** The chooser stays open under the menu it leads to, whose Back closes only itself. */
function openChooser(svc) {
	const window = svc.loadWindow(CHOOSER, "START");
	if (!window) {
		Log(LogLevel.ERROR, "iwdee/Start", "START window {} is missing", CHOOSER);
		return null;
	}
	// Between the books and the buttons: this title fills the top of the window, where the other chooser has the version.
	addVersionLabel(window, svc, 664, window.frame.w, 0, "NORMAL");
	const bind = (id, action, strref = 0) => {
		const button = window.getControl(id);
		if (!button) {
			Log(LogLevel.ERROR, "iwdee/Start", "START window {} has no control {}", CHOOSER, id);
			return null;
		}
		if (strref) button.setText(svc.getString(strref));
		button.setAction(ControlAction.Click, action);
		return button;
	};
	const play = (expansion) => () => {
		svc.setVar("ExpansionGame", expansion);
		runStart2(false, svc);
	};
	for (const button of [bind(MAIN_GAME, play(0)), bind(EXPANSION, play(1))]) {
		button?.setAction(ControlAction.HoverBegin, () => button.setState(ButtonState.FAKEPRESSED));
		button?.setAction(ControlAction.HoverEnd, () => button.setState(ButtonState.UNPRESSED));
	}
	bind(OPTIONS, () => svc.setNextScript("StartOpt"), 13905);
	bind(QUIT, svc.quit, 13731)?.makeEscape();
	centreButtons(window);
	svc.loadMusicPL("Theme.mus", 1);
	svc.SetToken("SaveDir", "save");
	return window;
}

/** The window stands Quit and Options far to the right of its middle; together they stand in it. */
function centreButtons(window) {
	const [quit, options] = [window.getControl(QUIT), window.getControl(OPTIONS)];
	if (!quit || !options) return;
	const width = options.frame.x + options.frame.w - quit.frame.x;
	const shift = Math.trunc((window.frame.w - width) / 2) - quit.frame.x;
	for (const button of [quit, options])
		button.setFrameOrigin(new Point(button.frame.x + shift, button.frame.y));
}
