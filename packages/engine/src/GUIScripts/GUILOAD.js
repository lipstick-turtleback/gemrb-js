// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUILOAD.py — the load-game list window.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow, WindowFlags } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { setTimer } from "../core/Interface.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { isBG1, isBG2OrEE, isIWD1, maxPartySize, portraitStride } from "./GameCheck.js";
import { saveTime } from "./GUISAVE.js";

const ROWS = 4;
const LOAD = 15590;
const DELETE = 13957;
const CANCEL = 13727;
const DELETE_PROMPT = 15305;

/** A refused host load leaves the current selection available for retry. */
async function loadSelectedSlot(save, loadSlot, restore) {
	try {
		if ((await loadSlot(save)) !== false) return;
		Log(LogLevel.WARNING, "GUILOAD", "Load declined for '{}'", save.getName());
	} catch (error) {
		Log(LogLevel.ERROR, "GUILOAD", "Could not load '{}': {}", save.getName(), error);
	}
	restore();
}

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
	{
		saves,
		getString,
		loadConfirmation,
		onLoad,
		deleteSaveGame,
		loadWindow,
		quitGame,
		loadReplacesSession,
		formatDate = (date) => date,
		maxPartySize = 6,
	},
) {
	// GUILOAD.py:55–56,99–100 — the portrait block is `min(6, MAX_PARTY_SIZE)` wide, from
	// the `MaxPartySize` variable (GameCheck.py:13), not a constant 6 (SVL-2, r2104); the
	// arithmetic's one home is GameCheck's `portraitStride` (RV59-2, r2153).
	const stride = portraitStride(maxPartySize);
	const cancel = window.getControl(34);
	const scrollbar = window.getControl(25);
	let loadPending = false;
	cancel.setText(getString(CANCEL));
	cancel.setAction(ControlAction.Click, () => window.close());
	cancel.makeEscape(); // GUILOAD.py:34
	/** DeleteGamePress / DeleteGameConfirm (GUILOAD.py:177–216). */
	const deleteGamePress = (button) => {
		const topIndex = scrollbar.value;
		const save = saves[topIndex + button.value];
		if (!save) {
			Log(LogLevel.WARNING, "GUILOAD", "DeleteGamePress: no save in row {}", button.value);
			return;
		}
		if (!deleteSaveGame) {
			Log(LogLevel.ERROR, "GUILOAD", "DeleteGamePress: no deleteSaveGame seam");
			return;
		}
		const confirmWindow = loadWindow?.(1, "GUILOAD");
		if (!confirmWindow) {
			Log(LogLevel.ERROR, "GUILOAD", "DeleteGamePress: the GUILOAD:1 prompt is unavailable");
			return;
		}
		confirmWindow.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
		confirmWindow.getControl(0).setText(getString(DELETE_PROMPT));
		const remove = confirmWindow.getControl(1);
		remove.setText(getString(DELETE));
		remove.setValue(button.value);
		const dismiss = confirmWindow.getControl(2);
		dismiss.setText(getString(CANCEL));
		const closePrompt = () => {
			confirmWindow.close();
			window.focus();
		};
		dismiss.setAction(ControlAction.Click, closePrompt);
		dismiss.makeEscape(); // GUILOAD.py:214
		remove.setAction(ControlAction.Click, async () => {
			remove.setDisabled(true);
			dismiss.setDisabled(true);
			try {
				// GemRB deletes synchronously (GUILOAD.py:181–183). The host
				// transaction may be asynchronous, so leave the row until it commits.
				if (!(await deleteSaveGame(save))) {
					Log(
						LogLevel.WARNING,
						"GUILOAD",
						"DeleteGameConfirm: could not delete {}",
						save.getName(),
					);
					return;
				}
				const pos = saves.indexOf(save);
				if (pos >= 0) saves.splice(pos, 1);
				if (!window.manager?.isOpenWindow(window)) return;
				scrollbar.bindDictVariable("TopIndex", Math.max(0, topIndex - 1), [
					0,
					Math.max(0, saves.length - ROWS),
				]);
				// GUILOAD.py:185–187 rebinds the scrollbar. Refresh even when
				// TopIndex stays at zero so labels and actions describe the same slot.
				update();
				if (confirmWindow.manager?.isOpenWindow(confirmWindow)) closePrompt();
			} catch (error) {
				Log(LogLevel.ERROR, "GUILOAD", "DeleteGameConfirm: {}: {}", save.getName(), error);
			} finally {
				if (confirmWindow.manager?.isOpenWindow(confirmWindow)) {
					remove.setDisabled(false);
					dismiss.setDisabled(false);
				}
			}
		});
		confirmWindow.displayModal(ModalShadow.Gray);
	};
	const loadFromList = (save) => {
		loadPending = true;
		cancel.setDisabled(true);
		update();
		void loadSelectedSlot(save, onLoad, () => {
			loadPending = false;
			cancel.setDisabled(false);
			update();
		});
	};
	const rows = Array.from({ length: ROWS }, (_, row) => {
		const load = window.getControl(26 + row);
		const remove = window.getControl(30 + row);
		const preview = window.getControl(1 + row);
		const portraits = Array.from({ length: stride }, (_, i) =>
			window.getControl(40 + row * stride + i),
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
					// GUILOAD.py:112–114,135–138 — the confirmation's Load button is *always*
					// AbandonGame: `GemRB.QuitGame()` then the timer-deferred LoadGamePress,
					// because a live campaign must be torn down by HandleFlags
					// (Interface.cpp:819–838) before the save replaces it; the deferred call
					// then finds no "GC" view and loads inline. The port used to call onLoad
					// directly, which skipped the tear-down on every mid-game load (SVL-1).
					openLoadMsgWindow(confirmation, save, getString, (target) =>
						abandonGame(target, quitGame, onLoad),
					);
				} else Log(LogLevel.ERROR, "GUILOAD", "GUIOPT load confirmation is unavailable");
			} else if (loadReplacesSession) loadFromList(save);
			else onLoad(save); // not ingame: LoadGamePress loads at once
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
			const enabled = save && !loadPending;
			row.load.setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
			// GUILOAD.py:81–88 Button2 — empty rows cannot be deleted.
			row.remove.setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
			row.name.setText(save?.getName() ?? "");
			row.date.setText(save ? formatDate(save.getGameDate(), save) : ""); // GUILOAD.py:75–78
			row.preview.setPicture(save?.getPreview() ?? null);
			for (const [index, portrait] of row.portraits.entries()) {
				portrait.setPicture(save?.getPortrait(index) ?? null);
			}
		}
	};
	const top = Math.max(0, saves.length - ROWS);
	// GUILOAD.py:63–64 — SetVarAssoc ("TopIndex", TopIndex, 0, TopIndex): the position lives in
	// the shared dictionary (the action bar reads the same TopIndex). The port only set the
	// control's value (CHU-81).
	scrollbar.bindDictVariable("TopIndex", top, [0, top]);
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
	// The returned promise is the seam `loadSelectedSlot` reads: its prompt is restored only
	// when the deferred LoadGamePress reports a declined load, which is how a refused host
	// navigation returns to the confirmation (GUILOAD.py:146–151; r2104, SVL-1). A rejection
	// is logged here (rule 12) and read as "declined", never left unhandled.
	return new Promise((resolve) => {
		setTimer(() => resolve(onLoad(save)), 0, 0);
	}).catch((error) => {
		Log(LogLevel.ERROR, "GUILOAD", "Deferred LoadGamePress failed: {}", error?.message ?? error);
		return false;
	});
}

/**
 * OpenLoadMsgWindow (GUILOAD.py:107–133). The host can replace the full session
 * when loading, so that path does not need the old game to keep ticking.
 */
function openLoadMsgWindow(window, save, getString, loadSlot) {
	window.setFlags(WindowFlags.Borderless, BitOp.OR);
	const load = window.getControl(0);
	const cancel = window.getControl(1);
	load.setText(getString(LOAD));
	load.makeDefault();
	cancel.setText(getString(CANCEL));
	cancel.setAction(ControlAction.Click, () => window.close());
	cancel.makeEscape();
	load.setAction(ControlAction.Click, () => {
		load.setDisabled(true);
		cancel.setDisabled(true);
		void loadSelectedSlot(save, loadSlot, () => {
			load.setDisabled(false);
			cancel.setDisabled(false);
		});
	});
	window.getControl(3).setText(getString(19531));
	window.setFocused(load);
	window.displayModal(ModalShadow.Gray);
}

/** ScrollBarUpdated's slot date (GUILOAD.py:75–78): BG1 prefixes the chapter title
 * (string 16202 + CHAPTER0 token) and ". "; every other game shows the plain date. Port deviation
 * (rule 25; SAVECHAPTER-1): BG2 names the save's chapter, as its Save page does. */
export function loadSlotDate(svc, date, save = null) {
	if (isBG2OrEE(svc) && save?.getChapter?.() != null) return saveTime(svc, save, svc);
	if (!isBG1(svc)) return date;
	const chapter = Math.trunc(Number(svc.GetToken?.("CHAPTER0") ?? 0)) || 0;
	return `${svc.getString(16202 + chapter)}. ${date}`;
}

/** OnLoad (GUILOAD.py:22–67) — the load screen. No pause and no top-window law:
 * upstream loads the pack window directly (LoadWindow = GemRB.LoadWindow(0,
 * "GUILOAD")), like GUISAVE.py. */
export function openLoadWindow(svc, { afterGameOver = false } = {}) {
	svc.SetToken?.("SaveDir", "save"); // GUICommon.py:723–729
	const window = svc.loadWindow(0, "GUILOAD");
	if (!window) {
		Log(LogLevel.ERROR, "GUIScript", "OpenLoadWindow: the GUILOAD pack is unavailable");
		return null;
	}
	// GUILOAD.py:133–137 — "are we ingame?" is `GemRB.GetView ("GC")`, the same probe
	// LoadGamePress uses for its abandon confirmation; the host boolean that stood in
	// for it is gone (rule 13).
	const inGame = Boolean(svc.getView?.("GC"));
	bindLoadWindow(window, {
		saves: svc.getSaveGames?.() ?? [],
		getString: svc.getString,
		// LoadGamePress's abandon confirmation (GUILOAD.py:107–133): GUIOPT:4.
		loadConfirmation: !afterGameOver && inGame ? () => svc.loadWindow(4, "GUIOPT") : null,
		onLoad: svc.loadGame,
		loadReplacesSession: inGame,
		// AbandonGame's GemRB.QuitGame (GUILOAD.py:113) — reachable exactly when the
		// confirmation is (ingame), see the abandoned-path comment in bindLoadWindow.
		quitGame: svc.quitGame,
		maxPartySize: maxPartySize(svc),
		// DeleteGamePress/DeleteGameConfirm (GUILOAD.py:177–192,200–217): GemRB.DeleteSaveGame
		// and the GUILOAD:1 prompt window (GemRB.LoadWindow).
		deleteSaveGame: svc.deleteSaveGame,
		loadWindow: svc.loadWindow,
		formatDate: (date, save) => loadSlotDate(svc, date, save),
	});
	// A host replacing the session retains game over until the save is opened.
	if (afterGameOver) window.displayModal(ModalShadow.Gray);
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
				// GemRB.LoadGame (GUIScript.cpp:324–331) only queues the save; the engine
				// binding returns true at once and HandleFlags loads it, holding QF_ENTERGAME
				// until it settles (BO-6). The await serves the host's page-reload seam (r1314),
				// whose answer decides whether this session should enter at all.
				if (await svc.loadGame(save)) {
					// LoadGamePress (GUILOAD.py:135–151). IWD1 skips the load screen and
					// hands the party formation to a script; every other game starts the
					// load screen, enters the game (HandleFlags closes the windows the load
					// screen opened, Interface.cpp:852–854) and hard-ends the old playlist — all three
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
