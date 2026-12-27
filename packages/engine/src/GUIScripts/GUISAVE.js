// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUISAVE.py — the save-game list window.

import { GEM_OK } from "@gemrb-js/formats/core/errors.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Size } from "@gemrb-js/formats/core/Region.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction, WindowFlags } from "../core/GUI/Window.js";
import { gameProfile } from "../games/index.js";
import { placePage } from "./ChuMeasures.js";
import { isBG1, isBG2OrEE, isIWD2, isPST, portraitsPerRow } from "./GameCheck.js";
import { setSaveDir } from "./GUICommon.js";
import { closeTopWindow, returnToStart } from "./GUICommonWindows.js";

/** bg2/bg2ee chapter names, indexed by the CHAPTER game variable (GUISAVE.py:26). */
const CHAPTERS = [48007, 48006, 16205, 16206, 16207, 16208, 16209, 71020, 71021, 71022];

/**
 * The per-game save-window control table (GUISAVE.py:26–48). `offset` indexes:
 * 0 save buttons, 1 delete buttons, 2 PC portraits, 3 name label, 4 date label,
 * 5 scrollbar, 6 cancel, 7 confirm name field, 8 confirm date label, 9 confirm
 * portraits, 10 confirm save button, 11 confirm cancel, 12 delete dialog window.
 * BG2/EE is the default; IWD2 grows to five rows (portraits 21×21, SAV v22) and PST
 * reuses control numbers with its own strrefs.
 */
const LAYOUT_BG2 = Object.freeze({
	rows: 4,
	offset: Object.freeze([26, 30, 40, 0x10000008, 0x10000010, 25, 34, 3, 0x10000004, 40, 7, 8, 2]),
	strs: Object.freeze({
		cancel: 13727,
		save: 15588,
		delete: 13957,
		empty: 15304,
		overwrite: 15306,
		yousure: 15305,
	}),
	savVersion: 0,
	portraitSize: 0,
});
const LAYOUT_IWD2 = Object.freeze({
	rows: 5,
	offset: Object.freeze([55, 60, 25, 0x10000005, 0x1000000a, 23, 22, 3, 0x10000004, 40, 7, 8, 2]),
	strs: LAYOUT_BG2.strs,
	savVersion: 22, // GAMVersion.IWD2 (versions.h:15)
	portraitSize: 21, // Button.SetSize(21,21) — GUISAVE.py:81–82
});
const LAYOUT_PST = Object.freeze({
	rows: 4,
	offset: Object.freeze([14, 18, 22, 0x10000004, 0x10000008, 13, 46, 1, 0x10000002, 6, 4, 5, 3]),
	strs: Object.freeze({
		cancel: 4196,
		save: 28645,
		delete: 28640,
		empty: 28647,
		overwrite: 28644,
		yousure: 28639,
	}),
	savVersion: 0,
	portraitSize: 0,
});

/** The save-window layout for this game (GUISAVE.py:41–48). */
export function saveLayout(svc) {
	if (isIWD2(svc)) return LAYOUT_IWD2;
	if (isPST(svc)) return LAYOUT_PST;
	return LAYOUT_BG2;
}

/** GetSaveTime (GUISAVE.py:95–105) — BG2/EE prefix the chapter name, BG1 the chapter
 * title from the CHAPTER0 token, everyone else shows the plain game date. Port deviation (rule 25;
 * SAVECHAPTER-1): the chapter is that of the save. Upstream names the running game's beside every save. */
export function saveTime(svc, save, { getString, getGameVar, getToken }) {
	const date = save.getGameDate();
	if (isBG2OrEE(svc)) {
		const chapter = (save.getChapter?.() ?? getGameVar?.("CHAPTER") ?? 0) & 0x7fffffff;
		const ref = CHAPTERS.at(chapter - 1);
		return [ref && getString(ref), date].filter(Boolean).join(", ");
	}
	// Port addition (rule 25; SAVECHAPTER-1): the Enhanced Edition of the first game, from its profile
	const { chapters } = gameProfile(svc);
	if (chapters) {
		const chapter = (save.getChapter?.() ?? getGameVar?.("CHAPTER") ?? 0) & 0x7fffffff;
		const ref = chapters.refs[chapter - chapters.first];
		return [ref && getString(ref), date].filter(Boolean).join(", ");
	}
	if (isBG1(svc)) {
		const title = getString(16202 + Math.trunc(getToken?.("CHAPTER0") ?? 0));
		return `${title}. ${date}`;
	}
	return date;
}

/** QuickSavePressed (GUISAVE.py:153–161). */
export function quickSavePressed(svc, isTOB, save) {
	setSaveDir(svc); // :155
	save(isTOB ? 4 : 1, "quicksave");
}

function setEnabled(button, enabled) {
	button.setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

function setupPicture(button) {
	button.setState(ButtonState.LOCKED);
	button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
}

function bindCancel(window, id, getString, strs = LAYOUT_BG2.strs) {
	const button = window.getControl(id);
	button.setText(getString(strs.cancel));
	button.setHotKey(GEM_KEY.ESCAPE);
	button.setAction(ControlAction.Click, () => window.close());
}

/** OpenSaveWindow / ScrollBarPress (GUISAVE.py:31–151). The control ids and strrefs
 * come from the per-game layout (`saveLayout`), so IWD2's five-row window and PST's
 * own numbering bind the controls their CHU actually carries. */
export function bindSaveWindow(
	window,
	{
		saves,
		getString,
		loadWindow,
		preview,
		chapter,
		layout = LAYOUT_BG2,
		gameType,
		getGameVar,
		getToken,
		maxParty = 6,
		onSave,
		onDelete,
		onSlotsChanged,
	},
) {
	let slots = saves;
	const { rows: ROW_COUNT, offset, strs } = layout;
	// GUISAVE.py:76–79,145–146 — the portrait block strides by `min(6, MAX_PARTY_SIZE)`, where
	// MAX_PARTY_SIZE is `GemRB.GetVar ("MaxPartySize")` — the **GUI dictionary**
	// (`GameCheck.py:13`, published at `Interface.cpp:316`), not a GAM global and not the constant
	// 6. The old `getGameVar("MaxPartySize")` read the GAM variable store, which answers 0 on a
	// real save, so `Number(0) || 6` pinned the stride at six whatever the configured party size
	// (SVL-2's r2104 fix held on the load side only — SVLW56-2).
	const stride = maxParty;
	const gameCheck = { gameType };
	const gameDate = (save) =>
		saveTime(gameCheck, save, {
			getString,
			getGameVar: getGameVar ?? (() => chapter),
			getToken,
		});
	const scrollbar = window.getControl(offset[5]);
	const top = () => Math.max(0, slots.length - ROW_COUNT + 1);

	bindCancel(window, offset[6], getString, strs);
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
		// GUISAVE.py:276–278 — rebinds TopIndex one up, over the shrunk range.
		scrollbar.bindDictVariable("TopIndex", Math.max(0, scrollbar.value - 1), [0, top()]);
		update();
		onSlotsChanged?.();
	};
	const rows = Array.from({ length: ROW_COUNT }, (_, index) => {
		const save = window.getControl(offset[0] + index);
		const remove = window.getControl(offset[1] + index);
		const picture = window.getControl(1 + index);
		const portraits = Array.from({ length: stride }, (_, i) =>
			window.getControl(offset[2] + index * stride + i),
		);
		save.setText(getString(strs.save));
		save.setAction(ControlAction.Click, () => {
			openSaveConfirmation(loadWindow(1), slots[scrollbar.value + index], {
				getString,
				preview,
				gameDate,
				layout,
				stride,
				onSave(slot, name) {
					window.close();
					onSave(slot, name, preview);
				},
			});
		});
		remove.setText(getString(strs.delete));
		remove.setAction(ControlAction.Click, () =>
			openDeleteConfirmation(
				loadWindow(offset[12]),
				slots[scrollbar.value + index],
				getString,
				removeSlot,
				strs,
			),
		);
		setupPicture(picture);
		for (const button of portraits) {
			setupPicture(button);
			// GUISAVE.py:80–82 — only the portrait buttons shrink on IWD2, and
			// `GUIClasses.SetSize` keeps the frame's origin (`r['x'/'y']` untouched, then
			// SetFrame); the port moved them to (0,0), stacking all 30 in the corner,
			// and applied it to the area preview too (SVL-3, r2104).
			if (layout.portraitSize && isIWD2({ gameType }))
				button.setFrameSize(new Size(layout.portraitSize, layout.portraitSize));
		}
		return {
			save,
			remove,
			picture,
			portraits,
			name: window.getControl(offset[3] + index),
			date: window.getControl(offset[4] + index),
		};
	});
	const update = () => {
		for (const [index, row] of rows.entries()) {
			const position = scrollbar.value + index;
			const slot = slots[position];
			setEnabled(row.save, position <= slots.length);
			setEnabled(row.remove, Boolean(slot));
			row.name.setText(slot?.getName() ?? (position === slots.length ? getString(strs.empty) : ""));
			row.date.setText(slot ? gameDate(slot) : "");
			row.picture.setPicture(slot?.getPreview() ?? null);
			for (const [i, portrait] of row.portraits.entries()) {
				portrait.setPicture(slot?.getPortrait(i) ?? null);
			}
		}
	};

	// GUISAVE.py:88–89 — SetVarAssoc ("TopIndex", TopIndex, 0, TopIndex) (CHU-81).
	scrollbar.bindDictVariable("TopIndex", top(), [0, top()]);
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
	const quitAfterSave = Number(svc.gs?.getVar?.("QuitAfterSave") ?? 0) === 1;
	window.setEventHandler(WindowAction.Closed, () => {
		gameWin?.setDisabled(wasDisabled);
		// CloseSaveWindow (GUISAVE.py:310–318) honours the flag on **every** close — Cancel
		// included — and does not clear it (GUIOPT.py:446–447 clears it on a plain save). The
		// window closes *before* ConfirmedSaveGame writes (:185–193), so upstream quits and then
		// saves; the port closes here and then calls onSave, the same order (SVLW56-3).
		if (quitAfterSave) returnToStart(svc);
	});
	placePage(window, svc, "save"); // Port deviation (rule 25; SAVECANCEL-1)
	const layout = saveLayout(svc);
	setSaveDir(svc); // :86
	bindSaveWindow(window, {
		saves: svc.getSaveGames?.() ?? [],
		getString: svc.getString,
		loadWindow: (id) => svc.loadWindow(id, "GUISAVE"),
		preview,
		layout,
		// `GameCheck.py:13` reads the GUI dictionary; `portraitsPerRow` is that lookup's one home.
		maxParty: portraitsPerRow(svc),
		gameType: svc.gameType,
		getGameVar: (name) => svc.GetGameVar?.(name) ?? 0,
		getToken: (name) => svc.GetToken?.(name) ?? null,
		async onSave(slot, name, screenshot) {
			// ConfirmedSaveGame (GUISAVE.py:187–197): close the Options top window
			// before saving. TopWindowClosed then restores pause and gameplay input.
			closeTopWindow(svc);
			try {
				// GemRB_SaveGame (GUIScript.cpp:4348–4350) sets `game->version` from the layout's
				// `sav_version` when it is positive; 0 (BG2/BG2:EE/PST) leaves the game's own
				// version untouched (SVLW56-4).
				if (layout.savVersion > 0 && svc.game) svc.game.version = layout.savVersion;
				const result = await svc.saveGame(slot, name, screenshot);
				if (quitAfterSave && !(result === GEM_OK || result === true))
					Log(LogLevel.WARNING, "GUISAVE", "Save and Quit did not save '{}'", name);
			} catch (error) {
				Log(LogLevel.ERROR, "GUISAVE", "Could not save '{}': {}", name, error);
			}
		},
		onDelete: svc.deleteSaveGame,
	});
	window.focus();
	return window;
}

/** OpenConfirmWindow / ConfirmedSaveGame / EditChange (GUISAVE.py:175–267). */
function openSaveConfirmation(
	dialog,
	slot,
	{ getString, preview, gameDate, onSave, layout = LAYOUT_BG2, stride = 6 },
) {
	const { offset, strs } = layout;
	const name = dialog.getControl(offset[7]);
	const save = dialog.getControl(offset[10]);
	name.setText(slot?.getName() ?? "");
	name.setAction(ControlAction.ValueChange, () => setEnabled(save, name.queryText() !== ""));
	dialog.getControl(0)?.setPicture(slot ? slot.getPreview() : preview);
	dialog.getControl(offset[8]).setText(slot ? gameDate(slot) : "");
	for (let i = 0; i < stride; i++) {
		dialog.getControl(offset[9] + i)?.setPicture(slot?.getPortrait(i) ?? null);
	}
	save.setText(getString(slot ? strs.overwrite : strs.save));
	save.setAction(ControlAction.Click, () => {
		// GUISAVE.py:182–186 — only "/" is a path separator to upstream; an empty
		// name (Enter on a blank field reaches here through MakeDefault) is a no-op.
		const text = name.queryText().replaceAll("/", "|");
		if (!text) return;
		dialog.close();
		onSave(slot ?? null, text);
	});
	save.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault — GUISAVE.py:243
	setEnabled(save, name.queryText() !== "");
	bindCancel(dialog, offset[11], getString, strs);
	dialog.displayModal(ModalShadow.None);
	dialog.setFocused(name);
}

/** DeleteGamePress / DeleteGameConfirm (GUISAVE.py:269–305). */
function openDeleteConfirmation(dialog, slot, getString, removeSlot, strs = LAYOUT_BG2.strs) {
	const remove = dialog.getControl(1);
	dialog.getControl(0).setText(getString(strs.yousure));
	remove.setText(getString(strs.delete));
	remove.setAction(ControlAction.Click, () => {
		dialog.close();
		void removeSlot(slot);
	});
	remove.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault — GUISAVE.py:297
	bindCancel(dialog, 2, getString, strs);
	// GUISAVE.py:288 — SetFlags (WF_ALPHA_CHANNEL, OP_OR), as GUILOAD's own prompt does;
	// the port left the delete prompt opaque (CHU-82).
	dialog.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
	dialog.displayModal(ModalShadow.Gray);
	dialog.setFocused(remove);
}
