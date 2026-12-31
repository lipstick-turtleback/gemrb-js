// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/TextScreen.py — the inter-chapter text screen
// (GUICHAP): pause + ambient mute, chapter/table lookup, the scrolling chapter
// text, the caption, replay/done buttons and the game reactivation path.
//
// Port seam (decision r1045): the module's `GemRB.*` calls arrive through `svc`:
//   loadWindow(id, pack, pos)        GemRB.LoadWindow
//   getView(group, id?)              GemRB.GetView
//   loadTable(name, silent), hasResource(name, type, silent)
//   getString(strref[, flags])       GemRB.GetString
//   getVar(name) / setVar(n, v)      GemRB.GetVar/SetVar (GUI dictionary)
//   getGameString(id)                GemRB.GetGameString (STR_TEXTSCREEN = 2)
//   getGameVar(name)                 GemRB.GetGameVar
//   gameGetReputation()              GemRB.GameGetReputation
//   gamePause(mode, flags), displayString(ref, color), hardEndPL, loadMusicPL,
//   playSound, updateVolume, setNextScript
//   getImage(ref)                    SpriteFromPy's ImageMgr lookup (GUIScript.cpp:2258-2264)
//   gs                               GUIScript facade (the chapter-text binding)
// plus the GameCheck booleans isGemRBDemo / isIWD1 / isIWD2 / isBG1OrEE /
// isBG2OrEE. Strings are resolved through getString; the sound/speech flags 14
// upstream passes are a host concern (sounds are skipped per the boot plan).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color, ColorRed } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE } from "../core/GUI/TextArea.js";
import { ViewFlags } from "../core/GUI/View.js";
import { ModalShadow, WindowAction } from "../core/GUI/Window.js";
import {
	spriteFromPy,
	textAreaSetChapterText,
	viewSetBackground,
} from "../plugins/GUIScript/GUIScript.js";
import { closeTopWindow } from "./GUICommonWindows.js";
import { CHAN_GUI, playSound, SND_SPEECH } from "./GUIRECCommon.js";

/** GUIDefines.py:71 ColorWhitish; :311–312 STR_TEXTSCREEN; :217 MODAL shadow. */
const ColorWhitish = new Color(215, 215, 215, 255);
const STR_TEXTSCREEN = 2;
const RES_2DA = "2DA";
/** ie_sounds.py:64 — GEM_SND_VOL_AMBIENTS, the updateVolume mask (:113). The
 * PlaySound channel and speech flag this file used to copy live in their one
 * home, GUIRECCommon (ie_sounds.py:34/58), because a private copy is how
 * W19-S6-02's call sites lost `SND_SPEECH`. */
const GEM_SND_VOL_AMBIENTS = 2;

let textScreen = null;
let textAreaControl = null;
let row = 1;
let tableName = null;
/** ToggleAmbients' saved ambient volume (TextScreen.py:157). */
let ambientVolume = 0;

function getView(group, id = 0, svc = null) {
	return getScriptingView(group, id) ?? svc?.getView?.(group, id) ?? null;
}

/** Table.GetValue with the default (-1) type: a decimal cell reads as a number,
 * anything else stays a string (GUIScript.cpp:622–674). */
function tableValue(table, r, c) {
	const raw = table?.queryField?.(r, c);
	if (raw === undefined || raw === null) return "";
	const text = String(raw);
	return /^-?\d+$/.test(text) ? Number(text) : text;
}

function loadTable(svc, name, silent = false) {
	const table = svc.loadTable?.(name, silent) ?? null;
	if (table) return table;
	const gameData = svc.gameData ?? svc.gs?.gameData ?? null;
	if (!gameData) {
		Log(LogLevel.ERROR, "TextScreen", "no table loader for {}", name);
		return null;
	}
	return gameData.loadTable?.(name, silent) ?? null;
}

/** Control SetText with a StrRef (GUIScript.cpp:1330–1355 resolves the string). */
function setTextRef(control, ref, svc) {
	if (!control) return;
	const text = typeof ref === "number" ? (svc.getString?.(ref) ?? "") : String(ref ?? "");
	control.setText(text);
}

/** FindTextRow (TextScreen.py:18–28) — the DEFAULT row unless it flags -1, then
 * the reputation-based row. */
export function findTextRow(svc, table) {
	if (!table) {
		Log(LogLevel.ERROR, "TextScreen", "FindTextRow: no table");
		return row;
	}
	row = table.getRowIndex("DEFAULT");
	if (tableValue(table, row, 1) === -1) {
		// GUIScript.cpp:4815–4820 — GameGetReputation is the binding (party value ×10).
		const reputation = svc.gameGetReputation?.() ?? 0;
		row = table.getRowIndex(reputation >= 100 ? "GOOD_REPUTATION" : "BAD_REPUTATION");
	}
	return row;
}

/** ToggleAmbients (TextScreen.py:158–167) — mute/unmute the ambient channel and
 * let the volume manager re-apply it. */
export function toggleAmbients(svc, state) {
	if (state) {
		svc.setVar?.("Volume Ambients", ambientVolume);
	} else {
		ambientVolume = svc.getVar?.("Volume Ambients") ?? 0;
		svc.setVar?.("Volume Ambients", 0);
	}
	svc.updateVolume?.(GEM_SND_VOL_AMBIENTS);
}

/** StartTextScreen (TextScreen.py:30–154). */
export function startTextScreen(svc) {
	// for easier development
	if (svc.isGemRBDemo && svc.getVar?.("SkipIntroVideos") && !svc.GetGameVar?.("completed")) {
		svc.gamePause?.(0, 3);
		return;
	}

	svc.gamePause?.(1, 3);
	toggleAmbients(svc, 0);

	let id = -1;
	let musicName = "*";
	let message = 17556; // default: Paused for chapter text
	tableName = svc.getGameString?.(STR_TEXTSCREEN) ?? "";

	// iwd2/bg2 has no separate music
	if (svc.isIWD1) {
		musicName = tableName === "" ? "chap0" : "chap1";
		tableName = "chapters";
	} else if (svc.isIWD2) {
		tableName = "chapters";
	} else if (svc.isGemRBDemo) {
		// TODO: upstream also sets MusicName
		tableName = "chapters";
		message = "*";
	}

	if (tableName === "") {
		endTextScreen(svc);
		return;
	}

	if (svc.hasResource?.("textscrn", RES_2DA, true)) {
		const textTable = loadTable(svc, "textscrn", true);
		if (textTable) {
			const txtRow = textTable.getRowIndex(tableName);
			if (txtRow !== -1) {
				id = tableValue(textTable, txtRow, 0);
				musicName = tableValue(textTable, txtRow, 1);
				message = tableValue(textTable, txtRow, 2);
			}
		}
	}

	if (message !== "*") svc.displayString?.(message, ColorRed);

	const table = loadTable(svc, tableName);
	if (!table) {
		Log(LogLevel.ERROR, "TextScreen", "chapter table {} not found", tableName);
		return;
	}

	let loadPic = "";
	let chapter = 0;
	if (svc.isBG2OrEE) {
		loadPic = String(tableValue(table, -1, -1));
		if (loadPic.startsWith("*")) {
			// BG2 epilogues
			id = 63;
			loadPic = loadPic.replaceAll("*", "");
		} else {
			id = 62;
		}
	} else if (id === -1) {
		// default: try to determine ID from the current chapter
		id = (svc.GetGameVar?.("CHAPTER") ?? 0) & 0x7fffffff;
		chapter = id + 1;
	}

	// Textscreen should always stop currently playing music before starting
	// to play any chapter music.
	svc.hardEndPL?.();

	if (musicName !== "*") svc.loadMusicPL?.(`${musicName}.mus`);

	textScreen = svc.loadWindow(id, "GUICHAP");
	if (!textScreen) {
		Log(LogLevel.ERROR, "TextScreen", "GUICHAP window {} not found", id);
		return;
	}
	textScreen.setEventHandler(WindowAction.Closed, () => {
		textScreen = null;
		reactivateGame(svc);
	});

	textAreaControl = textScreen.getControl(2);
	if (textAreaControl) {
		textAreaControl.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
		textAreaControl.setColor(ColorWhitish, COLOR_TYPE.INITIALS);
	} else {
		Log(LogLevel.ERROR, "TextScreen", "GUICHAP has no text area (control 2)");
	}

	const gameWin = getView("GAMEWIN", 0, svc);
	if (gameWin) gameWin.setDisabled(true);
	else Log(LogLevel.WARNING, "TextScreen", "no GAMEWIN to disable");

	if (svc.isBG1OrEE) {
		// these suckers couldn't use a fixed row
		findTextRow(svc, table);
	} else if (svc.isBG2OrEE) {
		findTextRow(svc, table);
		// TextScreen.py:110–112 — LoadPic = None, and `None != ""` is true, so the
		// block still runs and clears the authored background/picture.
		let loadPicNone = false;
		if (loadPic === "NONE") {
			// (at least) tutu tries to load a nonexisting image
			loadPicNone = true;
			loadPic = "";
		}
		if (loadPic !== "" || loadPicNone) {
			if (id === 63) {
				// only for BG2 epilogue windows
				// TextScreen.py:116 — PicButton.SetPicture(LoadPic): the binding runs the
				// argument through SpriteFromPy (GUIScript.cpp:3386), so a MOS resref is the
				// picture; `None` clears it (`:3381–3383`).
				const picButton = textScreen.getControl(4);
				const sprite = loadPicNone ? null : spriteFromPy(svc, loadPic);
				if (picButton) {
					picButton.setPicture(sprite);
					picButton.setState(ButtonState.LOCKED);
				}
			} else {
				// TextScreen.py:119 — TextScreen.SetBackground(LoadPic) with `None` when the
				// table said NONE: GemRB_View_SetBackground clears on Py_None (`:2252–2253`)
				// and otherwise loads the resref through SpriteFromPy (`:2257–2263`).
				viewSetBackground(textScreen, loadPicNone ? null : loadPic, svc);
			}
		}
	} else {
		// Port deviation (owner directive 2026-12-30, rule 25): IWD:EE keeps its chapter
		// text in one table per chapter — `chptxt1.2da` is a single `DEFAULT` row whose two
		// columns are the caption strref and the narration ("Chapter One", "Fighting their
		// way through the goblin-infested valley…") — and the area script names the table
		// (`AR2100.BCS` issues `TextScreen("chptxt1",1)` on entering Kuldahar). The chapter
		// therefore picks the *table*, not a row: upstream's `Row = Chapter`
		// (TextScreen.py:126) reads row 2 of a one-row table and draws an empty plaque over
		// the game's message window. Reading the DEFAULT row is what the data says; a table
		// without one keeps upstream's row.
		const defaults = table.getRowIndex?.("DEFAULT") ?? -1;
		row = defaults >= 0 ? defaults : chapter;
	}

	// caption
	const value = tableValue(table, row, 0);
	// Port deviation (owner directive 2026-12-30, rule 25): `0x10000000` is the caption label of
	// BG2's GUICHAP; IWD:EE's chapter windows carry no such label — their plaque is control 4, a
	// 690×70 button at (174,29) whose own text is empty (`GUICHAP 1` of the shipped CHU). The
	// caption goes there when the label is absent, which is the only place the game draws it.
	const label = textScreen.getControl(0x10000000) ?? textScreen.getControl(4);
	// don't display the fake -1 string (No caption in toscst.2da)
	if (label && value !== "NONE" && typeof value === "number" && value > 0) {
		setTextRef(label, value, svc);
	}

	// done
	const doneButton = textScreen.getControl(0);
	if (doneButton) {
		setTextRef(doneButton, svc.isGemRBDemo ? 84 : 11973, svc);
		doneButton.setAction(ControlAction.Click, () => endTextScreen(svc));
		// MakeDefault (GUIClasses.py:346–347) = SetHotKey(GEM_RETURN)
		doneButton.makeDefault(); // :137
	} else {
		Log(LogLevel.ERROR, "TextScreen", "GUICHAP has no done button (control 0)");
	}

	// replay
	const replayButton = textScreen.getControl(3);
	if (replayButton) {
		setTextRef(replayButton, svc.isGemRBDemo ? 85 : 16510, svc);
		replayButton.setAction(ControlAction.Click, () => replayTextScreen(svc));
	} else {
		Log(LogLevel.WARNING, "TextScreen", "GUICHAP has no replay button (control 3)");
	}

	// if this was opened from somewhere other than game control close that window
	closeTopWindow(svc);

	textScreen.displayModal(ModalShadow.None);

	replayTextScreen(svc);
}

/** EndTextScreen (TextScreen.py:169–176). */
export function endTextScreen(svc) {
	if (textScreen) {
		textScreen.close();
		svc.hardEndPL?.();
		// :175 — `GemRB.PlaySound(None, CHAN_GUI, 0, 0, SND_SPEECH)`, all five
		// arguments through the one home (GUIRECCommon.playSound).
		playSound(svc, null, CHAN_GUI, 0, 0, SND_SPEECH);
	}
	reactivateGame(svc);
}

/** Whether a text screen holds the game (LOADPAUSE-1). */
export const isTextScreenOpen = () => Boolean(textScreen);

/** ReactivateGame (TextScreen.py:178–186). */
export function reactivateGame(svc) {
	const gameWin = getView("GAMEWIN", 0, svc);
	if (gameWin) gameWin.setDisabled(false);
	toggleAmbients(svc, 1);
	svc.gamePause?.(0, 3);

	if (tableName === "25ecred") svc.setNextScript?.("QuitGame");
}

/** ReplayTextScreen (TextScreen.py:188–209) — the chapter text as scrolling
 * TextArea content, optionally split into paragraphs. */
export function replayTextScreen(svc) {
	// :191 — the same five-argument stop-the-chapter-speech call.
	playSound(svc, null, CHAN_GUI, 0, 0, SND_SPEECH);

	const table = loadTable(svc, tableName);
	if (!table) {
		Log(LogLevel.ERROR, "TextScreen", "ReplayTextScreen: table {} missing", tableName);
		return;
	}
	let count = table.getColumnCount(row);

	// hack for messy chapters.2da in IWD
	// note: iwd doesn't use TextScreen, only IncrementChapter
	if (svc.isIWD1 || svc.isIWD2) count = 2;

	let text = "";
	for (let i = 1; i < count; i++) {
		// flag value of 14 = IE_STR_SOUND|IE_STR_SPEECH/GEM_SND_SPEECH|GEM_SND_QUEUE
		if (!svc.isGemRBDemo) text += "\n\n";
		const strref = tableValue(table, row, i);
		text += svc.getString?.(strref, 14) ?? "";
	}

	if (!textAreaControl) {
		Log(LogLevel.ERROR, "TextScreen", "ReplayTextScreen: no text area");
		return;
	}
	textAreaSetChapterText(svc.gs ?? svc, textAreaControl, text);
}

/** Test hook: the module globals (TextScreen.py:13–16). */
export function textScreenState() {
	return { textScreen, textAreaControl, row, tableName, ambientVolume };
}
