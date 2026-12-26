// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Songs.py — "instead of credits, you can listen the songs of the
// game". IWD2-only: it is the only script in the tree that loads the MUSIC table (the shared
// GUIMOVIE.py:26–28, which the port already has, lists MOVIDESC instead).
//
// Port seam (the GUIMOVIE decision, r1046): the module's `GemRB.*` calls arrive through `svc`:
//   loadWindow(id, pack)   GemRB.LoadWindow       getVar(name)   GemRB.GetVar (GUI dictionary)
//   loadTable(name)        GemRB.LoadTable        getString(ref) GemRB.GetString
//   loadMusicPL(ref, 1)    GemRB.LoadMusicPL      playMovie(ref, 1) GemRB.PlayMovie

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { controlSetVarAssoc, textAreaSetOptions } from "../../plugins/GUIScript/GUIScript.js";

// Songs.py:9, 12 — the module keeps the window and the table for its button handlers.
let movieWindow = null;
let songsTable = null;

/** The window pack this script builds on (Songs.py:14 `LoadWindow(2, "GUIMOVIE")`). */
const WINDOW_PACK = "GUIMOVIE";
/** Songs.py:15–18 — control ids on that window. */
const TEXT_AREA = 0;
const PLAY_BUTTON = 2;
const CREDITS_BUTTON = 3;
const DONE_BUTTON = 4;
/** Songs.py:21–23 strrefs, verbatim. */
const TEXT_PLAY = 17318;
const TEXT_CREDITS = 15591;
const TEXT_DONE = 11973;

function loadTable(svc, name) {
	const table = svc.loadTable?.(name) ?? null;
	if (table) return table;
	const gameData = svc.gameData ?? svc.gs?.gameData ?? null;
	if (!gameData) {
		Log(LogLevel.ERROR, "Songs", "no table loader for {}", name);
		return null;
	}
	return gameData.loadTable?.(name) ?? null;
}

function setTextRef(control, ref, svc) {
	if (!control) return;
	control.setText(svc.getString?.(ref) ?? "");
}

/**
 * OnLoad (iwd2/Songs.py:11–30) — the MUSIC rows become the list, the three buttons get their
 * labels and handlers, and Escape closes the window.
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 * @returns {object|null} the window, or null when it (or the table) could not be built
 */
export function onLoad(svc) {
	movieWindow = svc.loadWindow?.(2, WINDOW_PACK) ?? null;
	if (!movieWindow) {
		Log(LogLevel.ERROR, "Songs", "{} window failed to load", WINDOW_PACK);
		return null;
	}
	const textAreaControl = movieWindow.getControl(TEXT_AREA);
	const playButton = movieWindow.getControl(PLAY_BUTTON);
	const creditsButton = movieWindow.getControl(CREDITS_BUTTON);
	const doneButton = movieWindow.getControl(DONE_BUTTON);

	songsTable = loadTable(svc, "MUSIC");
	if (!songsTable) {
		Log(LogLevel.ERROR, "Songs", "MUSIC table missing");
		return null;
	}
	// Songs.py:20 — every row name is an option; unlike GUIMOVIE.py:27 there is no filter.
	const opts = [];
	for (let i = 0; i < songsTable.getRowCount(); i++) opts.push(songsTable.getRowName(i));
	if (textAreaControl) {
		// GTextArea.SetOptions (GUIClasses.py:300–303)
		textAreaSetOptions(svc.gs ?? svc, textAreaControl, opts);
		controlSetVarAssoc(svc.gs ?? svc, textAreaControl, "MovieIndex", 0);
	} else {
		Log(LogLevel.ERROR, "Songs", "the window has no list (control {})", TEXT_AREA);
	}

	setTextRef(playButton, TEXT_PLAY, svc);
	setTextRef(creditsButton, TEXT_CREDITS, svc);
	setTextRef(doneButton, TEXT_DONE, svc);
	playButton?.setAction(ControlAction.Click, () => playPress(svc));
	creditsButton?.setAction(ControlAction.Click, () => creditsPress(svc));
	doneButton?.setAction(ControlAction.Click, () => movieWindow?.close());
	// MakeEscape (GUIClasses.py:349–350)
	doneButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);

	movieWindow.focus?.();
	return movieWindow;
}

/**
 * PlayPress (iwd2/Songs.py:32–36) — play the row `MovieIndex` selects, column 0 (the music
 * reference), as a playlist.
 * @param {object} svc the GUI-script facade
 */
export function playPress(svc) {
	if (!songsTable) {
		Log(LogLevel.ERROR, "Songs", "PlayPress without the MUSIC table");
		return;
	}
	const s = svc.getVar?.("MovieIndex") ?? 0; // Songs.py:33
	const value = songsTable.queryField?.(s, 0); // Songs.py:34 GetValue(s, 0)
	// Port addition (rule 12): upstream calls LoadMusicPL("") and is silent about it.
	if (value === undefined || value === null || value === "") {
		Log(LogLevel.WARNING, "Songs", "MUSIC row {} has no resource", s);
		return;
	}
	svc.loadMusicPL?.(String(value), 1); // Songs.py:35
}

/**
 * CreditsPress (iwd2/Songs.py:38–39) — the credits movie, as upstream.
 * @param {object} svc the GUI-script facade
 */
export function creditsPress(svc) {
	svc.playMovie?.("CREDITS", 1);
}
