// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/LoadScreen.py
// Purpose: The area load screen Game::LoadMap opens (progress bar, hint, picture).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata
//
// Game::LoadMap runs StartLoadScreen then SetLoadScreen (Game.cpp:859–862), and
// Interface::LoadProgress drives the LOAD_PROG bar (Interface.cpp:3118–3135); at
// 100 the bar's EndReached closes the window. `svc` seams: loadWindow,
// loadTable, getVar, getString, getGameString, getPicture, gamePause, gs.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../core/GUI/Window.js";
import { roll, setTimer } from "../core/Interface.js";
import { gameProfile } from "../games/index.js";
import {
	buttonSetPicture,
	controlSetVarAssoc,
	setBAM,
	tableGetValue,
} from "../plugins/GUIScript/GUIScript.js";
import { hasTOB, isBG2Demo, isBGEE } from "./GameCheck.js";
import { isTextScreenOpen } from "./TextScreen.js";

const STR_LOADMOS = 0; // GUIDefines.py:310

/** Whether an open load screen will leave a hint in the message log. */
let hintComing = false;

/** Port addition (LOADNOTE-1): a log that is about to get a hint needs no other first line. */
export const isHintComing = () => hintComing;

/** SetLoadScreen (LoadScreen.py:16–17). */
export function SetLoadScreen() {}

/**
 * The number of the text of a chance hint (LoadScreen.py:20–26), or null without a table.
 * Port deviation (rule 25; LOADHINT-1): the table of BG1:EE still has the numbers of BG2, which are lines of speech
 * there, and the table of IWD:EE is empty. The profile of such a game lists its own hints (`hints`), and that of BG2:EE
 * the hints that are no longer true (`staleHints`).
 */
export function chooseHint(svc) {
	const { hints, staleHints } = gameProfile(svc);
	if (hints) return hints[roll(1, hints.length, -1)];
	const table = svc.loadTable?.(hasTOB(svc) ? "loadh25" : "loadhint");
	if (!table) return null;
	if (!staleHints) return tableGetValue(table, roll(1, table.getRowCount() - 1, 0), 0);
	const rows = Array.from({ length: table.getRowCount() }, (_, row) =>
		tableGetValue(table, row, 0),
	);
	const good = rows.filter((hint) => !staleHints.includes(Number(hint)));
	return good[roll(1, good.length, -1)] ?? null;
}

/** StartLoadScreen (LoadScreen.py:24–67). */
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

	// IWDEE-LOAD-1: the GUILS window's control ids are the game's own (profile data), not
	// bg2's. A role the game's window does not have (null) is skipped with a rule-12 log.
	const controls = gameProfile(svc).loadScreenControls ?? { progress: 0, hint: 2, picture: 3 };
	const controlFor = (role) => {
		const id = controls[role];
		if (id === null || id === undefined) {
			Log(
				LogLevel.WARNING,
				"LoadScreen",
				`StartLoadScreen: no ${role} control in this game's GUILS window`,
			);
			return null;
		}
		const control = loadScreen.getControl(id);
		if (!control) {
			Log(
				LogLevel.WARNING,
				"LoadScreen",
				`StartLoadScreen: GUILS control ${id} (${role}) not found`,
			);
			return null;
		}
		return control;
	};

	const hintStr = chooseHint(svc);
	if (hintStr === null) {
		Log(LogLevel.ERROR, "LoadScreen", "StartLoadScreen: the load hint table is missing");
		return loadScreen;
	}

	const bar = controlFor("progress");
	if (bar) {
		viewAddAlias(bar, "LOAD_PROG", 0);
		controlSetVarAssoc(svc.gs ?? svc, bar, "Progress", 0);
		bar.setAction(ControlAction.EndReached, () => EndLoadScreen(hintStr, svc));
		hintComing = svc.getString(hintStr).trim() !== "";
	}

	// original has no load screen, just use own simple one instead
	if (isBGEE(svc)) return loadScreen;

	const middle = controlFor("picture");
	const progress = svc.getVar("Progress");
	if (middle && !isBG2Demo(svc) && !gameProfile(svc).staticLoadArt) {
		let loadPic = svc.getGameString?.(STR_LOADMOS) ?? "";
		// the addition of 1 is not an error, bg2 loadpic resrefs are GTRSK002-GTRSK006
		if (loadPic === "") loadPic = `GTRSK00${roll(1, 5, 1)}`;
		// Button_SetPicture (GUIScript.cpp:3372–3402) through the SpriteFromPy seam
		buttonSetPicture(svc, middle, loadPic); // :45 Middle.SetPicture (LoadPic)
	} else if (middle && !gameProfile(svc).staticLoadArt) {
		// During loading, this fn is called at 0% and 70%: the "quiet" frame first and
		// the "flaming" frame the second time.
		setBAM(svc.gs ?? svc, middle, "COADCNTR", progress ? 1 : 0, 0);
	}

	const hintLabel = controlFor("hint");
	if (hintLabel) hintLabel.setText(svc.getString(hintStr));
	loadScreen.displayModal(ModalShadow.None);
	return loadScreen;
}

/**
 * The end of every EndLoadScreen: the window stays for half a second, and as it closes the game goes on.
 * Port deviation (rule 25; LOADPAUSE-1): the first scripts have run by then, and in Candlekeep one opens the text of the
 * first chapter, which holds the game. Upstream ends that pause too (LoadScreen.py:70), so people walked about and
 * talked behind the text. A text screen lets the game go on when it is closed.
 */
export function closeSoon(loadScreen, svc) {
	loadScreen.setEventHandler(WindowAction.Closed, () => {
		if (isTextScreenOpen())
			Log(LogLevel.DEBUG, "LoadScreen", "the game stays paused for the text screen");
		else svc.gamePause?.(0, 0);
	});
	setTimer(() => loadScreen.close(), 500, 0);
}

/** EndLoadScreen (LoadScreen.py:61–72). */
export function EndLoadScreen(hintStr, svc) {
	hintComing = false;
	const tMessageTA = getScriptingView("MsgSys", 0);
	if (tMessageTA) {
		// some hints have the line breaks of the narrow load screen (LOADHINT-1)
		const hint = svc.getString(hintStr).replace(/\s+/g, " ").trim();
		if (hint) tMessageTA.appendText(`[p][color=f1f28d]${hint}[/color][/p]\n`);
		else Log(LogLevel.WARNING, "LoadScreen", `EndLoadScreen: hint ${hintStr} has no text`);
	} else {
		Log(LogLevel.WARNING, "LoadScreen", "EndLoadScreen: no MsgSys text area for the hint");
	}

	const loadScreen = getScriptingView("LOADWIN", 0);
	if (!loadScreen) {
		Log(LogLevel.ERROR, "LoadScreen", "EndLoadScreen: the LOADWIN window is gone");
		return;
	}
	if (isBG2Demo(svc)) {
		const middle = loadScreen.getControl(gameProfile(svc).loadScreenControls?.picture ?? 3);
		if (middle) setBAM(svc.gs ?? svc, middle, "COADCNTR", 1, 0);
	}

	closeSoon(loadScreen, svc);
}
