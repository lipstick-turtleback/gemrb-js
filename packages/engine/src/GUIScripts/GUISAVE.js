// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUISAVE.py — the save-game list window.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { closeTopWindow } from "./GUICommonWindows.js";

const ROWS = 4;
const PORTRAITS = 6;
const CHAPTERS = [48007, 48006, 16205, 16206, 16207, 16208, 16209, 71020, 71021, 71022];
const CANCEL = 13727;
const SAVE = 15588;
const DELETE = 13957;
const EMPTY = 15304;
const OVERWRITE = 15306;
const CONFIRM_DELETE = 15305;

/** QuickSavePressed (GUISAVE.py:153–161). */
export function quickSavePressed(isTOB, tokens, save) {
	tokens.set("SaveDir", "save"); // GUICommon.py:723–729, BG2
	save(isTOB ? 4 : 1, "quicksave");
}

function setEnabled(button, enabled) {
	button.setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

function setupPicture(button) {
	button.setState(ButtonState.LOCKED);
	button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
}

function bindCancel(window, id, getString) {
	const button = window.getControl(id);
	button.setText(getString(CANCEL));
	button.setHotKey(GEM_KEY.ESCAPE);
	button.setAction(ControlAction.Click, () => window.close());
}

/** OpenSaveWindow / ScrollBarPress (GUISAVE.py:31–151), BG2 and BG2:EE. */
export function bindSaveWindow(
	window,
	{ saves, getString, loadWindow, preview, chapter, onSave, onDelete, onSlotsChanged },
) {
	let slots = saves;
	const scrollbar = window.getControl(25);
	const top = () => Math.max(0, slots.length - ROWS + 1);
	const chapterRef = CHAPTERS.at((chapter & 0x7fffffff) - 1);
	const gameDate = (save) =>
		[chapterRef && getString(chapterRef), save.getGameDate()].filter(Boolean).join(" ");

	bindCancel(window, 34, getString);
	const removeSlot = async (save) => {
		window.setDisabled(true);
		const deleted = await onDelete(save);
		if (!window.manager) return;
		window.setDisabled(false);
		if (!deleted) {
			// The selected slot may have changed in another host session elsewhere.
			window.close();
			return;
		}
		slots = slots.filter((slot) => slot !== save);
		const position = Math.max(0, scrollbar.value - 1);
		scrollbar.setValueRange(0, top());
		scrollbar.setValue(position);
		update();
		onSlotsChanged?.();
	};
	const rows = Array.from({ length: ROWS }, (_, index) => {
		const save = window.getControl(26 + index);
		const remove = window.getControl(30 + index);
		const picture = window.getControl(1 + index);
		const portraits = Array.from({ length: PORTRAITS }, (_, i) =>
			window.getControl(40 + index * PORTRAITS + i),
		);
		save.setText(getString(SAVE));
		save.setAction(ControlAction.Click, () => {
			openSaveConfirmation(loadWindow(1), slots[scrollbar.value + index], {
				getString,
				preview,
				gameDate,
				onSave(slot, name) {
					window.close();
					onSave(slot, name, preview);
				},
			});
		});
		remove.setText(getString(DELETE));
		remove.setAction(ControlAction.Click, () =>
			openDeleteConfirmation(loadWindow(2), slots[scrollbar.value + index], getString, removeSlot),
		);
		for (const button of [picture, ...portraits]) setupPicture(button);
		return {
			save,
			remove,
			picture,
			portraits,
			name: window.getControl(0x10000008 + index),
			date: window.getControl(0x10000010 + index),
		};
	});
	const update = () => {
		for (const [index, row] of rows.entries()) {
			const position = scrollbar.value + index;
			const slot = slots[position];
			setEnabled(row.save, position <= slots.length);
			setEnabled(row.remove, Boolean(slot));
			row.name.setText(slot?.getName() ?? (position === slots.length ? getString(EMPTY) : ""));
			row.date.setText(slot ? gameDate(slot) : "");
			row.picture.setPicture(slot?.getPreview() ?? null);
			for (const [i, portrait] of row.portraits.entries()) {
				portrait.setPicture(slot?.getPortrait(i) ?? null);
			}
		}
	};

	scrollbar.setValueRange(0, top());
	scrollbar.setValue(top());
	scrollbar.setAction(ControlAction.ValueChange, update);
	window.setEventProxy(scrollbar);
	window.setFocused(rows[0].save);
	update();
}

/** OpenSaveWindow (GUISAVE.py:31–151) — the save screen does not pause: the game
 * window is re-enabled only while the preview screenshot is taken (GUISAVE.py:35–38,
 * GetGamePreview via WindowManager::GetScreenshotPreview, WindowManager.cpp:757–762),
 * then disabled again. */
export function openSaveWindow(svc) {
	const current = getScriptingView("GUISAVE", 0);
	if (current) {
		current.focus();
		return current;
	}
	const gameWin = svc.getView?.("GAMEWIN") ?? null;
	const wasDisabled = gameWin?.isDisabled() ?? false;
	let preview = null;
	try {
		gameWin?.setDisabled(false);
		preview = svc.gamePreview?.() ?? null;
	} catch (error) {
		Log(LogLevel.ERROR, "GUISAVE", "Save preview capture failed: {}", error?.message ?? error);
	} finally {
		gameWin?.setDisabled(wasDisabled);
	}
	const window = svc.loadWindow(0, "GUISAVE");
	if (!window) {
		Log(LogLevel.ERROR, "GUIScript", "OpenSaveWindow: the GUISAVE pack is unavailable");
		return null;
	}
	// The web host can open GUISAVE directly from gameplay. Restore the input
	// state owned by the caller on close; Options retains its own close handler.
	gameWin?.setDisabled(true);
	window.setEventHandler(WindowAction.Closed, () => {
		gameWin?.setDisabled(wasDisabled);
		// CloseSaveWindow (GUISAVE.py:311–318): a save-and-quit quits the session and
		// returns to Start. `QuitAfterSave` is a GUI variable — GUIOPT.py:461 writes it
		// with GemRB.SetVar and :315 reads it with GemRB.GetVar, i.e. the GUI dictionary
		// the facade keeps at gs.getVar/setVar, NOT the game-globals store that
		// svc.getGameVar reads (that mix-up made "Save and Quit" never quit — W10-GUISB-7).
		if (Number(svc.gs?.getVar?.("QuitAfterSave") ?? 0) === 1) {
			svc.quitGame?.(); // GemRB.QuitGame (GUIScript.cpp:377–381)
			svc.setNextScript?.("Start");
		}
	});
	bindSaveWindow(window, {
		saves: svc.getSaveGames?.() ?? [],
		getString: svc.getString,
		loadWindow: (id) => svc.loadWindow(id, "GUISAVE"),
		preview,
		chapter: svc.getGameVar?.("CHAPTER") ?? 0,
		onSave(slot, name, screenshot) {
			// ConfirmedSaveGame (GUISAVE.py:187–197): close the Options top window
			// before saving. TopWindowClosed then restores pause and gameplay input.
			closeTopWindow(svc);
			svc.saveGame(slot, name, screenshot);
		},
		onDelete: svc.deleteSaveGame,
	});
	window.focus();
	return window;
}

/** OpenConfirmWindow / ConfirmedSaveGame / EditChange (GUISAVE.py:175–267). */
function openSaveConfirmation(dialog, slot, { getString, preview, gameDate, onSave }) {
	const name = dialog.getControl(3);
	const save = dialog.getControl(7);
	name.setText(slot?.getName() ?? "");
	name.setAction(ControlAction.ValueChange, () => setEnabled(save, name.queryText() !== ""));
	name.setAction(ControlAction.CustomAction, () => save.performAction(ControlAction.Click));
	dialog.getControl(0)?.setPicture(slot ? slot.getPreview() : preview);
	dialog.getControl(0x10000004).setText(slot ? gameDate(slot) : "");
	for (let i = 0; i < PORTRAITS; i++) {
		dialog.getControl(40 + i)?.setPicture(slot?.getPortrait(i) ?? null);
	}
	save.setText(getString(slot ? OVERWRITE : SAVE));
	save.setAction(ControlAction.Click, () => {
		// Treat both VFS path separators as the name delimiter replacement.
		const text = name.queryText().replaceAll("/", "|").replaceAll("\\", "|");
		if (!text) return;
		dialog.close();
		onSave(slot ?? null, text);
	});
	setEnabled(save, name.queryText() !== "");
	bindCancel(dialog, 8, getString);
	dialog.displayModal(ModalShadow.None);
	dialog.setFocused(name);
}

/** DeleteGamePress / DeleteGameConfirm (GUISAVE.py:269–305). */
function openDeleteConfirmation(dialog, slot, getString, removeSlot) {
	const remove = dialog.getControl(1);
	dialog.getControl(0).setText(getString(CONFIRM_DELETE));
	remove.setText(getString(DELETE));
	remove.setAction(ControlAction.Click, () => {
		dialog.close();
		void removeSlot(slot);
	});
	bindCancel(dialog, 2, getString);
	dialog.displayModal(ModalShadow.Gray);
	dialog.setFocused(remove);
}
