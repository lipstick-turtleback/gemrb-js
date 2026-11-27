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
