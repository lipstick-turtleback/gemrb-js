// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/LoadScreen.py — PST's load screen.
//
// A per-game overlay, like IWD2's: PST has no load-hint table at all (both the shared bg2
// file and `iwd2/LoadScreen.py` roll a `loadhint` row and print it), its background is the
// game's `STR_LOADMOS` mosaic or one of three random picture families chosen by *what* is
// happening — twenty `GUILSnn` for loading, ten `GUISGnn` for saving, the single `GUIDS10`
// for unloading (:25–31) — and its skull is `GSKULOFF` until the bar hits 100, when it
// becomes `GSKULON` (:36–37, :48–49).
//
// `SetLoadScreen` (:16–17) is empty on PST: the picture is fixed for the whole screen,
// unlike IWD2's per-area `areaload` lookup. `Game::LoadMap` calls both halves
// (Game.cpp:869–872) and `Interface::LoadProgress` drives the `LOAD_PROG` bar
// (Interface.cpp:3116–3133).
//
// `svc` seams: loadWindow, getGameString, getPicture, gamePause, gs.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../../core/GUI/Window.js";
import { roll, setTimer } from "../../core/Interface.js";
import {
	buttonSetPicture,
	controlSetVarAssoc,
	viewSetBackground,
} from "../../plugins/GUIScript/GUIScript.js";

/** LoadScreen.py:12–14 — the three screen kinds the picture family depends on. */
export const LS_TYPE_LOADING = 0;
export const LS_TYPE_SAVING = 1;
export const LS_TYPE_UNLOADING = 2;

/** GUIDefines.py:310 — `STR_LOADMOS`, the game's own load picture. */
const STR_LOADMOS = 0;

/** The skull's two frames (:37, :49). */
const SKULL_OFF = "GSKULOFF";
const SKULL_ON = "GSKULON";

/** `GUILS%02d` / `GUISG%02d` — the two zero-padded picture families (:27–29). */
function pad2(n) {
	return `0${n}`.slice(-2);
}

/** SetLoadScreen (LoadScreen.py:16–17) — PST has no per-area picture. */
export function SetLoadScreen() {}

/**
 * EndLoadScreen (LoadScreen.py:40–47) — the closure upstream defines inside
 * StartLoadScreen, hoisted so the law can be pinned: light the skull, re-read the window
 * through its alias, pause the game as the window closes, and close it 500 ms later.
 * @param {object} svc the GUI-script facade
 */
export function EndLoadScreen(svc) {
	const loadScreen = getScriptingView("LOADWIN", 0); // :39
	if (!loadScreen) {
		Log(LogLevel.ERROR, "pst/LoadScreen", "EndLoadScreen: the LOADWIN window is gone");
		return;
	}
	const skull = loadScreen.getControl?.(1) ?? null; // :36–37 — Skull.SetPicture ("GSKULON")
	if (skull)
		buttonSetPicture(svc, skull, SKULL_ON); // Button_SetPicture's SpriteFromPy (CHU-55)
	else Log(LogLevel.ERROR, "pst/LoadScreen", "EndLoadScreen: guils window 0 has no skull button");
	loadScreen.setEventHandler(WindowAction.Closed, () => svc.gamePause?.(0, 0)); // :40
	setTimer(() => loadScreen.close(), 500, 0); // :41 — Close, 500 ms, no repeats
}

/**
 * StartLoadScreen (LoadScreen.py:24–56) — `guils` window 0, its background mosaic, the
 * progress bar on `LOAD_PROG`/`Progress` and the skull that lights up at 100 %.
 * @param {object} svc the GUI-script facade
 * @param {number} [screenType] `LS_TYPE_*` (:19 default LS_TYPE_LOADING)
 * @returns {object|null} the load window, or null when `guils` window 0 is unavailable
 */
export function StartLoadScreen(svc, screenType = LS_TYPE_LOADING) {
	if (typeof svc?.loadWindow !== "function") {
		Log(LogLevel.ERROR, "pst/LoadScreen", "StartLoadScreen: GemRB.LoadWindow is not available");
		return null;
	}
	const loadScreen = svc.loadWindow(0, "guils"); // :20
	if (!loadScreen) {
		Log(LogLevel.ERROR, "pst/LoadScreen", "StartLoadScreen: window 0 of pack guils not found");
		return null;
	}
	viewAddAlias(loadScreen, "LOADWIN", 0); // :21

	// :23–31 — the game's own mosaic, else one family per screen kind. `%02d` of
	// Roll(1, 20, 0) is 1..20, so the last frame is GUILS20 / GUISG10.
	let loadPic = svc.getGameString?.(STR_LOADMOS) ?? "";
	if (loadPic === "") {
		if (screenType === LS_TYPE_LOADING) loadPic = `GUILS${pad2(roll(1, 20, 0))}`;
		else if (screenType === LS_TYPE_SAVING) loadPic = `GUISG${pad2(roll(1, 10, 0))}`;
		else loadPic = "GUIDS10";
	}
	// :33 — SetBackground resolves the resref through SpriteFromPy (GUIScript.cpp:2242–2266).
	viewSetBackground(loadScreen, loadPic, svc.gs ?? svc);

	const bar = loadScreen.getControl(0); // :44
	if (bar) {
		viewAddAlias(bar, "LOAD_PROG", 0); // :45
		controlSetVarAssoc(svc.gs ?? svc, bar, "Progress", 0); // :46
		bar.setAction?.(ControlAction.EndReached, () => EndLoadScreen(svc)); // :47
	} else {
		Log(LogLevel.ERROR, "pst/LoadScreen", "StartLoadScreen: guils window 0 has no progress bar");
	}
	const skull = loadScreen.getControl(1); // :48–49 — Skull.SetPicture ("GSKULOFF")
	if (skull)
		buttonSetPicture(svc, skull, SKULL_OFF); // CHU-55
	else Log(LogLevel.ERROR, "pst/LoadScreen", "StartLoadScreen: guils window 0 has no skull button");

	loadScreen.displayModal?.(ModalShadow.None); // :51
	return loadScreen;
}
