// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUISAVE.py — PST's save-game windows (GUISAVE 0, 1, 3).
//
// PST's save page is the load page's twin with one extra, deliberately empty row: the list
// opens on `max(0, len(Games) - 4 + 1)` "one more for the 'new game'" (:79), so the row just
// past the last save is the "Empty" slot that starts a new save (:101–106). Cancel 46, save
// 14–17 (strref 28645), delete 18–21 (28640), previews 1–4, portraits 22+i*6+j,
// scrollbar 13, labels 0x10000004+i / 0x10000008+i (:47–77) — the same frame as
// `pst/GUILOAD.py`, with the row variable named `SaveIdx` instead of `LoadIdx`.
//
// Four shapes that are PST's own and none of the shared file's:
//  - **the page is a toggle**: calling `OpenSaveWindow` with a page up closes it (:33–41, and
//    CancelPress is exactly that call, :180–182);
//  - **the detail window is a toggle too** (`OpenSaveDetailWindow`, :184–192) and its Cancel
//    button is bound to it (:211), which is how "back" works;
//  - **the delete question hides the page instead of shadowing it**:
//    `SaveWindow.SetVisible(False)` then `ConfirmWindow.Focus()` — no `ShowModal` (:158–178);
//  - **CloseSaveWindow re-enters the page to close it** and then either quits to `Start`
//    (`QuitAfterSave`) or hands over to `GUIOPT.OpenOptionsWindow` (:288–296).
//
// `svc` seams: loadWindow, getView, gamePreview, getSaveGames, saveGame, saveGameSlot,
// deleteSaveGame, getVar, setVar, getString, quitGame, setNextScript, gs.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { controlSetVarAssoc } from "../../plugins/GUIScript/GUIScript.js";
import { MAX_PARTY_SIZE } from "../GameCheck.js";
import { openOptionsWindow } from "../GUIOPT.js";

/** GUISAVE.py:16–21 — the module globals (`OptionsWindow` is set and never read again). */
let saveWindow = null;
let saveDetailWindow = null;
let optionsWindow = null;
let games = [];
let scrollBar = null;
let currentPreview = null;
/** GUISAVE.py:144 — the delete question, only declared inside the two delete handlers. */
let confirmWindow = null;

/** GUISAVE.py:43, :162, :194 — the three GUISAVE windows. */
const WINDOW_ID = 0;
const DETAIL_WINDOW_ID = 1;
const CONFIRM_WINDOW_ID = 3;
const WINDOW_PACK = "GUISAVE";

/** GUISAVE.py:47–75 — the authored controls of the list page. */
const CANCEL_BUTTON = 46;
const SCROLLBAR = 13;
const FIRST_SAVE_BUTTON = 14;
const FIRST_DELETE_BUTTON = 18;
const FIRST_PREVIEW = 1;
const FIRST_PORTRAIT = 22;
const ROW_COUNT = 4;
/** GUISAVE.py:71, :120 — the save page always paints six portraits per row. */
const ROW_PORTRAITS = 6;

/** GUISAVE.py:194–240 — the detail window's controls. */
const DETAIL_PREVIEW = 0;
const DETAIL_NAME_EDIT = 1;
const DETAIL_SAVE_BUTTON = 4;
const DETAIL_CANCEL_BUTTON = 5;
const DETAIL_FIRST_PORTRAIT = 6;
const DETAIL_DATE_LABEL = 0x10000002;

/** GUISAVE.py:48, :55, :62, :102, :165, :169, :173, :202, :204, :210 — the strrefs. */
const STR_CANCEL = 4196;
const STR_SAVE = 28645;
const STR_OVERWRITE = 28644;
const STR_DELETE = 28640;
const STR_EMPTY = 28647;
const STR_CONFIRM = 28639;
/** GUISAVE.py:114–118 — the two label blocks, as authored. */
const LABEL_NAME = 0x10000004;
const LABEL_TIME = 0x10000008;

function gsOf(svc) {
	return svc.gs ?? svc;
}

/** A control the pack does not author: logged, then skipped (rule 12). */
function missingControl(id, where) {
	Log(LogLevel.WARNING, "pst/GUISAVE", "{}: GUISAVE has no control {}", where, id);
	return null;
}

/** A strref goes through `getString`; a plain string is the text itself. */
function setTextRef(control, ref, svc) {
	if (!control) return;
	if (ref === null || ref === undefined) control.setText(null);
	else if (typeof ref === "string") control.setText(ref);
	else control.setText(svc.getString?.(ref) ?? String(ref));
}

/**
 * OpenSaveWindow (GUISAVE.py:31–90) — capture the (untinted) preview, then either close the
 * page that is up or build GUISAVE 0 over the save list.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the page, or null when it was closed / cannot be loaded
 */
export function openSaveWindow(svc) {
	// :27–31 — the game window is re-enabled only while the screenshot is taken.
	const gameWin = svc.getView?.("GAMEWIN") ?? null;
	gameWin?.setDisabled(false);
	currentPreview = svc.gamePreview?.() ?? null;
	gameWin?.setDisabled(true);

	if (saveWindow) {
		// :33–41 — a page is already up: "open" means close.
		if (saveDetailWindow) openSaveDetailWindow(svc);
		saveWindow?.close();
		saveWindow = null;
		return null;
	}

	saveWindow = svc.loadWindow?.(WINDOW_ID, WINDOW_PACK); // :43
	if (!saveWindow) {
		Log(LogLevel.ERROR, "pst/GUISAVE", "OpenSaveWindow: GUISAVE window 0 is unavailable");
		return null;
	}
	optionsWindow = svc.getView?.("OPTWIN") ?? null; // :44 — read, never used again

	const cancelButton = saveWindow.getControl(CANCEL_BUTTON); // :47–50
	if (cancelButton) {
		cancelButton.setText(svc.getString(STR_CANCEL));
		cancelButton.setAction(ControlAction.Click, () => cancelPress(svc));
		cancelButton.makeEscape();
	} else {
		missingControl(CANCEL_BUTTON, "OpenSaveWindow");
	}
	svc.setVar?.("SaveIdx", 0); // :51

	for (let i = 0; i < ROW_COUNT; i++) {
		// :53–58 — the save row, disabled until a slot fills it.
		const saveButton = saveWindow.getControl(FIRST_SAVE_BUTTON + i);
		if (saveButton) {
			saveButton.setText(svc.getString(STR_SAVE));
			saveButton.setAction(ControlAction.Click, () => saveGamePress(svc));
			saveButton.setState(ButtonState.DISABLED);
			controlSetVarAssoc(gsOf(svc), saveButton, "SaveIdx", i);
		} else {
			missingControl(FIRST_SAVE_BUTTON + i, "OpenSaveWindow");
		}

		// :60–64 — the delete row, same variable.
		const deleteButton = saveWindow.getControl(FIRST_DELETE_BUTTON + i);
		if (deleteButton) {
			deleteButton.setText(svc.getString(STR_DELETE));
			deleteButton.setAction(ControlAction.Click, () => deleteGamePress(svc));
			deleteButton.setState(ButtonState.DISABLED);
			controlSetVarAssoc(gsOf(svc), deleteButton, "SaveIdx", i);
		} else {
			missingControl(FIRST_DELETE_BUTTON + i, "OpenSaveWindow");
		}

		// :66–68 — the preview is picture-only (PST's save page does not lock it, unlike
		// the load page's GUILOAD.py:44–47).
		const preview = saveWindow.getControl(FIRST_PREVIEW + i);
		if (preview) preview.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		else missingControl(FIRST_PREVIEW + i, "OpenSaveWindow");

		// :70–73 — six portraits per row, picture-only.
		for (let j = 0; j < ROW_PORTRAITS; j++) {
			const button = saveWindow.getControl(FIRST_PORTRAIT + i * ROW_PORTRAITS + j);
			if (button) button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		}
	}

	scrollBar = saveWindow.getControl(SCROLLBAR); // :75–76
	if (scrollBar) scrollBar.setAction(ControlAction.ValueChange, () => scrollBarPress(svc));
	else missingControl(SCROLLBAR, "OpenSaveWindow");
	saveWindow.setEventProxy(scrollBar); // :77

	games = svc.getSaveGames?.() ?? []; // :78
	// :79 — one row past the last save is the "new game" slot.
	const topIndex = Math.max(0, games.length - ROW_COUNT + 1);
	svc.setVar?.("TopIndex", topIndex); // :81
	// :82 — no range arguments: unlike the load page, PST's save bar only gets the value.
	if (scrollBar) controlSetVarAssoc(gsOf(svc), scrollBar, "TopIndex", topIndex);
	scrollBarPress(svc); // :83
	return saveWindow;
}

/**
 * ScrollBarPress (GUISAVE.py:85–125) — draw the four rows: a save, then the one "Empty" row
 * that starts a new save, then blank rows.
 * @param {object} svc the GUI-script facade
 */
export function scrollBarPress(svc) {
	const win = saveWindow;
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUISAVE", "ScrollBarPress: the save page is not open");
		return;
	}
	const pos = svc.getVar?.("TopIndex") || 0; // :88
	for (let i = 0; i < ROW_COUNT; i++) {
		const actPos = pos + i; // :90
		const save = actPos < games.length ? games[actPos] : null;
		const isNewSlot = actPos === games.length; // :101

		const saveButton = win.getControl(FIRST_SAVE_BUTTON + i); // :92
		const deleteButton = win.getControl(FIRST_DELETE_BUTTON + i); // :93
		const preview = win.getControl(FIRST_PREVIEW + i); // :94
		if (save) {
			setTextRef(win.getControl(LABEL_NAME + i), save.getName(), svc); // :96, :114–115
			setTextRef(win.getControl(LABEL_TIME + i), save.getDate(), svc); // :97, :117–118
			saveButton?.setState(ButtonState.ENABLED); // :98
			deleteButton?.setState(ButtonState.ENABLED); // :99
			preview?.setPicture(save.getPreview()); // :100
		} else if (isNewSlot) {
			// :102–106 — the empty slot: named "Empty" (a strref), savable, not deletable.
			setTextRef(win.getControl(LABEL_NAME + i), STR_EMPTY, svc);
			setTextRef(win.getControl(LABEL_TIME + i), "", svc);
			saveButton?.setState(ButtonState.ENABLED);
			deleteButton?.setState(ButtonState.DISABLED);
			preview?.setPicture(null);
		} else {
			// :107–112 — past the new slot: nothing at all.
			setTextRef(win.getControl(LABEL_NAME + i), "", svc);
			setTextRef(win.getControl(LABEL_TIME + i), "", svc);
			saveButton?.setState(ButtonState.DISABLED);
			deleteButton?.setState(ButtonState.DISABLED);
			preview?.setPicture(null);
		}

		// :120–125 — the row's six portraits, blanked for both empty cases.
		for (let j = 0; j < ROW_PORTRAITS; j++) {
			const button = win.getControl(FIRST_PORTRAIT + i * ROW_PORTRAITS + j);
			if (!button) continue;
			button.setPicture(save ? save.getPortrait(j) : null);
		}
	}
}

/** SaveGamePress (GUISAVE.py:128–130) — the row opens the detail window. */
export function saveGamePress(svc) {
	openSaveDetailWindow(svc);
}

/**
 * DeleteGameConfirm (GUISAVE.py:132–147) — remove the slot, step the page back and redraw.
 * @param {object} svc the GUI-script facade
 */
export function deleteGameConfirm(svc) {
	let topIndex = svc.getVar?.("TopIndex") ?? 0; // :135
	const pos = topIndex + (svc.getVar?.("SaveIdx") ?? 0); // :136
	const save = games[pos];
	if (!save) {
		Log(LogLevel.ERROR, "pst/GUISAVE", "DeleteGameConfirm: no save at row {}", pos);
		return;
	}
	svc.deleteSaveGame?.(save); // :137
	games.splice(pos, 1); // :138
	if (topIndex > 0) {
		// :139–141 — unlike the load page, PST writes the dictionary here as well.
		topIndex -= 1;
		svc.setVar?.("TopIndex", topIndex);
	}
	// :142 — the range counts the extra "new game" row.
	if (scrollBar)
		controlSetVarAssoc(
			gsOf(svc),
			scrollBar,
			"TopIndex",
			topIndex,
			0,
			Math.max(0, games.length - ROW_COUNT + 1),
		);
	scrollBarPress(svc); // :143
	confirmWindow?.close(); // :144–145
	saveWindow?.focus(); // :146 — the page is still the one DeleteGamePress hid (:161):
	// upstream never shows it again, and its own Escape toggle (CancelPress) closes it. Kept.
}

/** DeleteGameCancel (GUISAVE.py:149–156) — drop the question and forget it. */
export function deleteGameCancel(svc) {
	if (confirmWindow) {
		// :151–154 — Cancel clears the global; DeleteGameConfirm (:137–140) deliberately
		// does not, so the asymmetry is upstream's and is kept.
		confirmWindow.close();
		confirmWindow = null;
	}
	saveWindow?.focus(); // :155 — hidden by DeleteGamePress (:161), never shown again
}

/** DeleteGamePress (GUISAVE.py:158–178) — hide the page, then ask in GUISAVE 3. */
export function deleteGamePress(svc) {
	saveWindow?.setVisible(false); // :161
	confirmWindow = svc.loadWindow?.(CONFIRM_WINDOW_ID, WINDOW_PACK); // :162
	if (!confirmWindow) {
		Log(
			LogLevel.ERROR,
			"pst/GUISAVE",
			"DeleteGamePress: GUISAVE window {} is unavailable",
			CONFIRM_WINDOW_ID,
		);
		return;
	}

	setTextRef(confirmWindow.getControl(0), STR_CONFIRM, svc); // :164–165

	const deleteButton = confirmWindow.getControl(1); // :167–170
	if (deleteButton) {
		deleteButton.setText(svc.getString(STR_DELETE));
		deleteButton.setAction(ControlAction.Click, () => deleteGameConfirm(svc));
		deleteButton.makeDefault();
	} else {
		missingControl(1, "DeleteGamePress");
	}

	const cancelButton = confirmWindow.getControl(2); // :172–175
	if (cancelButton) {
		cancelButton.setText(svc.getString(STR_CANCEL));
		cancelButton.setAction(ControlAction.Click, () => deleteGameCancel(svc));
		cancelButton.makeEscape();
	} else {
		missingControl(2, "DeleteGamePress");
	}

	confirmWindow.focus(); // :177 — no ShowModal: the page behind is hidden, not shadowed
}

/** CancelPress (GUISAVE.py:180–182) — the Escape button runs the toggle. */
export function cancelPress(svc) {
	openSaveWindow(svc);
}

/**
 * OpenSaveDetailWindow (GUISAVE.py:184–244) — the name/overwrite dialog: toggle on a live
 * window, else GUISAVE 1 with the preview, the slot's name and game date, and the six
 * portraits.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the dialog, or null when it was closed / cannot be loaded
 */
export function openSaveDetailWindow(svc) {
	if (saveDetailWindow !== null) {
		// :187–192 — a live dialog: "open" means close it.
		saveDetailWindow?.close();
		saveDetailWindow = null;
		return null;
	}

	saveDetailWindow = svc.loadWindow?.(DETAIL_WINDOW_ID, WINDOW_PACK); // :194
	if (!saveDetailWindow) {
		Log(
			LogLevel.ERROR,
			"pst/GUISAVE",
			"OpenSaveDetailWindow: GUISAVE window {} is unavailable",
			DETAIL_WINDOW_ID,
		);
		return null;
	}
	const win = saveDetailWindow;

	const pos = (svc.getVar?.("TopIndex") ?? 0) + (svc.getVar?.("SaveIdx") ?? 0); // :196
	const save = pos < games.length ? games[pos] : null;

	// :200–206 — Save/Overwrite, the dialog's default action.
	const saveButton = win.getControl(DETAIL_SAVE_BUTTON);
	if (saveButton) {
		saveButton.setText(svc.getString(save ? STR_OVERWRITE : STR_SAVE));
		saveButton.setAction(ControlAction.Click, () => confirmedSaveGame(svc));
		saveButton.makeDefault();
	} else {
		missingControl(DETAIL_SAVE_BUTTON, "OpenSaveDetailWindow");
	}

	// :209–212 — Cancel runs the same toggle.
	const cancelButton = win.getControl(DETAIL_CANCEL_BUTTON);
	if (cancelButton) {
		cancelButton.setText(svc.getString(STR_CANCEL));
		cancelButton.setAction(ControlAction.Click, () => openSaveDetailWindow(svc));
		cancelButton.makeEscape();
	} else {
		missingControl(DETAIL_CANCEL_BUTTON, "OpenSaveDetailWindow");
	}

	// :214–220 — the slot's name and *game* date (the list shows the file date).
	setTextRef(win.getControl(DETAIL_DATE_LABEL), save ? save.getGameDate() : "", svc);

	// :222–225 — the name edit drives the Save button's state and is the dialog's Done.
	const edit = win.getControl(DETAIL_NAME_EDIT);
	if (edit) {
		edit.setText(save ? save.getName() : "");
		edit.setAction(ControlAction.ValueChange, () => checkSaveName(svc));
		edit.setAction(ControlAction.CustomAction, () => confirmedSaveGame(svc));
	} else {
		missingControl(DETAIL_NAME_EDIT, "OpenSaveDetailWindow");
	}

	win.getControl(DETAIL_PREVIEW)?.setPicture(currentPreview); // :232–233

	// :236–240 — the party portraits are picture-only, and only the authored ones exist.
	for (let j = 0; j < MAX_PARTY_SIZE; j++) {
		const button = win.getControl(DETAIL_FIRST_PORTRAIT + j);
		if (button) button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
	}

	checkSaveName(svc); // :242
	win.displayModal(ModalShadow.Gray); // :243
	// :244 — `Edit.Focus ()` is `View_Focus` (`GUIScript.cpp:2352–2365`), which calls
	// `Window::SetFocused`. A *control* has no `focus()` (only `Window` does), so the old
	// `edit?.focus()` threw a TypeError and the detail window never opened (SVLW56-1).
	if (edit) win.setFocused(edit);
	return win;
}

/**
 * CheckSaveName (GUISAVE.py:249–258) — Save is only pressable with a non-empty name.
 * @param {object} svc the GUI-script facade
 */
export function checkSaveName(svc) {
	const win = saveDetailWindow;
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUISAVE", "CheckSaveName: the detail window is not open");
		return;
	}
	const button = win.getControl(DETAIL_SAVE_BUTTON);
	const edit = win.getControl(DETAIL_NAME_EDIT);
	const name = edit?.queryText?.() ?? "";
	button?.setState(name === "" ? ButtonState.DISABLED : ButtonState.ENABLED);
}

/**
 * ConfirmedSaveGame (GUISAVE.py:264–283) — close both windows, then write the save. An
 * empty name is a silent return upstream (:272–273); the port logs it (rule 12).
 * @param {object} svc the GUI-script facade
 */
export function confirmedSaveGame(svc) {
	const win = saveDetailWindow;
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUISAVE", "ConfirmedSaveGame: the detail window is not open");
		return;
	}
	const pos = (svc.getVar?.("TopIndex") ?? 0) + (svc.getVar?.("SaveIdx") ?? 0); // :267
	const slotname = win.getControl(DETAIL_NAME_EDIT)?.queryText?.() ?? ""; // :268–269

	if (slotname === "") {
		Log(LogLevel.WARNING, "pst/GUISAVE", "ConfirmedSaveGame: an empty name saves nothing");
		return;
	}

	openSaveDetailWindow(svc); // :276 — close the dialog first
	// :278 — upstream's load-screen call is commented out.
	closeSaveWindow(svc); // :279
	const save = pos < games.length ? games[pos] : null; // :280–282
	svc.saveGame?.(save, slotname, currentPreview); // :283 — GemRB.SaveGame(game, name, -1, preview)
}

/**
 * QuickSavePressed (GUISAVE.py:285–286) — the slot form of `GemRB.SaveGame`:
 * `SaveGame(1, -1, GetGamePreview())` (`GUIScript.cpp:4304`, the `position[, version,
 * preview]` prototype → `SaveGameIterator::CreateSaveGame(slot, MultipleQuickSaves, pic)`).
 * @param {object} svc the GUI-script facade
 */
export function quickSavePressed(svc) {
	svc.saveGameSlot?.(1, svc.gamePreview?.() ?? null);
}

/**
 * CloseSaveWindow (GUISAVE.py:289–297) — close the page through its own toggle, then quit to
 * the start screen (Save and Quit) or hand over to the options window.
 * @param {object} svc the GUI-script facade
 */
export function closeSaveWindow(svc) {
	openSaveWindow(svc); // :290 — the toggle closes the page
	if (svc.getVar?.("QuitAfterSave")) {
		// :291–294
		svc.quitGame?.();
		svc.setNextScript?.("Start");
		return;
	}
	openOptionsWindow(svc); // :296 — GUIOPT.OpenOptionsWindow()
}

/** The module state (GUISAVE.py:16–21, :144), for tests. */
export function getSaveWindow() {
	return saveWindow;
}
export function getSaveDetailWindow() {
	return saveDetailWindow;
}
export function getOptionsWindow() {
	return optionsWindow;
}
export function getGames() {
	return games;
}
export function getScrollBar() {
	return scrollBar;
}
export function getCurrentPreview() {
	return currentPreview;
}
export function getConfirmWindow() {
	return confirmWindow;
}
/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstSaveWindow() {
	saveWindow = null;
	saveDetailWindow = null;
	optionsWindow = null;
	games = [];
	scrollBar = null;
	currentPreview = null;
	confirmWindow = null;
}
