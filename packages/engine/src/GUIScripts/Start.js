// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/Start.py — select the BG2 campaign.

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { corrects, gameProfile } from "../games/index.js";
import { buttonSetPicture } from "../plugins/GUIScript/GUIScript.js";
import { hasTOB, isAnyEE, isBG2Demo, isBG2EE, isBGEE, usesBG2GUI } from "./GameCheck.js";
import { createButton, createWindowLabel } from "./GUIClasses.js";
import { RES } from "./ieRestype.js";
import { addVersionLabel, setSingleLoadMode, tutorial } from "./Start2.js";

const CAMPAIGN_BUTTON = 100;

const TOB_MAP = "WORLDM25";

// SAVEMODE-1: only the expansion must be identified outside CAMPAIGN.2DA.
export function saveWorldMapHint(worldMap) {
	return worldMap?.toUpperCase() === TOB_MAP ? TOB_MAP : null;
}

// Start.py:15–31, before the intro and the hand-off to Start2.
function selectCampaign(tob, svc) {
	svc.enterCampaign?.("");
	svc.setMasterScript(tob ? "BALDUR25" : "BALDUR", tob ? TOB_MAP : "WORLDMAP");
	svc.setVar("oldgame", tob ? 0 : 1);
	svc.setVar("BlackPits", 0);
}

// Port addition (SAVEMODE-1): direct entry skips both menus. Take the same
// campaign and LoadSingle steps before GUILOAD enumerates the slots.
export function selectSavedCampaign(svc, worldMap) {
	if (!usesBG2GUI(svc)) return;
	const expansion = Boolean(saveWorldMapHint(worldMap));
	const tob = expansion && hasTOB(svc);
	if (expansion && !tob)
		Log(
			LogLevel.WARNING,
			"Start",
			"Ignoring unavailable campaign map {} for {}",
			worldMap,
			svc.gameType,
		);
	selectCampaign(tob, svc);
	setSingleLoadMode(svc);
}

/**
 * RunStart2 (Start.py:11–41): the ToB, BG:EE and classic arms differ in master script,
 * intro movie and theme, and each memoizes its own `SeenIntroVideos` bit (2 = INTRO,
 * 4 = INTRO15F). BG:EE shares the INTRO bit with ToB — upstream's `elif IsBGEE()` arm.
 */
export function runStart2(tob, svc) {
	const bgee = !tob && isBGEE(svc);
	// BO-5 (r2291, inside the r2275 iwdee port extension): IWD:EE ships no INTRO15F; its
	// intro is INTRO.WBM, the movie classic IWD's own Start plays (iwd/Start.py:30).
	const iwdee = !tob && corrects(svc, "BO-5");
	const intro = tob || bgee || iwdee ? 2 : 4;
	let seen = svc.getVar("SeenIntroVideos") ?? 0;
	const skipVideos = svc.getVar("SkipIntroVideos");
	selectCampaign(tob, svc);
	const finish = () => {
		// :24 ToB ThemeT.mus | :31 BG:EE oldthm.mus (no loop count) | :40 Theme.mus
		if (tob) svc.loadMusicPL("ThemeT.mus", 1);
		else if (bgee) svc.loadMusicPL("oldthm.mus");
		else svc.loadMusicPL("Theme.mus", 1);
		svc.setVar("SeenIntroVideos", seen);
		if (isBG2Demo(svc)) svc.setFeature(GFFlags.ALL_STRINGS_TAGGED);
		svc.setNextScript("Start2");
	};
	if (!skipVideos && !(seen & intro)) {
		const movie = svc.playMovie(tob || bgee || iwdee ? "INTRO" : "INTRO15F", 1);
		seen |= intro;
		if (movie?.then) return movie.then(finish);
	}
	return finish();
}

/**
 * RunBlackPits — port addition (owner request 2026-12-23; see GameCheck.isBlackPits). The shape is
 * RunStart2's (Start.py:11–41): master script, campaign variables, the campaign's own intro
 * (BLACKPIT, memoized as SeenIntroVideos bit 8), then the campaign main menu.
 */
export function runBlackPits(svc) {
	if (!svc.hasResource?.("STARTBP", RES.RES_2DA)) {
		Log(LogLevel.ERROR, "Start", "The Black Pits II needs STARTBP.2DA, which is not installed");
		return undefined;
	}
	svc.enterCampaign?.("");
	svc.setMasterScript("BALDUR", "WORLDMAP");
	svc.setVar("oldgame", 1);
	svc.setVar("BlackPits", 1);
	const seen = svc.getVar("SeenIntroVideos") ?? 0;
	const finish = () => svc.setNextScript("Start2");
	if (svc.getVar("SkipIntroVideos") || seen & 8) return finish();
	const movie = svc.playMovie("BLACKPIT", 1);
	svc.setVar("SeenIntroVideos", seen | 8);
	return movie?.then ? movie.then(finish) : finish();
}

/**
 * Port addition (rule 25; CAMPAIGN-1): the menu of a campaign of CAMPAIGN.2DA, such as Siege of Dragonspear.
 * RunStart2's shape: the script and the map, the campaign's film the first time, then the main menu.
 */
export function runCampaign(name, svc) {
	if (!svc.enterCampaign?.(name)) {
		Log(LogLevel.ERROR, "Start", "CAMPAIGN.2DA has no campaign {}", name);
		return undefined;
	}
	const { movie } = svc.getCampaign();
	svc.setVar("oldgame", 1);
	svc.setVar("BlackPits", 0);
	const finish = () => svc.setNextScript("Start2");
	const seen = `SeenIntro${name}`;
	if (!movie || svc.getVar("SkipIntroVideos") || svc.getVar(seen)) return finish();
	svc.setVar(seen, 1);
	const playback = svc.playMovie(movie, 1);
	return playback?.then ? playback.then(finish) : finish();
}

/**
 * Port addition (CAMPAIGN-1): BG1:EE's window has four buttons and an empty place under them. With a campaign
 * installed it takes the place under the game's own, and the credits move down.
 */
function addCampaignButton(window, svc) {
	const campaign = svc.getCampaigns?.()[0];
	if (!campaign) return;
	const [own, credits] = [window.getControl(2), window.getControl(3)];
	if (!own || !credits) return;
	const step = credits.frame.y - own.frame.y;
	const { x, y, w, h } = credits.frame;
	credits.setFrameOrigin(new Point(x, y + step));
	const button = createButton(window, CAMPAIGN_BUTTON, x, y, w, h, svc);
	button.buttonImages = [...own.buttonImages];
	button.setFont(own.font);
	button.setText(svc.getString(campaign.title).toUpperCase()); // as the texts of the others
	button.setAction(ControlAction.Click, () => runCampaign(campaign.name, svc));
}

/**
 * Whether this module is the right `Start` for the running game: it *is* GUIScripts/bg2/Start.py,
 * so it serves exactly the game types whose GUI-script pack is bg2 (GUI_SCRIPT_GAME_DIR, the
 * family GameCheck.usesBG2GUI answers). Port addition: upstream always has a Start.py in the
 * game's own pack; the port answers this for packs whose Start is not ported yet (classic iwd).
 */
export function servesGame(svc) {
	return usesBG2GUI(svc);
}

/** OnLoad (Start.py:115–165). */
export function onLoad(svc) {
	// This module *is* GUIScripts/bg2/Start.py, so it serves exactly the game types whose
	// GUI-script pack is bg2 — bg2, bg2ee, bgee and iwdee (GUI_SCRIPT_GAME_DIR; the same
	// family GameCheck.usesBG2GUI answers). Every one of them runs upstream's branches below:
	// BG:EE its own menu (:132–134), a game without ToB straight into Start2 (:137–139), the
	// EE campaign chooser (:141–143) and the classic SoA/ToB choice (:145–165). A type with
	// its own pack (iwd, iwd2, pst) has its own Start, so running this one is a refusal.
	if (!servesGame(svc)) {
		Log(
			LogLevel.WARNING,
			"Start",
			"{} does not use the BG2 GUI script pack: bg2/Start.py does not cover it",
			svc.gameType,
		);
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
			return openStartMenu(svc);
		};
		return playback?.then ? playback.then(finish) : finish();
	}
	return openStartMenu(svc);
}

/** The OnLoad branch ladder (Start.py:132–165), in upstream order. */
function openStartMenu(svc) {
	if (isBGEE(svc)) return runStartBG1EE(svc); // :132–134
	if (!hasTOB(svc)) {
		// :137–139 "if not detected ToB, we go right to the main SoA menu" — Start2's own
		// New Game is what a game without an expansion (IWD:EE, the demo) gets.
		runStart2(false, svc);
		return null;
	}
	if (isBG2EE(svc)) return runStartEE(svc); // :141–143
	return runClassicStart(svc); // :145–165
}

/** RunStartEE (Start.py:43–76) — the SoA / ToB / BP2 campaign chooser, window 11. */
export function runStartEE(svc) {
	const window = svc.loadWindow(11, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start", "RunStartEE: START window 11 is unavailable");
		return null;
	}
	// Port deviation (owner request 2026-12-24, VERSPOT-1): upstream puts title letters at the very
	// top (Start.py:45), against the edge of the frame. Small ones stand between it and the logo.
	addVersionLabel(window, svc, 21, 1024, 0, "NORMAL");
	const bind = (id, action, strref = 0) => {
		const button = window.getControl(id);
		if (!button) {
			Log(LogLevel.ERROR, "Start", "START window {} is missing control {}", window.windowId, id);
			return null;
		}
		if (strref) button.setText(svc.getString(strref));
		if (action) button.setAction(ControlAction.Click, action);
		return button;
	};
	// :48–50 — songlist 33 is the menu theme; a missing table is named, not silently silent.
	const theme = svc.loadTable("songlist")?.queryField("33", "RESOURCE");
	if (theme && theme !== "*") svc.loadMusicPL(theme, 1);
	else Log(LogLevel.ERROR, "Start", "songlist has no campaign menu theme");
	svc.SetToken("SaveDir", "save");
	for (const button of [
		bind(1, () => runStart2(false, svc)), // Shadows of Amn
		bind(2, () => runStart2(true, svc)), // Throne of Bhaal
		bind(3, () => runBlackPits(svc)), // Start.py:60 fetches this button and leaves it unwired
	]) {
		button?.setAction(ControlAction.HoverBegin, () => button.setState(ButtonState.FAKEPRESSED));
		button?.setAction(ControlAction.HoverEnd, () => button.setState(ButtonState.UNPRESSED));
	}
	bind(4, () => svc.setNextScript("StartOpt"), 13905); // :68–70 Options
	bind(5, svc.quit, 13731)?.makeEscape(); // :72–75 Quit Game
	return window;
}

/** Start.py:145–165 — the classic SoA / ToB choice (window 7). */
function runClassicStart(svc) {
	const window = svc.loadWindow(7, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start", "classic START window 7 is unavailable");
		return null;
	}
	addVersionLabel(window, svc, 0, 640);
	window.getControl(0)?.setText(svc.getString(73245));
	window.getControl(1)?.setText(svc.getString(73246));
	const bind = (id, action, strref) => {
		const button = window.getControl(id);
		if (!button) {
			Log(LogLevel.ERROR, "Start", "START window {} is missing control {}", window.windowId, id);
			return null;
		}
		button.setText(svc.getString(strref));
		button.setAction(ControlAction.Click, action);
		return button;
	};
	bind(2, () => runStart2(false, svc), 73247); // Shadows of Amn
	bind(3, () => runStart2(true, svc), 73248); // Throne of Bhaal
	bind(4, svc.quit, 13731)?.makeEscape();
	window.focus();
	svc.loadMusicPL("ThemeT.mus");
	return window;
}

/** RunStartBG1EE (Start.py:78–111) — BG:EE's start window. */
export function runStartBG1EE(svc) {
	const window = svc.loadWindow(7, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start", "RunStartBG1EE: START window 7 is unavailable");
		return null;
	}
	// Port deviation (rule 25; STARTVER-1, STARTVER-2): upstream's 100 px (640–740) cut the name to its first letters.
	// Keep the full name and version centred over the campaign description.
	const [x, y, w, h] = gameProfile(svc).startVersion ?? [640, 35, 100, 25];
	createWindowLabel(
		window,
		0x0fff0000,
		x,
		y,
		w,
		h,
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
	for (const id of [9, 11]) control(id)?.setState(ButtonState.LOCKED);
	// Port addition (TUTORIAL-1): upstream locks these two, which look alive.
	control(6)?.setAction(ControlAction.Click, () => {
		selectCampaign(false, svc);
		tutorial(svc);
	});
	control(3)?.setAction(ControlAction.Click, () => svc.playMovie?.("ENDCRDIT", 1));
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
	addCampaignButton(window, svc);
	control(5)?.setText(svc.getString(24630));
	control(1)?.setText(svc.getString(24347));
	control(0)?.setText(svc.getString(24346));
	const dlc = control(9);
	if (dlc) buttonSetPicture(svc.gs, dlc, "DLCDN"); // :110–111
	// Start.py:113 — the BG:EE start screen loads its own theme. Start.py has six
	// LoadMusicPL calls and the port had five; the missing one is this arm, so the BG:EE
	// menu played no theme (CGR14-1, r2104).
	svc.loadMusicPL("oldthm.mus");
	return window;
}
