// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUIJRNL.py — IWD2's journal.
//
// Upstream ships 102 lines here against bg2's 279, because IWD2's journal is the *chapter*
// diary only: no section radios (Quests / Quests completed / Journal / User), no sort toggle,
// no user-note editor and no `WIN_JRNL` alias. What it does have is its own date stamp: the
// `YEARS` seed plus the elapsed days, published into the `GAMEDAY` token — bg2's copy spells
// the same token `GAMEDAYS` (`GUIJRNL.py:112`), and the two format strings differ with it.
//
// The window arrives from `GUICommonWindows.CreateTopWinLoader(2, "GUIJRNL", …)` exactly as
// bg2's does, so the loader pair at the bottom mirrors the shared file's wiring.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { TextAreaFlags } from "../../core/GUI/TextArea.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "../GUICommonWindows.js";

/** GUIJRNL.py:14–17 — the module globals, in upstream's order. */
let journalWindow = null;
let chapter = 0;
let startTime = 0;
let startYear = 0;

/** The module globals, for tests and the host's state projection. */
export function getJournalWindow() {
	return journalWindow;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetIwd2Journal() {
	journalWindow = null;
	chapter = 0;
	startTime = 0;
	startYear = 0;
}

/**
 * InitJournalWindow (iwd2/GUIJRNL.py:21–46): seed the date stamp from `YEARS`, wire the two
 * chapter arrows with their global hotkeys, and paint the current chapter.
 *
 * @param {object} window the GUIJRNL:2 window
 * @param {object} svc the GUI-script facade
 */
export function initJournalWindow(window, svc) {
	const years = svc.gameData?.loadTable?.("YEARS") ?? null;
	if (!years) Log(LogLevel.ERROR, "iwd2/GUIJRNL", "InitJournalWindow: YEARS is missing");
	// :25–29 — STARTTIME is pre-divided by the 4500-tick hour with Python's `//`, which
	// **floors** (a negative seed must not truncate toward zero; round 36).
	startTime = Math.floor((years?.queryFieldSigned?.("STARTTIME", "VALUE") ?? 0) / 4500);
	startYear = years?.queryFieldSigned?.("STARTYEAR", "VALUE") ?? 0;

	journalWindow = window; // :31

	// :33–34 — keystrokes over the text area are the window's (scroll keys, not a caret).
	const textArea = window.getControl(1);
	window.setEventProxy?.(textArea);

	// :36–42 — the chapter arrows, both global hotkeys (GEM_LEFT / GEM_RIGHT).
	const prev = window.getControl(3);
	prev?.setAction(ControlAction.Click, () => journalPrevSectionPress(svc));
	prev?.setHotKey(GEM_KEY.LEFT, 0, true);
	const next = window.getControl(4);
	next?.setAction(ControlAction.Click, () => journalNextSectionPress(svc));
	next?.setHotKey(GEM_KEY.RIGHT, 0, true);

	chapter = Number(svc.GetGameVar?.("chapter") ?? 0); // :44

	updateJournalWindow(window, svc); // :45
}

/**
 * The date stamp one journal entry carries (iwd2/GUIJRNL.py:66–71) — Python, so the operator
 * matters: `GameTime // 4500` **floors** (`int(a / b)`, used for days and the year, truncates),
 * and `%` is **non-negative** for the positive divisors here. The engine hands the window a
 * signed `int` (`GUIScript.cpp:5055–5057`), so a tick count past 2³¹ arrives negative and the two
 * operators disagree with JS's — the defect round 33 fixed in the bg2 copy (`JRN30-1`) and round
 * 36 fixed here (`IWJ36-1`).
 *
 * @param {number} gameTime the entry's `GameTime`
 * @param {number} seedTime `years.2da` STARTTIME already divided by 4500 (`//`, floored)
 * @param {number} seedYear `years.2da` STARTYEAR
 * @returns {{GAMEDAY: string, HOUR: string, DAYANDMONTH: number, YEAR: string}}
 */
export function getGameTime(gameTime, seedTime = 0, seedYear = 0) {
	const pyFloorDiv = (a, b) => Math.floor(a / b); // Python `//`
	const pyMod = (a, b) => ((a % b) + b) % b; // Python `%` for a positive divisor
	const time = Number(gameTime) | 0; // the binding's `int` (GUIScript.cpp:5055–5057)
	const hours = pyFloorDiv(time, 4500);
	const days = Math.trunc(hours / 24); // :67 — `int(hours/24)`, truncation
	return {
		GAMEDAY: String(days),
		HOUR: String(pyMod(hours, 24)),
		DAYANDMONTH: Math.trunc(seedTime) + pyMod(days, 365),
		YEAR: String(seedYear + Math.trunc(days / 365)),
	};
}

/**
 * UpdateJournalWindow (iwd2/GUIJRNL.py:50–76): the chapter title from the 16202 block and one
 * dated block per entry. `Text.SetText` is called inside the loop upstream (`:76`), so the
 * pane repaints per entry; the port keeps that order rather than hoisting the call.
 *
 * @param {object} window the GUIJRNL:2 window
 * @param {object} svc the GUI-script facade
 */
export function updateJournalWindow(window, svc) {
	// :51–52 — the title is composed, not a bare SetText(strref): yellow chapter name.
	const title = window.getControl(5);
	title?.setText(`[color=FFFF00]${svc.getString(16202 + chapter)}[/color]`);

	const text = window.getControl(1);
	// :56–57 — single-argument SetFlags is OP_SET, so AUTOSCROLL replaces the authored flags.
	text?.setFlags(TextAreaFlags.AutoScroll, BitOp.SET);
	text?.clearText();

	let journalText = "";
	const size = svc.GetJournalSize?.(chapter) ?? 0;
	for (let i = 0; i < size; i++) {
		const je = svc.GetJournalEntry?.(chapter, i);
		if (!je) continue; // :63

		// :66–73 — the game clock is 4500 ticks to the hour, 24 hours to the day, and the
		// year rolls at 365 days from the YEARS seed. The arithmetic (and its Python
		// semantics) lives in `getGameTime`, so the stamp is pinned directly.
		const stamp = getGameTime(je.GameTime, startTime, startYear);
		svc.SetToken?.("GAMEDAY", stamp.GAMEDAY); // :70 — IWD2's spelling; bg2 uses GAMEDAYS
		svc.SetToken?.("HOUR", stamp.HOUR);
		svc.setVar?.("DAYANDMONTH", stamp.DAYANDMONTH);
		svc.SetToken?.("YEAR", stamp.YEAR);

		// :74–75 — the date line (15980 with the tokens above), then the entry text.
		journalText += `[color=FFFF00]${svc.getString(15980)}[/color]\n`;
		journalText += `${svc.getString(je.Text)}\n\n`;
		text?.setText(journalText); // :76 — inside the loop, as upstream indents it
	}
}

/**
 * JournalPrevSectionPress (iwd2/GUIJRNL.py:83–90): one chapter back, never below zero.
 *
 * @param {object} svc the GUI-script facade
 */
export function journalPrevSectionPress(svc) {
	if (chapter > 0) {
		chapter -= 1;
		if (journalWindow) updateJournalWindow(journalWindow, svc);
		else Log(LogLevel.WARNING, "iwd2/GUIJRNL", "JournalPrevSectionPress: no journal window");
	}
}

/**
 * JournalNextSectionPress (iwd2/GUIJRNL.py:92–99): one chapter forward, never past the
 * current chapter (`GemRB.GetGameVar("chapter")` — the commented-out `GetJournalSize`
 * check above it in upstream is dead code and stays dead here).
 *
 * @param {object} svc the GUI-script facade
 */
export function journalNextSectionPress(svc) {
	const last = Number(svc.GetGameVar?.("chapter") ?? 0);
	if (chapter < last) {
		chapter += 1;
		if (journalWindow) updateJournalWindow(journalWindow, svc);
		else Log(LogLevel.WARNING, "iwd2/GUIJRNL", "JournalNextSectionPress: no journal window");
	}
}

/** ToggleJournalWindow (iwd2/GUIJRNL.py:78) — top window 2, pausing. */
export function toggleJournalWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIJRNL",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initJournalWindow(window, svc),
		null,
		true,
	)(button);
}

/** OpenJournalWindow (iwd2/GUIJRNL.py:79) — open once, pausing. */
export function openJournalWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIJRNL",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initJournalWindow(window, svc),
		null,
		true,
	)(button);
}
