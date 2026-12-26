// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUISONGS.py — the "listen to the game's songs" window
// (the same GUIMOVIE pack): instead of films the list plays playlist music.
//
// Port seam (decision r1047): the module's `GemRB.*` calls arrive through `svc`:
//   loadWindow(id, pack)             GemRB.LoadWindow
//   loadTable(name)                  GemRB.LoadTable
//   getVar(name)                     GemRB.GetVar (GUI dictionary)
//   getString(strref)                GemRB.GetString
//   loadMusicPL(resref, flags)       GemRB.LoadMusicPL
//   playMovie(resref, flags)         GemRB.PlayMovie
//   setNextScript(name)              GemRB.SetNextScript
// plus the GameCheck booleans isBG1 / isBG2OrEE / hasTOB.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../core/GUI/Control.js";
import { controlSetVarAssoc, textAreaSetOptions } from "../plugins/GUIScript/GUIScript.js";

const PLAY = 17318;
const CREDITS = 15591;
const DONE = 11973;

let movieWindow = null;
let textAreaControl = null;
let moviesTable = null;
let moviesTableName = "";
let creditsRef = "";
let colOffset = 0;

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
		Log(LogLevel.ERROR, "GUISONGS", "no table loader for {}", name);
		return null;
	}
	return gameData.loadTable?.(name) ?? null;
}

function setTextRef(control, ref, svc) {
	if (!control) return;
	control.setText(svc.getString?.(ref) ?? "");
}

/** OnLoad (GUISONGS.py:16–42) — BG1 walks MUSIC from column 1, BG2/EE walks
 * SONGLIST from column 0; the list keeps the same MovieIndex dictionary value. */
export function onLoad(svc) {
	movieWindow = svc.loadWindow(0, "GUIMOVIE");
	if (!movieWindow) {
		Log(LogLevel.ERROR, "GUISONGS", "GUIMOVIE window failed to load");
		return null;
	}
	textAreaControl = movieWindow.getControl(0);
	const playButton = movieWindow.getControl(2);
	const creditsButton = movieWindow.getControl(3);
	const doneButton = movieWindow.getControl(4);

	if (svc.isBG1) {
		moviesTableName = "MUSIC";
		colOffset = 1;
		creditsRef = "credits";
	} else if (svc.isBG2OrEE) {
		moviesTableName = "SONGLIST";
		colOffset = 0;
		creditsRef = "endcrdit";
	}
	moviesTable = loadTable(svc, moviesTableName);
	if (!moviesTable) {
		Log(LogLevel.ERROR, "GUISONGS", "{} table missing", moviesTableName);
		return null;
	}
	const opts = [];
	for (let i = colOffset; i < moviesTable.getRowCount(); i++)
		opts.push(tableValue(moviesTable, i, 0));
	if (textAreaControl) {
		textAreaSetOptions(svc.gs ?? svc, textAreaControl, opts);
		controlSetVarAssoc(svc.gs ?? svc, textAreaControl, "MovieIndex", 0);
	} else {
		Log(LogLevel.ERROR, "GUISONGS", "GUIMOVIE has no list (control 0)");
	}

	setTextRef(playButton, PLAY, svc);
	setTextRef(creditsButton, CREDITS, svc);
	setTextRef(doneButton, DONE, svc);
	playButton?.setAction(ControlAction.Click, () => playPress(svc));
	creditsButton?.setAction(ControlAction.Click, () => creditsPress(svc));
	doneButton?.setAction(ControlAction.Click, () => donePress(svc));

	movieWindow.focus();
	return movieWindow;
}

/** PlayPress (GUISONGS.py:44–48) — MovieIndex picks the row; column 1−ColOffset
 * holds the playlist resref. */
export function playPress(svc) {
	if (!moviesTable) {
		Log(LogLevel.ERROR, "GUISONGS", "PlayPress without a music table");
		return;
	}
	const s = (svc.getVar?.("MovieIndex") ?? 0) + colOffset;
	const t = tableValue(moviesTable, s, 1 - colOffset);
	svc.loadMusicPL?.(t, 1);
}

/** CreditsPress (GUISONGS.py:50–52) — the actual credits movie. */
export function creditsPress(svc) {
	svc.playMovie?.(creditsRef, 1);
}

/** DonePress (GUISONGS.py:54–61) — close, then back to the ToB or SoA start. */
export function donePress(svc) {
	if (movieWindow) movieWindow.close();
	svc.setNextScript?.(svc.hasTOB ? "Start2" : "Start");
}

/** Test hook: the module globals (GUISONGS.py:9–14). */
export function songsState() {
	return { movieWindow, textAreaControl, moviesTable, moviesTableName, creditsRef, colOffset };
}
