// SPDX-License-Identifier: GPL-2.0-or-later

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";

const ROWS = 4;
const PORTRAITS = 6;
const LOAD = 15590;
const DELETE = 13957;
const CANCEL = 13727;

/** OnLoad / ScrollBarUpdated / LoadGamePress (GUILOAD.py:22–105,135–150), BG2. */
export function bindLoadWindow(window, { saves, getString, loadConfirmation, onLoad }) {
	const cancel = window.getControl(34);
	const scrollbar = window.getControl(25);
	cancel.setText(getString(CANCEL));
	cancel.setAction(ControlAction.Click, () => window.close());
	cancel.setHotKey(GEM_KEY.ESCAPE);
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
				if (confirmation) openLoadMsgWindow(confirmation, save, getString, onLoad);
				else Log(LogLevel.ERROR, "GUILOAD", "GUIOPT load confirmation is unavailable");
			} else onLoad(save);
		});
		// The current host mounts the game data read-only.
		remove.setText(getString(DELETE));
		remove.setState(ButtonState.DISABLED);
		for (const button of [preview, ...portraits]) {
			button.setState(ButtonState.LOCKED);
			button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		}
		return {
			load,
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

/** OpenLoadMsgWindow (GUILOAD.py:107–133). Escape follows Window::OnKeyPress. */
function openLoadMsgWindow(window, save, getString, onLoad) {
	const load = window.getControl(0);
	const cancel = window.getControl(1);
	load.setText(getString(LOAD));
	load.setAction(ControlAction.Click, () => onLoad(save));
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
					svc.enterGame();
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
