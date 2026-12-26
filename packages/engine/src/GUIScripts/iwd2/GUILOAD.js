// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUILOAD.py — the load-game window (GUILOAD 0).
//
// Five save slots at a time over the `mpsave` directory: the scrollbar holds the window's
// top index, and every scroll redraws the same five rows — screenshot, slot name, game
// date, save date and up to six party portraits — from the `SaveGame` objects
// `GetSaveGames()` returned at load (`:58`). Load and Delete each carry their row in the
// button's own `value` (`SetValue(i)`, `:36`/`:42`), which is why the handlers take the
// sender and read `btn.Value` rather than closing over the index.
//
// Two details the port keeps: the window is *always* `mpsave` (`:23` — IWD2 has no
// campaign selector, so the save directory is fixed before the list is read), and Delete
// asks first in a second window (GUILOAD 1) that only carries the row number into its own
// Delete button (`:174`).
//
// `GetQuickLoadSlot` is the quick-load half of the same file and walks the same list: the
// quick save is `GetSaveID() == 1`, except in the expansions where it is the *second*
// entry (`:127`).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow, WindowFlags } from "../../core/GUI/Window.js";
import { controlSetVarAssoc } from "../../plugins/GUIScript/GUIScript.js";
import { portraitsPerRow } from "../GameCheck.js";
import { setSize } from "../GUIClasses.js";
import { StartLoadScreen } from "./LoadScreen.js";

/**
 * GUILOAD.py:15–18 — the window, the save list and the scrollbar. The module's
 * `TextAreaControl` global (`:16`) is never assigned by upstream, so there is none here.
 */
let loadWindow = null;
let games = [];
let scrollBar = null;
/** GUILOAD.py:164 — the delete confirmation, which only exists while it is up. */
let confirmWindow = null;

/** GUILOAD.py:24, :166 — the two GUILOAD windows. */
const WINDOW_ID = 0;
const CONFIRM_WINDOW_ID = 1;
const WINDOW_PACK = "GUILOAD";
/** GUILOAD.py:26–57 — the authored controls. */
const CANCEL_BUTTON = 22;
const SCROLLBAR = 23;
const FIRST_LOAD_BUTTON = 55;
const FIRST_DELETE_BUTTON = 60;
const FIRST_PREVIEW = 1;
const FIRST_PORTRAIT = 25;
const ROW_COUNT = 5;
/** GUILOAD.py:27–49 — the strrefs of the row buttons. */
const STR_CANCEL = 13727;
const STR_LOAD = 15590;
const STR_DELETE = 13957;
/** GUILOAD.py:170 — the confirmation's question. */
const STR_CONFIRM = 15305;
/** GUILOAD.py:92–99 — the three label blocks, as authored. */
const LABEL_NAME = 0x10000005;
const LABEL_GAME_DATE = 0x1000000a;
const LABEL_SAVE_DATE = 0x1000000f;

/* `min(6, MAX_PARTY_SIZE)` appears four times upstream (`:50–53`, `:101–102`); the stride comes
 * from `portraitsPerRow(svc)` — the GUI dictionary, not a module constant (SVLW56-2). */

/**
 * ScrollBarPress (GUILOAD.py:73–112) — redraw the five rows from the current top index.
 * @param {object} svc the GUI-script facade
 */
export function scrollBarPress(svc) {
	const portraitsPerRowCount = portraitsPerRow(svc);
	const pos = svc.GetVar("TopIndex") || 0; // :70 — GetVar or 0
	for (let i = 0; i < ROW_COUNT; i++) {
		const actPos = pos + i; // :72
		const loadButton = loadWindow?.getControl?.(FIRST_LOAD_BUTTON + i); // :74
		const deleteButton = loadWindow?.getControl?.(FIRST_DELETE_BUTTON + i); // :75
		const previewButton = loadWindow?.getControl?.(FIRST_PREVIEW + i); // :76
		const game = actPos < games.length ? games[actPos] : null; // :77, :103
		if (game) {
			loadButton?.setState?.(ButtonState.ENABLED); // :78
			deleteButton?.setState?.(ButtonState.ENABLED); // :79
			previewButton?.setPicture?.(game.getPreview?.() ?? null); // :80
		} else {
			loadButton?.setState?.(ButtonState.DISABLED); // :85
			deleteButton?.setState?.(ButtonState.DISABLED); // :86
			previewButton?.setPicture?.(null); // :87
		}
		const slotName = game ? (game.getName?.() ?? "") : ""; // :81, :88
		const gameDate = game ? (game.getGameDate?.() ?? "") : ""; // :82, :89
		const saveDate = game ? (game.getDate?.() ?? "") : ""; // :83, :90
		loadWindow?.getControl?.(LABEL_NAME + i)?.setText?.(slotName); // :92–93
		loadWindow?.getControl?.(LABEL_GAME_DATE + i)?.setText?.(gameDate); // :95–96
		loadWindow?.getControl?.(LABEL_SAVE_DATE + i)?.setText?.(saveDate); // :98–99

		for (let j = 0; j < portraitsPerRowCount; j++) {
			const button = loadWindow?.getControl?.(FIRST_PORTRAIT + i * portraitsPerRowCount + j); // :102
			button?.setPicture?.(game ? (game.getPortrait?.(j) ?? null) : null); // :104, :106
		}
	}
}

/**
 * LoadGamePress (GUILOAD.py:117–124) — load the clicked row and enter the game.
 * @param {object} svc the GUI-script facade
 * @param {object} btn the row's Load button (its `value` is the offset within the page)
 */
export function loadGamePress(svc, btn) {
	loadWindow?.close?.(); // :111
	const pos = (svc.GetVar("TopIndex") ?? 0) + (btn?.getValue?.() ?? 0); // :112
	const game = games[pos];
	if (!game) {
		Log(LogLevel.ERROR, "GUILOAD", "LoadGamePress: no save at row {}", pos);
		return;
	}
	StartLoadScreen(svc); // :113
	svc.LoadGame(game); // :114 — loads and enters the savegame
	svc.EnterGame(); // :115
}

/**
 * GetQuickLoadSlot (GUILOAD.py:118–131) — the quick save, which is id 1 except in the
 * expansions, where it is the second entry.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the save game to load, or null
 */
export function getQuickLoadSlot(svc) {
	games = svc.GetSaveGames() ?? []; // :121
	let quickLoadSlot = null; // :122
	let idx = 0; // :123
	for (const game of games) {
		const slotName = game.getSaveID?.(); // :125
		// :126–129 — quick save is 1 … but not necessarily in the expansions
		if (slotName === 1 || (slotName > 1 && idx === 1)) {
			quickLoadSlot = game;
			break;
		}
		idx += 1; // :130
	}
	return quickLoadSlot;
}

/**
 * QuickLoadPressed (GUILOAD.py:133–139) — the quick-load key: load and enter, or nothing.
 * @param {object} svc the GUI-script facade
 */
export function quickLoadPressed(svc) {
	const quickLoadSlot = getQuickLoadSlot(svc); // :134
	if (!quickLoadSlot) return; // :135
	StartLoadScreen(svc); // :136
	svc.LoadGame(quickLoadSlot); // :137
	svc.EnterGame(); // :138
}

/**
 * The scrollbar's upper bound: `max(0, len(Games) - 5)` (`:59`, `:150`).
 */
function lastTopIndex() {
	return Math.max(0, games.length - ROW_COUNT);
}

/**
 * DeleteGameConfirm (GUILOAD.py:141–155) — remove the save, then redraw the page.
 * @param {object} svc the GUI-script facade
 * @param {object} btn the confirmation's Delete button (its `value` is the row offset)
 */
export function deleteGameConfirm(svc, btn) {
	let topIndex = svc.GetVar("TopIndex"); // :144
	const pos = topIndex + (btn?.getValue?.() ?? 0); // :145
	const game = games[pos];
	if (!game) {
		Log(LogLevel.ERROR, "GUILOAD", "DeleteGameConfirm: no save at row {}", pos);
		return;
	}
	svc.DeleteSaveGame(game); // :146
	games.splice(pos, 1); // :147
	if (topIndex > 0) topIndex -= 1; // :148–149
	controlSetVarAssoc(svc.gs ?? svc, scrollBar, "TopIndex", topIndex, 0, lastTopIndex()); // :150
	scrollBarPress(svc); // :151
	confirmWindow?.close?.(); // :152–153
	loadWindow?.focus?.(); // :154
}

/**
 * DeleteGameCancel (GUILOAD.py:157–161) — drop the question.
 * @param {object} svc the GUI-script facade
 */
export function deleteGameCancel(svc) {
	confirmWindow?.close?.(); // :158–159
	loadWindow?.focus?.(); // :160
}

/**
 * DeleteGamePress (GUILOAD.py:163–181) — ask first, in GUILOAD window 1.
 * @param {object} svc the GUI-script facade
 * @param {object} btn the row's Delete button
 */
export function deleteGamePress(svc, btn) {
	confirmWindow = svc.LoadWindow?.(CONFIRM_WINDOW_ID, WINDOW_PACK); // :166
	if (!confirmWindow) {
		Log(
			LogLevel.ERROR,
			"GUILOAD",
			"DeleteGamePress: GUILOAD window {} is unavailable",
			CONFIRM_WINDOW_ID,
		);
		return;
	}
	confirmWindow.setFlags?.(WindowFlags.AlphaChannel, BitOp.OR); // :167

	confirmWindow.getControl?.(0)?.setText?.(svc.GetString(STR_CONFIRM)); // :169–170
	const deleteButton = confirmWindow.getControl?.(1); // :171–174
	deleteButton?.setText?.(svc.GetString(STR_DELETE));
	deleteButton?.setAction?.(ControlAction.Click, () => deleteGameConfirm(svc, deleteButton));
	deleteButton?.setValue?.(btn?.getValue?.() ?? 0);
	const cancelButton = confirmWindow.getControl?.(2); // :175–177
	cancelButton?.setText?.(svc.GetString(STR_CANCEL));
	cancelButton?.setAction?.(ControlAction.Click, () => deleteGameCancel(svc));
	cancelButton?.makeEscape?.(); // :178

	confirmWindow.displayModal?.(ModalShadow.Gray); // :180 — ShowModal(MODAL_SHADOW_GRAY)
}

/**
 * OnLoad (GUILOAD.py:22–68) — build GUILOAD 0 over the `mpsave` directory.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when it could not be built
 */
export function onLoad(svc) {
	const portraitsPerRowCount = portraitsPerRow(svc);
	svc.SetToken("SaveDir", "mpsave"); // :23 — iwd2 is always using 'mpsave'
	loadWindow = svc.LoadWindow?.(WINDOW_ID, WINDOW_PACK); // :24
	if (!loadWindow) {
		Log(LogLevel.ERROR, "GUILOAD", "OnLoad: GUILOAD window 0 is unavailable");
		return null;
	}

	const cancelButton = loadWindow.getControl?.(CANCEL_BUTTON); // :26–29
	cancelButton?.setText?.(svc.GetString(STR_CANCEL));
	cancelButton?.setAction?.(ControlAction.Click, () => loadWindow?.close?.());
	cancelButton?.makeEscape?.();

	for (let i = 0; i < ROW_COUNT; i++) {
		const loadButton = loadWindow.getControl?.(FIRST_LOAD_BUTTON + i); // :32–36
		loadButton?.setText?.(svc.GetString(STR_LOAD));
		loadButton?.setAction?.(ControlAction.Click, () => loadGamePress(svc, loadButton));
		loadButton?.setState?.(ButtonState.DISABLED);
		loadButton?.setValue?.(i);

		const deleteButton = loadWindow.getControl?.(FIRST_DELETE_BUTTON + i); // :38–42
		deleteButton?.setText?.(svc.GetString(STR_DELETE));
		deleteButton?.setAction?.(ControlAction.Click, () => deleteGamePress(svc, deleteButton));
		deleteButton?.setState?.(ButtonState.DISABLED);
		deleteButton?.setValue?.(i);

		// :44–47 — the area preview starts locked and picture-less
		const previewButton = loadWindow.getControl?.(FIRST_PREVIEW + i);
		previewButton?.setState?.(ButtonState.LOCKED);
		previewButton?.setFlags?.(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);

		// :49–54 — six party portraits per row, all locked and 21×21
		for (let j = 0; j < portraitsPerRowCount; j++) {
			const button = loadWindow.getControl?.(FIRST_PORTRAIT + i * portraitsPerRowCount + j);
			button?.setState?.(ButtonState.LOCKED);
			button?.setFlags?.(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
			setSize(button, 21, 21);
		}
	}

	scrollBar = loadWindow.getControl?.(SCROLLBAR); // :56–57
	scrollBar?.setAction?.(ControlAction.ValueChange, () => scrollBarPress(svc));
	games = svc.GetSaveGames() ?? []; // :58
	const topIndex = lastTopIndex(); // :59
	controlSetVarAssoc(svc.gs ?? svc, scrollBar, "TopIndex", topIndex, 0, topIndex); // :61
	scrollBarPress(svc); // :62

	loadWindow.setEventProxy?.(scrollBar); // :64
	loadWindow.focus?.(); // :65
	return loadWindow;
}

/** The module state (GUILOAD.py:15–18, :164), for tests. */
export function getLoadWindow() {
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
export function resetGUILOADState() {
	loadWindow = null;
	games = [];
	scrollBar = null;
	confirmWindow = null;
}
