// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/Start.py — select the BG2 campaign.

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { IE_FONT_ALIGN_CENTER, IE_FONT_SINGLE_LINE } from "../core/GUI/TextSystem/Font.js";
import { GFFlags } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { buttonSetPicture } from "../plugins/GUIScript/GUIScript.js";
import { hasTOB, isAnyEE, isBG2Demo, isBG2EE, isBG2OrEE, isBGEE } from "./GameCheck.js";
import { createWindowLabel } from "./GUIClasses.js";
import { addVersionLabel } from "./Start2.js";

/** RunStart2 (Start.py:11–41), BG2 and BG2:EE. */
export function runStart2(tob, svc) {
	svc.setMasterScript(tob ? "BALDUR25" : "BALDUR", tob ? "WORLDM25" : "WORLDMAP");
	svc.setVar("oldgame", tob ? 0 : 1);
	const intro = tob ? 2 : 4;
	let seen = svc.getVar("SeenIntroVideos") ?? 0;
	const finish = () => {
		svc.loadMusicPL(tob ? "ThemeT.mus" : "Theme.mus", 1);
		svc.setVar("SeenIntroVideos", seen);
		if (isBG2Demo(svc)) svc.setFeature(GFFlags.ALL_STRINGS_TAGGED);
		svc.setNextScript("Start2");
	};
	if (!svc.getVar("SkipIntroVideos") && !(seen & intro)) {
		const movie = svc.playMovie(tob ? "INTRO" : "INTRO15F", 1);
		seen |= intro;
		if (movie?.then) return movie.then(finish);
	}
	return finish();
}

/** OnLoad (Start.py:115–165) and RunStartEE (Start.py:43–76). */
export function onLoad(svc) {
	// BG:EE runs this bg2 module too (Start.py:132–134); rejecting it left BG:EE without a
	// start menu (CHU-73).
	if (!isBG2OrEE(svc) && !isBGEE(svc)) {
		Log(LogLevel.WARNING, "Start", "Campaign chooser requires the BG2 script pack");
		return null;
	}
	if (!svc.getVar("SkipIntroVideos") && !svc.getVar("SeenIntroVideos")) {
		const logos = isAnyEE(svc) ? ["logo"] : ["BISLOGO", "BWDRAGON", "WOTC"];
		let playback;
		for (const ref of logos)
			playback = playback?.then
				? playback.then(() => svc.playMovie(ref, 1))
				: svc.playMovie(ref, 1);
		const finish = () => {
			svc.setVar("SeenIntroVideos", 1);
			return openCampaignChooser(svc);
		};
		return playback?.then ? playback.then(finish) : finish();
	}
	return openCampaignChooser(svc);
}

/** RunStartBG1EE (Start.py:78–111) — BG:EE's start window. */
export function runStartBG1EE(svc) {
	const window = svc.loadWindow(7, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start", "RunStartBG1EE: START window 7 is unavailable");
		return null;
	}
	createWindowLabel(
		window,
		0x0fff0000,
		640,
		35,
		100,
		25,
		"REALMS",
		svc.GEMRB_VERSION ?? "",
		IE_FONT_SINGLE_LINE | IE_FONT_ALIGN_CENTER,
	); // :81–82
	const control = (id) => {
		const c = window.getControl(id);
		if (!c) Log(LogLevel.ERROR, "Start", "START window 7 is missing control {}", id);
		return c;
	};
	// :84–87 — "not implemented yet (tutorial, pit, credits, DLCs)"
	for (const id of [3, 6, 9, 11]) control(id)?.setState(ButtonState.LOCKED);
	control(6)?.setText(svc.getString(24338)); // tutorial
	control(3)?.setText(svc.getString(24410)); // credits
	const exit = control(4);
	if (exit) {
		exit.setText(svc.getString(13731));
		exit.setAction(ControlAction.Click, () => svc.quit());
		exit.makeEscape();
	}
	const mainMenu = control(2);
	if (mainMenu) {
		mainMenu.setText(svc.getString(16509));
		mainMenu.setAction(ControlAction.Click, () => runStart2(false, svc));
	}
	control(5)?.setText(svc.getString(24630));
	control(1)?.setText(svc.getString(24347));
	control(0)?.setText(svc.getString(24346));
	const dlc = control(9);
	if (dlc) buttonSetPicture(svc.gs, dlc, "DLCDN"); // :110–111
	return window;
}

function openCampaignChooser(svc) {
	if (isBGEE(svc)) return runStartBG1EE(svc); // :132–134, before the ToB check
	if (!hasTOB(svc)) {
		runStart2(false, svc);
		return null;
	}
	const ee = isBG2EE(svc);
	const window = svc.loadWindow(ee ? 11 : 7, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start", "START campaign chooser is unavailable");
		return null;
	}
	addVersionLabel(window, svc, 0, ee ? 1024 : 640);
	const bind = (id, action, strref = 0) => {
		const button = window.getControl(id);
		if (!button) {
			Log(LogLevel.ERROR, "Start", "START window {} is missing control {}", window.windowId, id);
			return;
		}
		if (strref) button.setText(svc.getString(strref));
		if (action) button.setAction(ControlAction.Click, action);
		return button;
	};
	const soa = () => runStart2(false, svc);
	const tob = () => runStart2(true, svc);
	if (ee) {
		const theme = svc.loadTable("songlist")?.queryField("33", "RESOURCE");
		if (theme && theme !== "*") svc.loadMusicPL(theme, 1);
		else Log(LogLevel.ERROR, "Start", "songlist has no campaign menu theme");
		svc.SetToken("SaveDir", "save");
		for (const button of [bind(1, soa), bind(2, tob), bind(3, null)]) {
			button?.setAction(ControlAction.HoverBegin, () => button.setState(ButtonState.FAKEPRESSED));
			button?.setAction(ControlAction.HoverEnd, () => button.setState(ButtonState.UNPRESSED));
		}
		bind(4, () => svc.setNextScript("StartOpt"), 13905);
		bind(5, svc.quit, 13731)?.makeEscape(); // :76
	} else {
		window.getControl(0)?.setText(svc.getString(73245));
		window.getControl(1)?.setText(svc.getString(73246));
		bind(2, soa, 73247);
		bind(3, tob, 73248);
		bind(4, svc.quit, 13731)?.makeEscape(); // :160
		window.focus();
		svc.loadMusicPL("ThemeT.mus");
	}
	return window;
}
