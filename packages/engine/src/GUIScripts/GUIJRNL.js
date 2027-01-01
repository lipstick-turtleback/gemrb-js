// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/GUIJRNL.py — the journal/diary window (chapter
// paging, section radios, date/name sorting, and the stripped-down user-note
// editor). Ported against the faithful GUI stack: the window arrives from
// CHUImporter/WindowManager.loadWindow and every control is the engine's own
// view class.
//
// Port seam: the script takes a `svc` object instead of the GemRB module:
//   gameData.loadTable(ref)        GemRB.LoadTable
//   getString(ref)                 GemRB.GetString
//   getGameVar(name)               GemRB.GetGameVar (GLOBAL variables)
//   getGameTime()                  GemRB.GetGameTime
//   getJournalSize / getJournalEntry / setJournalEntry   GemRB counterparts
//   getVar(name) / setVar(name,v)  GemRB.GetVar/SetVar (GUI dictionary)
//   setToken(name, value)          GemRB.SetToken
//   getFont(ref)                   Interface::GetFont (CreateView "NORMAL")
//   getView(group, id?)            GemRB.GetView
//   loadWindow(id, pack)           GemRB.LoadWindow
//   hasResource(ref, type)         GemRB.HasResource for GameCheck.IsTOB

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags } from "../core/GUI/Button.js";
import { ControlAction, ControlType } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { LabelFlags } from "../core/GUI/Label.js";
import { COLOR_TYPE, TextAreaFlags } from "../core/GUI/TextArea.js";
import { ViewFlags } from "../core/GUI/View.js";
import { ModalShadow, WindowAction } from "../core/GUI/Window.js";
import { corrects, gameProfile, textRef } from "../games/index.js";
import { placePage } from "./ChuMeasures.js";
import { isTOB } from "./GameCheck.js";
import { createView, deleteControl, replaceSubview, ViewType } from "./GUIClasses.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";

/** core->Time.defaultTicksPerSec (Interface.h): a journal entry is stamped in ticks. */
const TICKS_PER_SECOND = 15;
// GUIJRNL.py:15–20 — module state, exactly like the Python globals.

let section = 1; // Quests
let chapter = 0;
let order = 0;
let startTime = 0;
let startYear = 0;

// GUIDefines.py:71,73,74 — ColorWhitish, ColorBlack, ColorBlackish.
const COLOR_WHITISH = new Color(215, 215, 215, 255);
const COLOR_BLACK = new Color(0, 0, 0, 255);
const COLOR_BLACKISH = new Color(33, 44, 44, 205);
// GUIJRNL.py:153 — the editor's background tint.
const EDIT_BACKGROUND = new Color(0xf0, 0xb0, 0x80, 255);

/** GetView (GemRB.GetView) — the scripting alias first, then the host's named
 * view seam for hand-built HUD windows. */
function getView(group, id = 0, svc = null) {
	return getScriptingView(group, id) ?? svc?.getView?.(group, id) ?? null;
}

/** Control SetText with a StrRef (GUIScript.cpp:1330–1355 resolves it through
 * core->GetString): the port resolves through svc.getString. */
function setTextRef(control, ref, svc) {
	if (!control) return;
	control.setText(ref === null ? "" : svc.getString(ref));
}

/** Control_SetColor's dispatch (GUIScript.cpp:1225–1248): a label takes the
 * color pair + UseColor; a text area takes the COLOR_TYPE slot. */
function setControlColor(control, color, index = COLOR_TYPE.NORMAL) {
	if (!control) return;
	if (control.ControlType === ControlType.LABEL) {
		control.setColors(color, COLOR_BLACK);
		control.setFlags(LabelFlags.UseColor, BitOp.OR);
	} else if (control.ControlType === ControlType.TEXTAREA) {
		control.setColor(color, index);
	} else {
		Log(
			LogLevel.WARNING,
			"GUIJRNL",
			"SetColor on unsupported control type {}",
			control.ControlType,
		);
	}
}

/** GetGameTime (GUIJRNL.py:107–116) — the date string the journal prints: the
 * YEARS table seed plus the elapsed days, published as tokens for the 15980
 * format string. */
export function getGameTime(time, svc) {
	// Python's `//` floors and its `%` is non-negative for a positive divisor, while `int(hours/24)`
	// and `int(days/365)` truncate: a GameTime whose signed projection is negative (0x80000000…,
	// GUIScript.cpp:5073–5075) printed a negative HOUR and day-and-month (JRN30-1).
	const hours = Math.floor(time / 4500);
	const days = Math.trunc(hours / 24);
	const year = String(startYear + Math.trunc(days / 365));
	const dayandmonth = Math.trunc(startTime + (((days % 365) + 365) % 365));
	svc.SetToken?.("GAMEDAYS", String(days)); // Other IE games use "GAMEDAY"
	svc.SetToken?.("HOUR", String(((hours % 24) + 24) % 24));
	svc.setVar?.("DAYANDMONTH", dayandmonth);
	svc.SetToken?.("YEAR", year);
	return svc.getString(15980);
}

/** InitJournalWindow (GUIJRNL.py:24–85). `journalWindow` is the CHU window
 * GUIJRNL:2 loaded by the top-window loader. */
export function initJournalWindow(journalWindow, svc) {
	placePage(journalWindow, svc, "journal");
	viewAddAlias(journalWindow, "WIN_JRNL", 0, false);

	const years = svc.gameData?.loadTable?.("YEARS") ?? null;
	// GUIJRNL.py:30–31 — the seed date, STARTTIME pre-divided by the 4500-tick hour. Python's
	// `//` **floors**: JRN30-1 moved `hours` to it and round 36 the iwd2 copy of this very line,
	// so the bg2 seed was the family's last `Math.trunc` (RV59-3, r2153).
	startTime = Math.floor((years?.queryFieldSigned?.("STARTTIME", "VALUE") ?? 0) / 4500);
	startYear = years?.queryFieldSigned?.("STARTYEAR", "VALUE") ?? 0;

	// GUIJRNL.py:34–41 — scope the chapter shortcuts to this window so
	// an arrow key can move the caret in the note editor above it.
	const prev = journalWindow.getControl(3);
	prev?.setAction(ControlAction.Click, () => prevChapterPress(svc));
	prev?.setHotKey(GEM_KEY.LEFT);
	const next = journalWindow.getControl(4);
	next?.setAction(ControlAction.Click, () => nextChapterPress(svc));
	next?.setHotKey(GEM_KEY.RIGHT);

	const update = () => updateLogWindow(journalWindow, svc);

	// GUIJRNL.py:15–16,46 — the module global `Section` (initialised to 1 = Quests) is
	// written back with `GemRB.SetVar("Section", Section)` **before** the radios are
	// bound; each bind's UpdateStateForVar then selects the matching radio. The port
	// restored it after the loop, which let the last bind win (r1702 H2).
	// Section radio buttons (GUIJRNL.py:48–74): Quests completed 7/2, Journal
	// 8/4, User 9/0, Quests 6/1 — each bound to the "Section" dict variable.
	for (const [id, value, ref] of [
		[7, 2, textRef(svc, 45486)],
		[8, 4, 15333],
		[9, 0, textRef(svc, 45487)],
		[6, 1, textRef(svc, 45485)],
	]) {
		const button = journalWindow.getControl(id);
		if (!button) {
			Log(LogLevel.ERROR, "GUIJRNL", "InitJournalWindow: missing section radio {}", id);
			continue;
		}
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.bindDictVariable("Section", value);
		setTextRef(button, ref, svc);
		button.setAction(ControlAction.Click, update);
	}
	// GUIJRNL.py:46 — `GemRB.SetVar("Section", Section)` writes the module global back.
	// `Section = 1` (:15–16) runs once, at import; UpdateLogWindow (:180–185) then rewrites
	// the global from the variable each refresh, so a reopen restores the last section
	// (LANEA-F3, r2182: the old "always Quests" deviation note was wrong). Upstream writes
	// before the four binds pick their radio; the port writes after them and redraws the
	// group, which selects the same radio.
	svc.setVar?.("Section", section);
	journalWindow.redrawControls("Section");

	// Order toggle (GUIJRNL.py:77–79).
	const orderButton = journalWindow.getControl(10);
	setTextRef(orderButton, textRef(svc, 4627), svc);
	orderButton?.setAction(ControlAction.Click, () => toggleOrderWindow(svc));

	chapter = svc.GetGameVar?.("chapter") ?? 0;
	if (chapter > 65535) chapter = 0;

	updateLogWindow(journalWindow, svc);
}

/** ToggleOrderWindow (GUIJRNL.py:87–98) — flip date/name sorting. */
export function toggleOrderWindow(svc) {
	const journalWindow = getView("WIN_JRNL", 0, svc);
	const button = journalWindow?.getControl(10) ?? null;
	if (order) {
		order = 0;
		setTextRef(button, textRef(svc, 4627), svc);
	} else {
		order = 1;
		setTextRef(button, textRef(svc, 4628), svc);
	}
	updateLogWindow(null, svc);
}

/** SortByName (GUIJRNL.py:100–102) — first line of the entry text. */
function sortByName(je, svc) {
	return svc.getString(je.Text).split("\n", 1)[0];
}

/** Would the texts of these two centred labels stand on each other? */
export const sameLine = (a, b) =>
	a.intersectsRegion(b) && Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < 10;

/** UpdateLogWindow (GUIJRNL.py:179–251) — refresh the chapter label, list and
 * sort/add button for the current Section. */
export function updateLogWindow(journalWindow, svc) {
	let win = journalWindow;
	if (!win) {
		win = getView("WIN_JRNL", 0, svc);
		if (!win) {
			Log(LogLevel.ERROR, "GUIJRNL", "UpdateLogWindow: WIN_JRNL is not open");
			return;
		}
	}

	section = svc.getVar?.("Section") ?? 0;
	svc.SetToken?.("CurrentChapter", String(chapter));

	const chapterLabel = win.getControl(5);
	// IWD:EE has a text area here, which starts at its top left corner; the others have a label (CHAPTERMID-1).
	if (chapterLabel?.font && "textContainer" in chapterLabel)
		chapterLabel.style = { middle: { font: chapterLabel.font, margin: 0 } };
	// Port deviation (rule 25; PROLOGUE-1): upstream says "Chapter 0" in the games whose story begins with a prologue.
	const { prologue } = gameProfile(svc);
	setTextRef(chapterLabel, chapter === 0 && prologue ? prologue : 15873, svc);
	// GUIJRNL.py:190 — the "needed to prevent scrollbar appearing" flag.
	chapterLabel?.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	setControlColor(chapterLabel, COLOR_WHITISH, COLOR_TYPE.INITIALS);

	const text = win.getControl(1);
	win.setEventProxy(text);
	// GUIJRNL.py:196 — single-argument SetFlags is OP_SET, so AUTOSCROLL replaces
	// the authored flags.
	text?.setFlags(TextAreaFlags.AutoScroll, BitOp.SET);

	text?.setAction(ControlAction.CustomAction, null);
	text?.clearSelectOptions();
	text?.clearText();
	const entryList = [];
	const size = svc.GetJournalSize?.(chapter, section) ?? 0;
	for (let i = 0; i < size; i++) {
		const je = svc.GetJournalEntry?.(chapter, i, section);
		if (je) entryList.push(je);
	}

	const sortLabel = win.getControl(0x1000000a);
	if (order) {
		setTextRef(sortLabel, textRef(svc, 45228), svc);
		entryList.sort((a, b) => {
			const an = sortByName(a, svc);
			const bn = sortByName(b, svc);
			return an < bn ? -1 : an > bn ? 1 : 0;
		});
	} else {
		setTextRef(sortLabel, textRef(svc, 45202), svc);
		entryList.sort((a, b) => a.GameTime - b.GameTime);
	}

	const actionButton = win.getControl(10);
	if (section === 0) {
		sortLabel?.setText("");
		// "Add" instead of sorting.
		setTextRef(actionButton, textRef(svc, 45488), svc);
		actionButton?.setAction(ControlAction.Click, () => addUserEntry(svc));
	} else {
		setTextRef(actionButton, textRef(svc, 4627), svc);
		actionButton?.setAction(ControlAction.Click, () => toggleOrderWindow(svc));
	}

	// The Enhanced Editions' files put both captions on the same line (BG2:EE in the same rectangle, BG1:EE a
	// few pixels apart). GUIJRNL.py:188–191, 208–224 writes both, which overprints the chapter. Keep the
	// chapter there and expose the sort caption on its own button.
	if (sortLabel && chapterLabel && sameLine(chapterLabel.frame, sortLabel.frame)) {
		sortLabel.setVisible(false);
		actionButton?.setTooltip(sortLabel.queryText());
	}

	// GUIJRNL.py:229–244 — one loop, with the user-notes branch inside it. The port used to
	// install a TextArea option list for Section 0 and return, so the "User" page of the
	// journal rendered EMPTY where upstream prints every note under its date (r2210,
	// R20-TEST-05). Upstream's "too annoying to implement" note (:218–220) is about
	// click-to-edit, not about drawing the page.
	const color = section === 4 ? "003d00" : "800000";
	for (const je of entryList) {
		const entryTime = getGameTime(je.GameTime, svc);
		if (section === 0) {
			// User notes use the date as the title and the note itself as the body (:233–236).
			text?.appendText(
				`\n[color=003d00]${entryTime}[/color]\n${svc.getString(je.Text).trimEnd()}\n`,
			);
			continue;
		}
		const lines = svc.getString(je.Text).split(/\n(.*)/s);
		const journalTitle = `\n[color=${color}]${lines[0]}[/color]\n${entryTime}`;
		// A BG1-style entry without a title line break prints no body (:240–244).
		const journalText = lines.length === 1 ? "" : `\n${lines[1].trimEnd()}\n`;
		text?.appendText(journalTitle + journalText);
	}
}

/** SaveEntry (GUIJRNL.py:118–122) — commit the editor text as a journal entry
 * in the current section/chapter, then refresh the list. */
export function saveEntry(window, text, svc) {
	if (text) svc.SetJournalEntry?.(text, section, chapter, textRef(svc, 61434));
	window.close();
	updateLogWindow(null, svc);
}

/** DeleteEntry (GUIJRNL.py:124–142) — confirm by StrRef for a saved note.
 * Present the confirmation over the editor so Cancel can resume editing. */
export function deleteEntry(window, svc, entry = null) {
	if (entry && entry.Text >>> 0 === ieStrRef.INVALID) {
		Log(LogLevel.ERROR, "GUIJRNL", "DeleteEntry: saved note has no valid string reference");
		return;
	}
	const confirmWindow = svc.loadWindow?.(8, "GUIJRNL");
	if (!confirmWindow) {
		Log(LogLevel.ERROR, "GUIJRNL", "DeleteEntry: GUIJRNL:8 did not load");
		return;
	}
	const confirmDeleteEntry = () => {
		if (entry) svc.SetJournalEntry(entry.Text, -1, entry.Chapter, 25301);
		confirmWindow.close();
		window.close();
		if (entry) updateLogWindow(null, svc);
	};
	const yes = confirmWindow.getControl(0);
	setTextRef(yes, 11973, svc);
	yes?.setAction(ControlAction.Click, confirmDeleteEntry);
	const no = confirmWindow.getControl(1);
	setTextRef(no, 13727, svc);
	no?.setAction(ControlAction.Click, () => confirmWindow.close());
	setTextRef(confirmWindow.getControl(3), textRef(svc, 57669), svc);
	confirmWindow.displayModal(ModalShadow.Gray);
}

/** AddUserEntry (GUIJRNL.py:144–177) — load the stripped editor, swap the read-
 * only list for an editable area, and show it as a gray modal. */
export function addUserEntry(svc, entry = null) {
	const window = svc.loadWindow?.(9, "GUIJRNL");
	if (!window) {
		Log(LogLevel.ERROR, "GUIJRNL", "AddUserEntry: GUIJRNL:9 did not load");
		return;
	}

	deleteControl(window, 5);
	const text = replaceSubview(window, 0, (newId, frame) => {
		const font = svc.getFont?.("NORMAL") ?? null;
		if (!font) Log(LogLevel.WARNING, "GUIJRNL", "AddUserEntry: NORMAL font unavailable");
		return createView(newId, ViewType.TEXTAREA, frame, svc, { font });
	});
	if (!text) {
		window.close();
		return;
	}
	text.setFlags(TextAreaFlags.Editable, BitOp.OR);
	const originalText = entry ? svc.getString(entry.Text) : "";
	if (entry) text.setText(originalText);
	setControlColor(text, COLOR_BLACKISH, COLOR_TYPE.NORMAL);
	setControlColor(text, EDIT_BACKGROUND, COLOR_TYPE.BACKGROUND);
	window.setFocused(text);
	// WindowManager.cpp:288–295 restores the editor window after a nested
	// modal closes. Resume the equivalent of Text.Focus (GUIJRNL.py:154).
	window.setEventHandler(WindowAction.GainedFocus, () => {
		if (window.focusedView() === text) text.didFocus();
		else window.setFocused(text);
	});
	window.setEventHandler(WindowAction.Closed, () => window.setFocused(null));

	// title: the current date
	const title = window.getControl(0x10000005);
	// Port deviation (rule 25; NOTETIME-1): GUIJRNL.py:158 passes GemRB.GetGameTime(), which is in
	// seconds (GUIScript.cpp:4797), to a function that counts ticks, so day 12 read "Day 0".
	const now = (svc.GetGameTime?.() ?? 0) * TICKS_PER_SECOND;
	if (title) title.setText(getGameTime(entry?.GameTime ?? now, svc));
	else Log(LogLevel.ERROR, "GUIJRNL", "AddUserEntry: editor title control missing");
	// Port deviation (owner directive, rule 25; NOTEDATE-1): the CHU prints this date in the
	// near-black ink of the journal's parchment, but here it stands on the window's dark top bar.
	if (corrects(svc, "NOTEDATE-1"))
		title?.setColors(new Color(206, 206, 206, 255), new Color(0, 0, 0, 255));

	const done = window.getControl(1);
	setTextRef(done, 11973, svc);
	done?.setAction(ControlAction.Click, () => {
		const content = text.queryText();
		if (!entry) {
			saveEntry(window, content, svc);
			return;
		}
		if (content !== originalText && !svc.updateJournalNote?.(entry.Text, entry.Chapter, content)) {
			Log(LogLevel.ERROR, "GUIJRNL", "Could not update journal note {}", entry.Text);
			return;
		}
		window.close();
		updateLogWindow(null, svc);
	});
	const cancel = window.getControl(2);
	setTextRef(cancel, 13727, svc);
	cancel?.setAction(ControlAction.Click, () => window.close());
	// revert
	const revert = window.getControl(3);
	setTextRef(revert, textRef(svc, 2240), svc);
	revert?.setDisabled(!entry);
	revert?.setAction(ControlAction.Click, () => {
		text.setText(originalText);
		window.setFocused(text);
	});
	const del = window.getControl(4);
	setTextRef(del, 13957, svc);
	del?.setAction(ControlAction.Click, () => deleteEntry(window, svc, entry));

	window.displayModal(ModalShadow.Gray);
}

/** PrevChapterPress (GUIJRNL.py:257–267). */
export function prevChapterPress(svc) {
	// Port deviation (rule 25; PROLOGUE-1): upstream stops at chapter 1, so what was written in the prologue was lost.
	const firstChapter = isTOB(svc) || gameProfile(svc).prologue ? 0 : 1;
	if (chapter > firstChapter) {
		chapter -= 1;
		updateLogWindow(null, svc);
	}
}

/** NextChapterPress (GUIJRNL.py:270–276). */
export function nextChapterPress(svc) {
	if (chapter < (svc.GetGameVar?.("chapter") ?? 0)) {
		chapter += 1;
		updateLogWindow(null, svc);
	}
}

/** ToggleJournalWindow (GUIJRNL.py:253) — top window 2, pausing. The pressed
 * option button arrives through the keymap's RunFunction seam (GUIScript.cpp
 * passes it); GUIJRNL.py itself declares none, but CreateTopWinLoader's closure
 * takes it for the OPTBTN pressed state. */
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

/** OpenJournalWindow (GUIJRNL.py:254) — open once, pausing. */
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
