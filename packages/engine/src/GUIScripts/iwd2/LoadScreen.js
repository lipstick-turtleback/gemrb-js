// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/LoadScreen.py — IWD2's load screen.
//
// A per-game overlay, not the shared bg2 file the port already has
// (`GUIScripts/LoadScreen.js` ← `bg2/LoadScreen.py`): IWD2's own `SetLoadScreen` fills the
// picture from `areaload` (bg2's is empty), its skull is `GTRBPSK2` (bg2 picks
// `GTRSK00N`), and it appends the hint into `MsgSys` before pausing. `Game::LoadMap`
// calls both halves (Game.cpp:869–872) and `Interface::LoadProgress` drives the
// `LOAD_PROG` bar (Interface.cpp:3116–3133); at 100 the bar's EndReached ends the screen.
//
// `svc` seams: loadWindow, loadTable, getString, getGameString, gamePause, gs.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../../core/GUI/Window.js";
import { roll, setTimer } from "../../core/Interface.js";
import {
	controlSetVarAssoc,
	tableGetValue,
	viewSetBackground,
} from "../../plugins/GUIScript/GUIScript.js";

/** GUIDefines.py:310–311 — the two game strings this file reads. */
const STR_LOADMOS = 0;
const STR_AREANAME = 1;

/**
 * SetLoadScreen (iwd2/LoadScreen.py:12–20) — the area's own load picture from `areaload`,
 * unless the row says `*`. Runs *after* StartLoadScreen (the window and its picture
 * control already exist), so a missing window is a logged miss rather than a crash.
 */
export function SetLoadScreen(svc) {
	const table = svc.loadTable?.("areaload");
	if (!table) {
		Log(LogLevel.ERROR, "iwd2/LoadScreen", "areaload table is missing");
		return;
	}
	const area = svc.getGameString?.(STR_AREANAME) ?? "";
	const loadPic = tableGetValue(table, area, table.getColumnName(0)); // :15
	if (loadPic === "*") return; // :16
	const loadScreen = getScriptingView("LOADWIN", 0);
	if (!loadScreen) {
		Log(LogLevel.ERROR, "iwd2/LoadScreen", "SetLoadScreen: the LOADWIN window is gone");
		return;
	}
	const picture = loadScreen.getControl(4);
	// Button_SetPicture's SpriteFromPy seam (SFB-1) — a resref here, not a sprite
	picture?.setPicture?.(svc.getPicture?.(String(loadPic)) ?? null);
}

/**
 * EndLoadScreen (iwd2/LoadScreen.py:40–50) — the hint goes into the message system, the
 * skull lights up, the window pauses the game as it closes and closes itself after 500 ms.
 * A closure upstream (defined inside StartLoadScreen); hoisted here so it can be pinned.
 */
export function EndLoadScreen(hintStr, svc) {
	const tMessageTA = getScriptingView("MsgSys", 0); // :41
	if (tMessageTA) {
		tMessageTA.appendText?.(`[p][color=f1f28d]${svc.getString?.(hintStr)}[/color][/p]\n`); // :42
	} else {
		Log(LogLevel.WARNING, "iwd2/LoadScreen", "EndLoadScreen: no MsgSys text area for the hint");
	}

	const loadScreen = getScriptingView("LOADWIN", 0); // :44
	if (!loadScreen) {
		Log(LogLevel.ERROR, "iwd2/LoadScreen", "EndLoadScreen: the LOADWIN window is gone");
		return;
	}
	loadScreen.getControl(3)?.setPicture?.(svc.getPicture?.("GTRBPSK2") ?? null); // :45–46

	loadScreen.setEventHandler(WindowAction.Closed, () => svc.gamePause?.(0, 0)); // :48
	setTimer(() => loadScreen.close(), 500, 0); // :49 — Close, 500 ms, no repeats
}

/**
 * StartLoadScreen (iwd2/LoadScreen.py:22–57) — the `guils` window, the area's load MOS as
 * its background, a random `loadhint` row, and the progress bar that ends the screen.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the load window, or null when `guils` window 0 is unavailable
 */
export function StartLoadScreen(svc) {
	if (typeof svc?.loadWindow !== "function") {
		Log(LogLevel.ERROR, "iwd2/LoadScreen", "StartLoadScreen: GemRB.LoadWindow is not available");
		return null;
	}
	const loadScreen = svc.loadWindow(0, "guils"); // :23
	if (!loadScreen) {
		Log(LogLevel.ERROR, "iwd2/LoadScreen", "StartLoadScreen: window 0 of pack guils not found");
		return null;
	}
	viewAddAlias(loadScreen, "LOADWIN", 0); // :24

	// :26–28 — the area's load MOS, when the game supplies one. `SetBackground` is the C
	// binding, so the resref goes through SpriteFromPy (GUIScript.cpp:2242–2266); handing
	// the string to `View::setBackground` stored a resref where the draw wants a sprite
	// (LS-1, r2029).
	const loadPic = svc.getGameString?.(STR_LOADMOS) ?? "";
	if (loadPic !== "") viewSetBackground(loadScreen, loadPic, svc.gs ?? svc);

	// :30–33 — one hint row, uniformly chosen
	const table = svc.loadTable?.("loadhint");
	if (!table) {
		Log(LogLevel.ERROR, "iwd2/LoadScreen", "StartLoadScreen: the loadhint table is missing");
		return loadScreen;
	}
	const rows = table.getRowCount();
	const tmp = roll(1, rows - 1, 0);
	const hintStr = tableGetValue(table, tmp, 0);

	loadScreen.getControl(2)?.setText?.(svc.getString?.(hintStr) ?? ""); // :35–36
	loadScreen.getControl(4); // :38 — the picture SetLoadScreen fills

	// :52–55 — the bar is aliased for Interface::LoadProgress and ends the screen at 100
	const bar = loadScreen.getControl(0);
	if (bar) {
		viewAddAlias(bar, "LOAD_PROG", 0); // :53
		controlSetVarAssoc(svc.gs ?? svc, bar, "Progress", 0); // :54
		bar.setAction?.(ControlAction.EndReached, () => EndLoadScreen(hintStr, svc)); // :55
	} else {
		Log(LogLevel.ERROR, "iwd2/LoadScreen", "StartLoadScreen: guils window 0 has no progress bar");
	}
	loadScreen.displayModal?.(ModalShadow.None); // :56
	return loadScreen;
}
