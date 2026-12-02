// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/Start.py — select the BG2 campaign.

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { GFFlags } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { hasTOB, isBG2Demo, isBG2EE, isBG2OrEE } from "./GameCheck.js";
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
	if (!isBG2OrEE(svc)) {
		Log(LogLevel.WARNING, "Start", "Campaign chooser requires the BG2 script pack");
		return null;
	}
	if (!svc.getVar("SkipIntroVideos") && !svc.getVar("SeenIntroVideos")) {
		const logos = isBG2EE(svc) ? ["logo"] : ["BISLOGO", "BWDRAGON", "WOTC"];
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

function openCampaignChooser(svc) {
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
		svc.setToken("SaveDir", "save");
		for (const button of [bind(1, soa), bind(2, tob), bind(3, null)]) {
			button?.setAction(ControlAction.HoverBegin, () => button.setState(ButtonState.FAKEPRESSED));
			button?.setAction(ControlAction.HoverEnd, () => button.setState(ButtonState.UNPRESSED));
		}
		bind(4, () => svc.setNextScript("StartOpt"), 13905);
		bind(5, svc.quit, 13731)?.setHotKey(GEM_KEY.ESCAPE);
	} else {
		window.getControl(0)?.setText(svc.getString(73245));
		window.getControl(1)?.setText(svc.getString(73246));
		bind(2, soa, 73247);
		bind(3, tob, 73248);
		bind(4, svc.quit, 13731)?.setHotKey(GEM_KEY.ESCAPE);
		window.focus();
		svc.loadMusicPL("ThemeT.mus");
	}
	return window;
}
