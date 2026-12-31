// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/Start2.py — campaign main menu.

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { corrects, gameProfile, textRef } from "../games/index.js";
import { setSprites, viewSetBackground } from "../plugins/GUIScript/GUIScript.js";
import { hasTOB, isBG2Demo, isBG2EE, isBG2OrEE, isBlackPits } from "./GameCheck.js";
import { createWindowLabel } from "./GUIClasses.js";

const next = (svc, script) => () => svc.setNextScript(script);

/** `font`: upstream always takes REALMS, the font of the window titles. */
export function addVersionLabel(window, svc, y, width, x = 0, font = "REALMS") {
	createWindowLabel(
		window,
		0x0fff0000,
		x,
		y,
		width,
		30,
		// Upstream passes the fonts.2da resref here and the CreateLabel binding resolves it
		// (GUIScript.cpp:2009–2020); the port used to thunk `svc.getFont`, which no facade publishes,
		// so every version label was created font-less and drew nothing.
		font,
		svc.GEMRB_VERSION ?? "", // GemRB.Version upstream (FA-44); the constant exists
		IE_FONT_SINGLE_LINE | IE_FONT_ALIGN_CENTER,
	);
}

/**
 * Port deviation (owner request 2026-12-24, VERSPOT-1): on BG2:EE's start pages upstream measures the
 * place on the whole screen (Start2.py:40–43, StartOpt.py:22–26), so on a screen wider than the window
 * the version stands off its middle. Here it takes the window's own size, and small letters.
 */
export const addWindowVersionLabel = (window, svc) =>
	addVersionLabel(
		window,
		svc,
		window.frame.h - (gameProfile(svc).versionRise ?? 92),
		window.frame.w,
		0,
		"NORMAL",
	);

/** Start2.py:18–33: the title and the emblem of the chosen campaign. */
export function showCampaignTitle(window, svc, titleId, logoId) {
	const logo = window.getControl(logoId);
	if (!logo) return;
	// Port addition: frame 2 of both BAMs is The Black Pits II's title and logo.
	const frame = isBlackPits(svc) ? 2 : svc.getVar("oldgame") ? 0 : 1;
	setSprites(svc.gs, window.getControl(titleId), "title", 0, frame, frame, 0, 0);
	setSprites(svc.gs, logo, "biglogo", 0, frame, frame, 0, 0);
	if (frame === 1) logo.setFrameOrigin(new Point(logo.frame.x, logo.frame.y + 70));
}

function button(window, svc, id, ref, onPress, hotkey = 0) {
	const btn = window.getControl(id);
	if (!btn) {
		Log(LogLevel.ERROR, "Start2", "START window {} is missing control {}", window.windowId, id);
		return;
	}
	// `null` leaves the authored caption (the demo's untouched buttons, Start2.py:54–56);
	// 0 is upstream's explicit SetText("").
	if (ref !== null) btn.setText(ref ? svc.getString(ref) : "");
	btn.setAction(ControlAction.Click, onPress);
	btn.setHotKey(hotkey);
	return btn;
}

/** OnLoad (Start2.py:9–76). */
export function onLoad(svc) {
	const window = svc.loadWindow(0, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start2", "START window 0 is unavailable");
		return null;
	}
	viewAddAlias(window, "START2", 0, true);
	if (hasTOB(svc) && svc.getVar("oldgame") === 1 && !isBG2EE(svc)) {
		// Start2.py:14 — SetBackground("STARTOLD"), a MOS; the binding resolves it
		// through SpriteFromPy (SFB-1, r1968).
		viewSetBackground(window, "STARTOLD", svc.gs ?? svc);
	}
	if (isBG2OrEE(svc)) showCampaignTitle(window, svc, 6, 7);
	if (corrects(svc, "VERSPOT-1")) addWindowVersionLabel(window, svc);
	else addVersionLabel(window, svc, 450, 640);

	button(window, svc, 0, 15413, () => singlePlayerPress(window, svc))?.setDisabled(false);
	// Start2.py:51–61 — Multiplayer is always disabled; only the full game captions it and
	// Movies. The demo keeps both authored captions and has no Movies action.
	const demo = isBG2Demo(svc);
	button(window, svc, 1, demo ? null : 15414, null)?.setDisabled(true);
	button(window, svc, 2, demo ? null : 15415, demo ? null : next(svc, "GUIMOVIE"))?.setDisabled(
		demo,
	);
	button(window, svc, 3, 15417, () => exitPress(svc), GEM_KEY.ESCAPE)?.setDisabled(false);
	button(window, svc, 4, 13905, next(svc, "StartOpt"))?.setDisabled(false);
	const back = hasTOB(svc);
	button(window, svc, 5, back ? 15416 : 0, () => window.close())?.setDisabled(!back);
	window.focus();
	svc.SetToken("SaveDir", "save");
	return window;
}

/** SinglePlayerPress (Start2.py:78–110): promote the same controls to the submenu. */
function singlePlayerPress(window, svc) {
	button(window, svc, 0, 13728, () => newSingle(svc, window));
	button(window, svc, 1, 13729, () => loadSingle(svc))?.setDisabled(false);
	if (isBlackPits(svc) || svc.getCampaign?.()) {
		// Port addition: no tutorial or ToB import belongs to this campaign.
		button(window, svc, 2, 0, null)?.setDisabled(true);
	} else if (!isBG2Demo(svc)) {
		const soa = svc.getVar("oldgame") === 1;
		button(window, svc, 2, soa ? textRef(svc, 33093) : textRef(svc, 71175), () => {
			if (soa) tutorial(svc);
			else {
				svc.setVar("PlayMode", 0);
				svc.setNextScript("GUILOAD");
			}
		});
	}
	button(
		window,
		svc,
		3,
		15416,
		() => {
			window.close();
			svc.setNextScript("Start2");
		},
		GEM_KEY.ESCAPE,
	);
	button(window, svc, 4, 0, null)?.setDisabled(true);
	button(window, svc, 5, 0, null)?.setDisabled(true);
}

/** Start2.py:115–119, also used when the load window is skipped. */
export function setSingleLoadMode(svc) {
	svc.setVar("PlayMode", svc.getVar("oldgame") === 0 ? 2 : 0);
}

function loadSingle(svc) {
	setSingleLoadMode(svc);
	svc.setNextScript("GUILOAD");
}

async function beginCampaign(svc, mode, window) {
	window?.setDisabled(true);
	try {
		if (svc.prepareCampaign) await svc.prepareCampaign();
		svc.setVar("PlayMode", mode);
		svc.setVar("Slot", 1);
		svc.setNextScript("CharGen");
		return true;
	} catch (error) {
		Log(LogLevel.ERROR, "Start2", "Could not load campaign template: {}", error.message);
		return false;
	} finally {
		window?.setDisabled(false);
	}
}

/** NewSingle (Start2.py:124–131). */
export function newSingle(svc, window = null) {
	return beginCampaign(svc, svc.getVar("oldgame") === 0 ? 2 : 0, window);
}

/** Tutorial and PlayPress (Start2.py:140–162). */
function tutorial(svc) {
	const window = svc.loadWindow(5, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start2", "Tutorial window is unavailable");
		return;
	}
	window.getControl(1)?.setText(svc.getString(44200));
	button(
		window,
		svc,
		10,
		textRef(svc, 33093),
		async () => {
			if (await beginCampaign(svc, 1, window)) window.close();
		},
		GEM_KEY.RETURN,
	);
	button(window, svc, 11, 13727, () => window.close(), GEM_KEY.ESCAPE);
	window.displayModal(ModalShadow.None);
}

/** ExitPress (Start2.py:164–179). */
function exitPress(svc) {
	const window = svc.loadWindow(3, "START");
	if (!window) {
		Log(LogLevel.ERROR, "Start2", "Quit window is unavailable");
		return;
	}
	window.setFrameOrigin(new Point(window.frame.x - 3, window.frame.y + 12));
	// Port deviation (owner directive 2026-12-31, QUITBOX-1): the CHU's question is a text area drawn
	// in the small `NORMAL` font at the box's top-left corner, which leaves a four-line hole under a
	// squeezed sentence. The page then draws the question as a centred label in the same frame and in
	// the stone font the game's own headings use (`fonts.2da` row STONEBIG), so the box holds what it
	// was drawn for.
	const question = window.getControl(0);
	if (question && corrects(svc, "QUITBOX-1")) {
		createWindowLabel(
			window,
			0x0fff0001,
			question.frame.x,
			question.frame.y,
			question.frame.w,
			question.frame.h,
			"STONEBIG",
			svc.getString(19532),
			IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE,
		);
	} else question?.setText(svc.getString(19532));
	button(window, svc, 2, 13727, () => window.close(), GEM_KEY.ESCAPE);
	button(window, svc, 1, 15417, svc.quit, GEM_KEY.RETURN);
}
