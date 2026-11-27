// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIMOVIE.py — the Play Movies window (GUIMOVIE).
// The list is the MOVIDESC table filtered by the game variables named in its
// rows; a play walks that filtered list with the MovieIndex dictionary value.
//
// Port seam (decision r1046): the module's `GemRB.*` calls arrive through `svc`:
//   loadWindow(id, pack)             GemRB.LoadWindow
//   loadTable(name)                  GemRB.LoadTable
//   getVar(name)                     GemRB.GetVar (GUI dictionary)
//   getString(strref)                GemRB.GetString
//   playMovie(resref, flags)         GemRB.PlayMovie
//   setNextScript(name)              GemRB.SetNextScript
// plus the GameCheck booleans isBG1 / isBG2OrEE.

import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { controlSetVarAssoc, textAreaSetOptions } from "../plugins/GUIScript/GUIScript.js";

const PLAY = 17318;
const CREDITS = 15591;
const DONE = 11973;

let movieWindow = null;
let textAreaControl = null;
let moviesTable = null;

/** Table.GetValue with the default (-1) type: a decimal cell reads as a number. */
function tableValue(table, r, c) {
	const raw = table?.queryField?.(r, c);
	if (raw === undefined || raw === null) return "";
	const text = String(raw);
	return /^-?\d+$/.test(text) ? Number(text) : text;
}

function loadTable(svc, name) {
	const table = svc.loadTable?.(name) ?? null;
	if (table) return table;
	const gameData = svc.gameData ?? svc.gs?.gameData ?? null;
	if (!gameData) {
		Log(LogLevel.ERROR, "GUIMOVIE", "no table loader for {}", name);
		return null;
	}
	return gameData.loadTable?.(name) ?? null;
}

function setTextRef(control, ref, svc) {
	if (!control) return;
	control.setText(svc.getString?.(ref) ?? "");
}

/** OnLoad (GUIMOVIE.py:18–37) — the enabled movies become the list options and
 * the three buttons get their handlers. */
export function onLoad(svc) {
	movieWindow = svc.loadWindow(0, "GUIMOVIE");
	if (!movieWindow) {
		Log(LogLevel.ERROR, "GUIMOVIE", "GUIMOVIE window failed to load");
		return null;
	}
	textAreaControl = movieWindow.getControl(0);
	const playButton = movieWindow.getControl(2);
	const creditsButton = movieWindow.getControl(3);
	const doneButton = movieWindow.getControl(4);

	moviesTable = loadTable(svc, "MOVIDESC");
	if (!moviesTable) {
		Log(LogLevel.ERROR, "GUIMOVIE", "MOVIDESC table missing");
		return null;
	}
	const opts = [];
	for (let i = 0; i < moviesTable.getRowCount(); i++) {
		if ((svc.getVar?.(moviesTable.getRowName(i)) ?? 0) === 1)
			opts.push(tableValue(moviesTable, i, 0));
	}
	if (textAreaControl) {
		// GTextArea.SetOptions (GUIClasses.py:300–303)
		textAreaSetOptions(svc.gs ?? svc, textAreaControl, opts);
		controlSetVarAssoc(svc.gs ?? svc, textAreaControl, "MovieIndex", 0);
	} else {
		Log(LogLevel.ERROR, "GUIMOVIE", "GUIMOVIE has no list (control 0)");
	}

	setTextRef(playButton, PLAY, svc);
	setTextRef(creditsButton, CREDITS, svc);
	setTextRef(doneButton, DONE, svc);
	playButton?.setAction(ControlAction.Click, () => playPress(svc));
	creditsButton?.setAction(ControlAction.Click, () => creditsPress(svc));
	doneButton?.setAction(ControlAction.Click, () => movieWindow?.close());
	// MakeEscape (GUIClasses.py:349–350)
	doneButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);

	movieWindow.focus();
	return movieWindow;
}

/** PlayPress (GUIMOVIE.py:39–49) — MovieIndex counts down through the enabled
 * rows; the first enabled row plays at 0. */
export function playPress(svc) {
	if (!moviesTable) {
		Log(LogLevel.ERROR, "GUIMOVIE", "PlayPress without a movies table");
		return;
	}
	let s = svc.getVar?.("MovieIndex") ?? 0;
	for (let i = 0; i < moviesTable.getRowCount(); i++) {
		const t = moviesTable.getRowName(i);
		if ((svc.getVar?.(t) ?? 0) !== 1) continue;
		if (s === 0) {
			s = moviesTable.getRowName(i);
			svc.playMovie?.(s, 1);
			return;
		}
		s -= 1;
	}
}

/** CreditsPress (GUIMOVIE.py:51–60) — custom jukebox or the actual credits. */
export function creditsPress(svc) {
	if (svc.isBG1 || svc.isBG2OrEE) {
		if (movieWindow) movieWindow.close();
		svc.setNextScript?.("GUISONGS");
	} else {
		svc.playMovie?.("CREDITS", 1);
	}
}

/** Test hook: the module globals (GUIMOVIE.py:14–16). */
export function movieState() {
	return { movieWindow, textAreaControl, moviesTable };
}
