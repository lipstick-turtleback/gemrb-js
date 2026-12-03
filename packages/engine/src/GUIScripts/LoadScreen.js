// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/LoadScreen.py
// Purpose: The area load screen Game::LoadMap opens (progress bar, hint, picture).
// Readiness: ported
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata
//
// Game::LoadMap runs StartLoadScreen then SetLoadScreen (Game.cpp:869–872), and
// Interface::LoadProgress drives the LOAD_PROG bar (Interface.cpp:3116–3133); at
// 100 the bar's EndReached closes the window. `svc` seams: loadWindow,
// loadTable, getVar, getString, getGameString, getPicture, gamePause, gs.

import { ControlAction } from "../core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../core/GUI/Window.js";
import { roll, setTimer } from "../core/Interface.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { controlSetVarAssoc, setBAM, tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { hasTOB, isBG2Demo, isBG2EE, isBGEE } from "./GameCheck.js";

const STR_LOADMOS = 0; // GUIDefines.py:310

/** SetLoadScreen (LoadScreen.py:13–14). */
export function SetLoadScreen() {}

/** StartLoadScreen (LoadScreen.py:16–59). */
export function StartLoadScreen(svc) {
	if (typeof svc?.loadWindow !== "function") {
		Log(LogLevel.ERROR, "LoadScreen", "StartLoadScreen: GemRB.LoadWindow is not available");
		return null;
	}
	const loadScreen = svc.loadWindow(0, "guils");
	if (!loadScreen) {
		Log(LogLevel.ERROR, "LoadScreen", "StartLoadScreen: window 0 of pack guils not found");
		return null;
	}
	viewAddAlias(loadScreen, "LOADWIN", 0);

	const table = svc.loadTable(hasTOB(svc) ? "loadh25" : "loadhint");
	if (!table) {
		Log(LogLevel.ERROR, "LoadScreen", "StartLoadScreen: the load hint table is missing");
		return loadScreen;
	}
	const tmp = roll(1, table.getRowCount() - 1, 0);
	const hintStr = tableGetValue(table, tmp, 0);

	const bar = loadScreen.getControl(0);
	viewAddAlias(bar, "LOAD_PROG", 0);
	controlSetVarAssoc(svc.gs ?? svc, bar, "Progress", 0);
	bar.setAction(ControlAction.EndReached, () => EndLoadScreen(hintStr, svc));

	// original has no load screen, just use own simple one instead
	if (isBGEE(svc)) return loadScreen;

	const middle = loadScreen.getControl(3);
	const progress = svc.getVar("Progress");
	if (!isBG2Demo(svc) && !isBG2EE(svc)) {
		let loadPic = svc.getGameString?.(STR_LOADMOS) ?? "";
		// the addition of 1 is not an error, bg2 loadpic resrefs are GTRSK002-GTRSK006
		if (loadPic === "") loadPic = `GTRSK00${roll(1, 5, 1)}`;
		// Button_SetPicture (GUIScript.cpp:3371–3401) through the SpriteFromPy seam
		const sprite = svc.getPicture?.(loadPic) ?? null;
		if (!sprite) Log(LogLevel.ERROR, "GUIScript", "Picture resource {} not found!", loadPic);
		middle.setPicture(sprite);
	} else if (!isBG2EE(svc)) {
		// During loading, this fn is called at 0% and 70%: the "quiet" frame first and
		// the "flaming" frame the second time.
		setBAM(svc.gs ?? svc, middle, "COADCNTR", progress ? 1 : 0, 0);
	}

	loadScreen.getControl(2).setText(svc.getString(hintStr));
	loadScreen.displayModal(ModalShadow.None);
	return loadScreen;
}

/** EndLoadScreen (LoadScreen.py:61–72). */
export function EndLoadScreen(hintStr, svc) {
	const tMessageTA = getScriptingView("MsgSys", 0);
	if (tMessageTA) {
		tMessageTA.appendText(`[p][color=f1f28d]${svc.getString(hintStr)}[/color][/p]\n`);
	} else {
		Log(LogLevel.WARNING, "LoadScreen", "EndLoadScreen: no MsgSys text area for the hint");
	}

	const loadScreen = getScriptingView("LOADWIN", 0);
	if (!loadScreen) {
		Log(LogLevel.ERROR, "LoadScreen", "EndLoadScreen: the LOADWIN window is gone");
		return;
	}
	if (isBG2Demo(svc)) setBAM(svc.gs ?? svc, loadScreen.getControl(3), "COADCNTR", 1, 0);

	loadScreen.setEventHandler(WindowAction.Closed, () => svc.gamePause?.(0, 0));
	setTimer(() => loadScreen.close(), 500, 0);
}
