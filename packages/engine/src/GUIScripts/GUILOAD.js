// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUILOAD.py — the load-game list window.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow, WindowFlags } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { setTimer } from "../core/Interface.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { isIWD1 } from "./GameCheck.js";

const ROWS = 4;
const PORTRAITS = 6;
const LOAD = 15590;
const DELETE = 13957;
const CANCEL = 13727;
const DELETE_PROMPT = 15305;

/**
 * OnLoad / ScrollBarUpdated / LoadGamePress / DeleteGamePress (GUILOAD.py:22–105,
 * 135–150, 184–228), BG2.
 *
 * Delete flow: `deleteSaveGame` is `GemRB.DeleteSaveGame` → Interface's
 * `SaveGameIterator::DeleteSaveGame` (SaveGameIterator.cpp:706–714) and
 * `loadWindow` is `GemRB.LoadWindow` for the `GUILOAD:1` confirmation window.
 * Upstream's `Games` module tuple is the `saves` array here: DeleteGameConfirm
 * removes the slot from it (`del Games[Pos]`) and re-binds `TopIndex`.
 */
export function bindLoadWindow(
	window,
	{ saves, getString, loadConfirmation, onLoad, deleteSaveGame, loadWindow, quitGame },
) {
	const cancel = window.getControl(34);
	const scrollbar = window.getControl(25);
	cancel.setText(getString(CANCEL));
	cancel.setAction(ControlAction.Click, () => window.close());
	cancel.setHotKey(GEM_KEY.ESCAPE);
	// GUILOAD.py:19 `ConfirmWindow` — the module-global the delete flow reopens.
	let confirmWindow = null;
	/** DeleteGameCancel (GUILOAD.py:203–208): close the prompt, focus the load window. */
	const deleteGameCancel = () => {
		confirmWindow?.close();
		confirmWindow = null;
		window.focus(); // GUILOAD.py:207 LoadWindow.Focus ()
	};
	/** DeleteGameConfirm (GUILOAD.py:184–201). */
	const deleteGameConfirm = (confirm) => {
		const topIndex = scrollbar.value; // GUILOAD.py:187 GemRB.GetVar ("TopIndex")
		const pos = topIndex + confirm.value;
		const save = saves[pos];
		if (!save) {
			// Port addition (rule 12): upstream indexes Games[Pos] blindly.
			Log(LogLevel.WARNING, "GUILOAD", "DeleteGameConfirm: no save in row {}", pos);
			return;
		}
		if (!deleteSaveGame) {
			Log(LogLevel.ERROR, "GUILOAD", "DeleteGameConfirm: no deleteSaveGame seam");
			return;
		}
		deleteSaveGame(save); // GUILOAD.py:189 GemRB.DeleteSaveGame
		saves.splice(pos, 1); // GUILOAD.py:190 del Games[Pos]
		// GUILOAD.py:192–195: step the top index back, then re-bind the scrollbar.
		// The rebind refreshes the rows only when the slider value actually changes
		// (Control.cpp:119–141 fires ValueChange on a real change; UpdateDictValue
		// then redraws just the bound scrollbar, :171–174), so a single-page window
		// keeps its stale row text until it is reopened — upstream behaviour, and
		// the row states follow the same law.
		scrollbar.bindDictVariable("TopIndex", topIndex > 0 ? topIndex - 1 : topIndex, [
			0,
			Math.max(0, saves.length - ROWS),
		]);
		confirmWindow?.close();
		confirmWindow = null;
		window.focus();
	};
	/** DeleteGamePress (GUILOAD.py:210–228) — the per-row delete prompt. */
	const deleteGamePress = (button) => {
		if (!loadWindow) {
			Log(LogLevel.ERROR, "GUILOAD", "DeleteGamePress: no loadWindow seam");
			return;
		}
		confirmWindow = loadWindow(1, "GUILOAD");
		if (!confirmWindow) {
			Log(LogLevel.ERROR, "GUILOAD", "DeleteGamePress: the GUILOAD:1 prompt is unavailable");
			return;
		}
		confirmWindow.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
		confirmWindow.getControl(0).setText(getString(DELETE_PROMPT));
		const remove = confirmWindow.getControl(1);
		remove.setText(getString(DELETE));
		remove.setValue(button.value);
		remove.setAction(ControlAction.Click, () => deleteGameConfirm(remove));
		const dismiss = confirmWindow.getControl(2);
		dismiss.setText(getString(CANCEL));
		dismiss.setAction(ControlAction.Click, deleteGameCancel);
		dismiss.setHotKey(GEM_KEY.ESCAPE);
		confirmWindow.displayModal(ModalShadow.Gray);
	};
	const rows = Array.from({ length: ROWS }, (_, row) => {
		const load = window.getControl(26 + row);
		const remove = window.getControl(30 + row);
		const preview = window.getControl(1 + row);
		const portraits = Array.from({ length: PORTRAITS }, (_, i) =>
			window.getControl(40 + row * PORTRAITS + i),
		);
		load.setText(getString(LOAD));
		load.setValue(row);
		load.setAction(ControlAction.Click, (button) => {
			const save = saves[scrollbar.value + button.value];
			if (!save) {
				Log(LogLevel.WARNING, "GUILOAD", "No save in row {}", button.value);
				return;
			}
			if (loadConfirmation) {
				const confirmation = loadConfirmation();
				if (confirmation) {
					openLoadMsgWindow(confirmation, save, getString, onLoad, (target) =>
						abandonGame(target, quitGame, onLoad),
					);
				} else Log(LogLevel.ERROR, "GUILOAD", "GUIOPT load confirmation is unavailable");
			} else onLoad(save); // not ingame: LoadGamePress loads at once
		});
		// GUILOAD.py:37–41 — the same row value as the load button, and the state
		// ScrollBarUpdated (GUILOAD.py:81–88) recomputes per row.
		remove.setText(getString(DELETE));
		remove.setValue(row);
		remove.setAction(ControlAction.Click, (button) => deleteGamePress(button));
		for (const button of [preview, ...portraits]) {
			button.setState(ButtonState.LOCKED);
			button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		}
		return {
			load,
			remove,
			preview,
			portraits,
			name: window.getControl(0x10000008 + row),
			date: window.getControl(0x10000010 + row),
		};
	});
	const update = () => {
		for (const [i, row] of rows.entries()) {
			const save = saves[scrollbar.value + i];
			row.load.setState(save ? ButtonState.UNPRESSED : ButtonState.DISABLED);
			// GUILOAD.py:81–88 Button2 — empty rows cannot be deleted.
			row.remove.setState(save ? ButtonState.UNPRESSED : ButtonState.DISABLED);
			row.name.setText(save?.getName() ?? "");
			row.date.setText(save?.getGameDate() ?? "");
			row.preview.setPicture(save?.getPreview() ?? null);
			for (const [index, portrait] of row.portraits.entries()) {
				portrait.setPicture(save?.getPortrait(index) ?? null);
			}
		}
	};
	const top = Math.max(0, saves.length - ROWS);
	scrollbar.setValueRange(0, top);
	scrollbar.setValue(top);
	scrollbar.setAction(ControlAction.ValueChange, update);
	window.setEventProxy(scrollbar);
	window.setFocused(saves.length ? rows[0].load : cancel);
	update();
}

/**
 * AbandonGame (GUILOAD.py:112–114) — the ingame load confirmation's Load button. Upstream is
 * `GemRB.QuitGame()` then `GemRB.SetTimer(lambda: LoadGamePress(btn), 0, 0)`: the running
 * campaign must be torn down *before* the load (QuitGame is just `core->QuitFlag = QF_QUITGAME`,
 * GUIScript.cpp:377–381, and HandleFlags does the teardown, Interface.cpp:819–838), and the load
 * has to wait for the next timer tick because "the game won't be loaded before the current
 * GUIScript function returns" (GUIScript.cpp:307). Loading inline left the old game's area,
 * actors and windows alive under the restored campaign.
 * @param {object} save the SaveGame to load
 * @param {() => void} [quitGame] `GemRB.QuitGame` seam
 * @param {(save: object) => unknown} onLoad LoadGamePress itself
 */
function abandonGame(save, quitGame, onLoad) {
	if (quitGame) quitGame();
	else Log(LogLevel.ERROR, "GUILOAD", "AbandonGame: no quitGame seam; the campaign stays alive");
	// GemRB.SetTimer(lambda: LoadGamePress(btn), 0, 0) — one-shot on the next timer sweep.
	setTimer(
		() => {
			// rule 12: the load is async and the timer callback cannot await, so a rejection
			// would otherwise vanish as an unhandled rejection.
			Promise.resolve(onLoad(save)).catch((error) =>
				Log(
					LogLevel.ERROR,
					"GUILOAD",
					"Deferred LoadGamePress failed: {}",
					error?.message ?? error,
				),
			);
		},
		0,
		0,
	);
}

/**
 * OpenLoadMsgWindow (GUILOAD.py:107–133). Escape follows Window::OnKeyPress.
 * `abandon` is AbandonGame's seam pair (quit → deferred LoadGamePress).
 */
function openLoadMsgWindow(window, save, getString, onLoad, abandon) {
	const load = window.getControl(0);
	const cancel = window.getControl(1);
	load.setText(getString(LOAD));
	load.setAction(ControlAction.Click, () => (abandon ?? onLoad)(save));
	cancel.setText(getString(CANCEL));
	cancel.setAction(ControlAction.Click, () => window.close());
	window.getControl(3).setText(getString(19531));
	window.setFocused(load);
	window.displayModal(ModalShadow.Gray);
}

/** OnLoad (GUILOAD.py:22–67) — the load screen. No pause and no top-window law:
 * upstream loads the pack window directly (LoadWindow = GemRB.LoadWindow(0,
 * "GUILOAD")), like GUISAVE.py. */
export function openLoadWindow(svc) {
	svc.setToken?.("SaveDir", "save"); // GUICommon.py:723–729
	const window = svc.loadWindow(0, "GUILOAD");
	if (!window) {
		Log(LogLevel.ERROR, "GUIScript", "OpenLoadWindow: the GUILOAD pack is unavailable");
		return null;
	}
	bindLoadWindow(window, {
		saves: svc.getSaveGames?.() ?? [],
		getString: svc.getString,
		// LoadGamePress's abandon confirmation (GUILOAD.py:107–133): GUIOPT:4.
		loadConfirmation: svc.getView?.("GC") ? () => svc.loadWindow(4, "GUIOPT") : null,
		onLoad: svc.loadGame,
		// AbandonGame's GemRB.QuitGame (GUILOAD.py:113) — only reachable when ingame.
		quitGame: svc.quitGame,
		// DeleteGamePress/DeleteGameConfirm (GUILOAD.py:184–228): GemRB.DeleteSaveGame
		// and the GUILOAD:1 prompt window (GemRB.LoadWindow).
		deleteSaveGame: svc.deleteSaveGame,
		loadWindow: svc.loadWindow,
	});
	return window;
}

/**
 * GetQuickLoadSlot (GUILOAD.py:154–167, iwd2/GUILOAD.py:118–131 — the same law in
 * both): walk `GemRB.GetSaveGames()` and pick the first entry whose SaveID is 1,
 * else the *second* entry when its SaveID is above 1. The comment upstream is the
 * law: "quick save is 1 ... but not necessarily in the expansions", so a pack
 * whose quicksave lives in a later slot is still found by position. `GetSaveGames`
 * hands the slots in slotname order (SaveGameIterator.cpp:283–297 builds a
 * std::set<std::string>), so this is a name-order walk, not a recency walk.
 * @returns {object|null} the SaveGame to quickload
 */
export function getQuickLoadSlot(saves = []) {
	let idx = 0;
	for (const save of saves) {
		const slotname = save.getSaveID();
		if (slotname === 1 || (slotname > 1 && idx === 1)) return save;
		idx++; // GUILOAD.py:166 — only reaches the next row on a miss
	}
	return null;
}

/**
 * QuickLoadPressed (GUILOAD.py:169–175) — the keymap.2da `Quick_Load` row
 * (GUILOAD/QuickLoadPressed): start the load screen, queue
 * `Interface::SetupLoadGame`, then set QF_ENTERGAME. Both of the latter are
 * deferred flags upstream — "the game won't be loaded before the current GUIScript
 * function returns" (GUIScript.cpp:307) — so the seams queue rather than load.
 *
 * Port note: `getSaveGames`, `startLoadScreen`, `loadGame` and `enterGame` are the
 * injected GemRB seams (the engine's own Interface calls, the host's platform
 * boundary for the filesystem). Unlike LoadGamePress (GUILOAD.py:135–150) this
 * path never opens the load window; there is nothing to close.
 * @returns {object|null} the SaveGame handed to the load seam
 */
export function quickLoadPressed(svc = {}) {
	const slot = getQuickLoadSlot(svc.getSaveGames?.() ?? []);
	if (!slot) {
		// Port addition (rule 12): upstream silently returns when no save matches,
		// which reads as a dead hotkey. Name the reason instead.
		Log(LogLevel.WARNING, "GUILOAD", "QuickLoadPressed: no quicksave slot to load");
		return null;
	}
	svc.startLoadScreen?.(); // LoadScreen.StartLoadScreen
	svc.loadGame?.(slot); // GemRB.LoadGame → Interface::SetupLoadGame
	svc.enterGame?.(); // GemRB.EnterGame → QF_ENTERGAME
	return slot;
}

/** OnLoad from Start2.py:115–138. GUILOAD.py:135–151 enters after loading. */
export function onLoad(svc) {
	const window = openLoadWindow({
		...svc,
		async loadGame(save) {
			window.setDisabled(true);
			try {
				// The filesystem adapter can settle asynchronously. Only queue entry
				// after Interface::LoadGame has published the restored campaign.
				if (await svc.loadGame(save)) {
					// LoadGamePress (GUILOAD.py:135–151). IWD1 skips the load screen and
					// hands the party formation to a script; every other game starts the
					// load screen, enters the game (HandleFlags closes the windows the load
					// screen opened, :355–359) and hard-ends the old playlist — all three
					// were missing here, so no load screen appeared on the from-ingame
					// path and the previous campaign's music played into the new one.
					if (isIWD1(svc)) svc.setNextScript?.("PartyFormation");
					else {
						svc.startLoadScreen?.(); // LoadScreen.StartLoadScreen ()
						svc.enterGame?.(); // GemRB.EnterGame ()
						svc.hardEndPL?.(); // GemRB.HardEndPL ()
					}
					return;
				}
			} catch (error) {
				Log(
					LogLevel.ERROR,
					"GUILOAD",
					"Could not load save '{}': {}",
					save.getName(),
					error.message,
				);
			}
			window.setDisabled(false);
		},
	});
	return window;
}
