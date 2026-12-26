// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUILOAD.py — PST's load-game window (GUILOAD 0).
//
// PST does not use the shared `GUILOAD.py` binder: its pack has a completely different
// control layout (cancel 46, load 14–17, delete 18–21, the four area previews 1–4, up to
// four rows of six portraits from 22, scrollbar 13, and the name/date label blocks at
// 0x10000004+i / 0x10000008+i, :24–58). Each row's two buttons carry their row index in
// the GUI dictionary variable `LoadIdx` (`Button.SetVarAssoc("LoadIdx", i)`, :36/:42)
// rather than in the button's own value, so every handler — the confirmation's included —
// recomputes `TopIndex + LoadIdx` from the dictionary (:120, :130).
//
// The page prints only the slot name and the save *file* date (:89, :96): no game date, no
// BG1 chapter prefix. The confirmation is GUILOAD window 1 with three controls (:154–166)
// and the same two strrefs the other games use for delete/cancel.
//
// `svc` seams: loadWindow, getString, getVar, setVar, setToken, getSaveGames, loadGame,
// enterGame, deleteSaveGame, gs (the GUI-script interface the var bindings need).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow, WindowFlags } from "../../core/GUI/Window.js";
import { controlSetVarAssoc } from "../../plugins/GUIScript/GUIScript.js";
import { portraitsPerRow } from "../GameCheck.js";
import { setSaveDir } from "../GUICommon.js";
import { StartLoadScreen } from "./LoadScreen.js";

/**
 * GUILOAD.py:15–18 — the module globals. `TextAreaControl` (`:16`) is initialised to 0
 * upstream and never assigned again, so there is no control here to hold.
 */
let loadWindow = null;
let games = [];
let scrollBar = null;
/** GUILOAD.py:151 — assigned by DeleteGamePress, which every reader runs after. */
let confirmWindow = null;

/** GUILOAD.py:23, :151 — the two GUILOAD windows. */
const WINDOW_ID = 0;
const CONFIRM_WINDOW_ID = 1;
const WINDOW_PACK = "GUILOAD";

/** GUILOAD.py:23–57 — the authored controls of the list page. */
const CANCEL_BUTTON = 46;
const SCROLLBAR = 13;
const FIRST_LOAD_BUTTON = 14;
const FIRST_DELETE_BUTTON = 18;
const FIRST_PREVIEW = 1;
const FIRST_PORTRAIT = 22;
const ROW_COUNT = 4;

/** GUILOAD.py:25, :34, :40, :155, :159, :163 — the five strrefs the two windows print. */
const STR_CANCEL = 4196;
const STR_LOAD = 28648;
const STR_DELETE = 28640;
const STR_CONFIRM = 28639;

/** GUILOAD.py:92–100 — the two label blocks, as authored (0x10000004 / 0x10000008). */
const LABEL_NAME = 0x10000004;
const LABEL_DATE = 0x10000008;

/* `min(6, MAX_PARTY_SIZE)` — the row's portrait stride (:50–51, :107–108) — comes from
 * `portraitsPerRow(svc)`: the GUI dictionary, not a module constant (SVLW56-2). */

/** A control that the pack does not author: logged, then skipped (rule 12). */
function missingControl(id, where) {
	Log(LogLevel.WARNING, "pst/GUILOAD", "{}: GUILOAD has no control {}", where, id);
	return null;
}

/**
 * ScrollBarPress (GUILOAD.py:73–115) — draw the four rows from `TopIndex`: enable the
 * pair only when the row holds a save, print its name and file date, and set the preview
 * and the row's portraits (None for an empty row, which clears the picture).
 * @param {object} svc the GUI-script facade
 */
export function scrollBarPress(svc) {
	if (!loadWindow) {
		Log(LogLevel.ERROR, "pst/GUILOAD", "ScrollBarPress: the load window is not open");
		return;
	}
	const portraitsPerRowCount = portraitsPerRow(svc);
	const pos = svc.getVar?.("TopIndex") || 0; // :75 — GetVar("TopIndex") or 0
	for (let i = 0; i < ROW_COUNT; i++) {
		const actPos = pos + i; // :77
		const game = actPos < games.length ? games[actPos] : null; // :81, :88, :95, :103

		// :79–86 — an empty row disables both of its buttons.
		const loadButton = loadWindow.getControl(FIRST_LOAD_BUTTON + i);
		if (loadButton) loadButton.setState(game ? ButtonState.ENABLED : ButtonState.DISABLED);
		else missingControl(FIRST_LOAD_BUTTON + i, "ScrollBarPress");
		const deleteButton = loadWindow.getControl(FIRST_DELETE_BUTTON + i);
		if (deleteButton) deleteButton.setState(game ? ButtonState.ENABLED : ButtonState.DISABLED);
		else missingControl(FIRST_DELETE_BUTTON + i, "ScrollBarPress");

		// :92–93 and :99–100 — the two label blocks; the date is the SaveGame's own.
		loadWindow.getControl(LABEL_NAME + i)?.setText(game ? game.getName() : "");
		loadWindow.getControl(LABEL_DATE + i)?.setText(game ? game.getDate() : "");

		// :102–106 — the area preview keeps its NO_IMAGE flag, so None clears the picture.
		loadWindow.getControl(FIRST_PREVIEW + i)?.setPicture(game ? game.getPreview() : null);

		// :107–114 — the row's six portraits; upstream skips ids the pack does not author.
		for (let j = 0; j < portraitsPerRowCount; j++) {
			const button = loadWindow.getControl(FIRST_PORTRAIT + i * portraitsPerRowCount + j);
			if (!button) continue; // :109–110
			button.setPicture(game ? game.getPortrait(j) : null);
		}
	}
}

/**
 * LoadGamePress (GUILOAD.py:117–124) — close the page, then start the load screen, load
 * the selected save and enter the game. Both `LoadGame` and `EnterGame` are deferred
 * upstream flags, so the seams queue rather than load synchronously.
 * @param {object} svc the GUI-script facade
 */
export function loadGamePress(svc) {
	if (loadWindow) loadWindow.close(); // :118–119
	const pos = (svc.getVar?.("TopIndex") ?? 0) + (svc.getVar?.("LoadIdx") ?? 0); // :120
	const game = games[pos];
	if (!game) {
		Log(LogLevel.ERROR, "pst/GUILOAD", "LoadGamePress: no save at row {}", pos);
		return;
	}
	StartLoadScreen(svc); // :121 — LoadScreen.StartLoadScreen()
	svc.setupLoadGame?.(game); // :122 — GemRB.LoadGame(Games[Pos])
	svc.enterGame?.(); // :123 — GemRB.EnterGame()
}

/**
 * DeleteGameConfirm (GUILOAD.py:126–140) — remove the row's save, then step the top index
 * back by one and re-bind the scrollbar to the shorter list.
 * @param {object} svc the GUI-script facade
 */
export function deleteGameConfirm(svc) {
	let topIndex = svc.getVar?.("TopIndex") ?? 0; // :129
	const pos = topIndex + (svc.getVar?.("LoadIdx") ?? 0); // :130
	const game = games[pos];
	if (!game) {
		Log(LogLevel.ERROR, "pst/GUILOAD", "DeleteGameConfirm: no save at row {}", pos);
		return;
	}
	svc.deleteSaveGame?.(game); // :131 — GemRB.DeleteSaveGame
	games.splice(pos, 1); // :132 — del Games[Pos]
	if (topIndex > 0) topIndex -= 1; // :133–134
	// :135 — max(0, len(Games) - 4): unlike OnLoad, the range is the real page count.
	controlSetVarAssoc(
		svc.gs ?? svc,
		scrollBar,
		"TopIndex",
		topIndex,
		0,
		Math.max(0, games.length - ROW_COUNT),
	);
	scrollBarPress(svc); // :136
	confirmWindow?.close(); // :137–138
	loadWindow?.focus(); // :139
}

/**
 * DeleteGameCancel (GUILOAD.py:142–146) — drop the question and give the page its focus.
 * @param {object} svc the GUI-script facade
 */
export function deleteGameCancel(svc) {
	confirmWindow?.close(); // :143–144
	loadWindow?.focus(); // :145
}

/**
 * DeleteGamePress (GUILOAD.py:148–167) — ask first, in GUILOAD window 1.
 * @param {object} svc the GUI-script facade
 */
export function deleteGamePress(svc) {
	confirmWindow = svc.loadWindow?.(CONFIRM_WINDOW_ID, WINDOW_PACK); // :151
	if (!confirmWindow) {
		Log(
			LogLevel.ERROR,
			"pst/GUILOAD",
			"DeleteGamePress: GUILOAD window {} is unavailable",
			CONFIRM_WINDOW_ID,
		);
		return;
	}
	confirmWindow.setFlags(WindowFlags.AlphaChannel, BitOp.OR); // :152

	confirmWindow.getControl(0)?.setText(svc.getString(STR_CONFIRM)); // :154–155
	const deleteButton = confirmWindow.getControl(1); // :157–160
	if (deleteButton) {
		deleteButton.setText(svc.getString(STR_DELETE));
		deleteButton.setAction(ControlAction.Click, () => deleteGameConfirm(svc));
		deleteButton.makeDefault();
	} else {
		missingControl(1, "DeleteGamePress");
	}
	const cancelButton = confirmWindow.getControl(2); // :162–165
	if (cancelButton) {
		cancelButton.setText(svc.getString(STR_CANCEL));
		cancelButton.setAction(ControlAction.Click, () => deleteGameCancel(svc));
		cancelButton.makeEscape();
	} else {
		missingControl(2, "DeleteGamePress");
	}

	confirmWindow.displayModal(ModalShadow.Gray); // :166 — ShowModal(MODAL_SHADOW_GRAY)
}

/**
 * OnLoad (GUILOAD.py:22–73) — build GUILOAD window 0: the Escape cancel, the four
 * load/delete rows with their previews and portraits, the scrollbar bound to `TopIndex`,
 * and the first draw.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	const portraitsPerRowCount = portraitsPerRow(svc);
	loadWindow = svc.loadWindow?.(WINDOW_ID, WINDOW_PACK); // :23
	if (!loadWindow) {
		Log(LogLevel.ERROR, "pst/GUILOAD", "OnLoad: GUILOAD window 0 is unavailable");
		return null;
	}

	const cancelButton = loadWindow.getControl(CANCEL_BUTTON); // :24–27
	if (cancelButton) {
		cancelButton.setText(svc.getString(STR_CANCEL));
		cancelButton.setAction(ControlAction.Click, () => loadWindow?.close());
		cancelButton.makeEscape();
	} else {
		missingControl(CANCEL_BUTTON, "OnLoad");
	}

	svc.setVar?.("LoadIdx", 0); // :29

	for (let i = 0; i < ROW_COUNT; i++) {
		// :32–36 — the load row: disabled until a save fills it.
		const loadButton = loadWindow.getControl(FIRST_LOAD_BUTTON + i);
		if (loadButton) {
			loadButton.setText(svc.getString(STR_LOAD));
			loadButton.setAction(ControlAction.Click, () => loadGamePress(svc));
			loadButton.setState(ButtonState.DISABLED);
			controlSetVarAssoc(svc.gs ?? svc, loadButton, "LoadIdx", i);
		} else {
			missingControl(FIRST_LOAD_BUTTON + i, "OnLoad");
		}

		// :38–42 — the delete row, same variable.
		const deleteButton = loadWindow.getControl(FIRST_DELETE_BUTTON + i);
		if (deleteButton) {
			deleteButton.setText(svc.getString(STR_DELETE));
			deleteButton.setAction(ControlAction.Click, () => deleteGamePress(svc));
			deleteButton.setState(ButtonState.DISABLED);
			controlSetVarAssoc(svc.gs ?? svc, deleteButton, "LoadIdx", i);
		} else {
			missingControl(FIRST_DELETE_BUTTON + i, "OnLoad");
		}

		// :44–47 — the area preview: locked, and the picture flag replaces the BAM image.
		const previewButton = loadWindow.getControl(FIRST_PREVIEW + i);
		if (previewButton) {
			previewButton.setState(ButtonState.LOCKED);
			previewButton.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		} else {
			missingControl(FIRST_PREVIEW + i, "OnLoad");
		}

		// :49–55 — four rows of six portraits, all locked and picture-only.
		for (let j = 0; j < portraitsPerRowCount; j++) {
			const button = loadWindow.getControl(FIRST_PORTRAIT + i * portraitsPerRowCount + j);
			if (!button) continue; // :52–53
			button.setState(ButtonState.LOCKED);
			button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		}
	}

	scrollBar = loadWindow.getControl(SCROLLBAR); // :57–58
	if (scrollBar) scrollBar.setAction(ControlAction.ValueChange, () => scrollBarPress(svc));
	else missingControl(SCROLLBAR, "OnLoad");

	setSaveDir(svc); // :59 — GUICommon.SetSaveDir()
	games = svc.getSaveGames?.() ?? []; // :60
	// :61–64 — the page opens on the last full page, or the first
	const topIndex = games.length > 3 ? games.length - 4 : 0;
	svc.setVar?.("TopIndex", topIndex); // :65
	// :66 — the authored maximum is the opening top index, so the bar starts at its end.
	if (scrollBar) controlSetVarAssoc(svc.gs ?? svc, scrollBar, "TopIndex", topIndex, 0, topIndex);
	scrollBarPress(svc); // :67

	loadWindow.setEventProxy(scrollBar); // :69
	loadWindow.focus(); // :70
	return loadWindow;
}

/** The module state (GUILOAD.py:15–18, :151), for tests. */
export function getPstLoadWindow() {
	return loadWindow;
}
export function getGames() {
	return games;
}
export function getScrollBar() {
	return scrollBar;
}
export function getConfirmWindow() {
	return confirmWindow;
}
/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstGUILOADState() {
	loadWindow = null;
	games = [];
	scrollBar = null;
	confirmWindow = null;
}
