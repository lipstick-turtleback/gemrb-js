// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Options.py — the options page IWD2's main menu opens
// (Start.py:173 `SetNextScript("Options")`).
//
// Unlike bg2's StartOpt, this window is GUIOPT 13 with the keyboard-mappings button, and
// it disables the STARTWIN alias while it is up so the menu behind cannot be clicked.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { getScriptingView } from "../../core/GUI/GUIScriptInterface.js";
import {
	openAudioOptions,
	openGameplayOptions,
	openMovieWindow,
	openVideoOptions,
} from "../GUIOPT.js";
import { addGemRBOptionsButton } from "../GUIOPTExtra.js";
import { openKeyOptions } from "../GUIOPTKeys.js";

/** Options.py:13 — the page window, kept for the Return handler. */
let optionsWindow = null;

/** Options.py:15–24 — the two message/character bar windows and the page itself. */
const MESSAGE_BAR_WINDOW = 0;
const CHARACTERS_BAR_WINDOW = 1;
const OPTIONS_WINDOW = 13;
const WINDOW_PACK = "GUIOPT";
/** Options.py:26–34 — control ids, verbatim. */
const VERSION_LABEL = 0x1000000b;
const GRAPHICS_BUTTON = 7;
const SOUND_BUTTON = 8;
const GAMEPLAY_BUTTON = 9;
const RETURN_BUTTON = 11;
const KEYBOARD_BUTTON = 13;
const MOVIES_BUTTON = 14;
/** Options.py:36–47 strrefs. */
const TEXT_GRAPHICS = 17162;
const TEXT_SOUND = 17164;
const TEXT_GAMEPLAY = 17165;
const TEXT_MOVIES = 15415;
const TEXT_KEYBOARD = 33468;
const TEXT_RETURN = 10308;

/**
 * `GetView("STARTWIN")` — the alias Start.py:32 assigns. Upstream indexes the result
 * without a guard and would raise on a missing alias; the port names the miss instead
 * (rule 12) and lets the caller carry on.
 * @param {string} caller the site that asked, for the log line
 * @returns {object|null} the start menu view
 */
function startWinView(caller) {
	const view = getScriptingView("STARTWIN", 0);
	if (!view) {
		Log(LogLevel.WARNING, "iwd2/Options", '{}: GetView("STARTWIN") found nothing', caller);
	}
	return view;
}

/**
 * CloseStartOptions (Options.py:48–51) — re-enable the menu behind the page, then close.
 */
function closeStartOptions() {
	startWinView("CloseStartOptions")?.setDisabled?.(false); // :49
	optionsWindow?.close?.(); // :50
}

/**
 * OnLoad (Options.py:12–61).
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the options page, or null when GUIOPT 13 is unavailable
 */
export function onLoad(svc) {
	// :15–22 — the two bar windows exist only to be dismissed.
	for (const id of [MESSAGE_BAR_WINDOW, CHARACTERS_BAR_WINDOW]) {
		svc.loadWindow?.(id, WINDOW_PACK)?.close?.();
	}

	optionsWindow = svc.loadWindow?.(OPTIONS_WINDOW, WINDOW_PACK); // :24
	if (!optionsWindow) {
		Log(LogLevel.ERROR, "iwd2/Options", "{} window {} is unavailable", WINDOW_PACK, OPTIONS_WINDOW);
		return null;
	}

	// :26–27 — the version label in the page's own corner.
	const versionLabel = optionsWindow.getControl(VERSION_LABEL);
	versionLabel?.setText?.(svc.GEMRB_VERSION ?? ""); // GemRB.Version upstream (FA-44)

	// :29–45 — five page buttons; the keyboard one is upstream's own TODO (:44–45).
	const bind = (id, ref, action) => {
		const button = optionsWindow.getControl(id);
		if (!button) {
			Log(LogLevel.ERROR, "iwd2/Options", "GUIOPT 13 is missing control {}", id);
			return null;
		}
		button.setText?.(svc.getString?.(ref) ?? "");
		button.setAction?.(ControlAction.Click, action);
		return button;
	};
	bind(GRAPHICS_BUTTON, TEXT_GRAPHICS, () => openVideoOptions(svc)); // :36–37
	bind(SOUND_BUTTON, TEXT_SOUND, () => openAudioOptions(svc)); // :38–39
	bind(GAMEPLAY_BUTTON, TEXT_GAMEPLAY, () => openGameplayOptions(svc)); // :40–41
	bind(MOVIES_BUTTON, TEXT_MOVIES, () => openMovieWindow(svc)); // :42–43
	bind(KEYBOARD_BUTTON, TEXT_KEYBOARD, () => openKeyOptions(svc)); // :44–45

	// :47–52 — Return closes the page and gives the menu back.
	const returnButton = optionsWindow.getControl(RETURN_BUTTON);
	if (returnButton) {
		returnButton.setText?.(svc.getString?.(TEXT_RETURN) ?? "");
		returnButton.setAction?.(ControlAction.Click, () => closeStartOptions());
		returnButton.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // :52 MakeEscape
	} else {
		Log(LogLevel.ERROR, "iwd2/Options", "GUIOPT 13 has no Return button");
	}

	// :54–56 — the GemRB extras button sits on the keyboard button's frame.
	const keyboardButton = optionsWindow.getControl(KEYBOARD_BUTTON);
	if (keyboardButton) {
		// KeyboardButton.GetFrame () is the View_GetFrame binding. CHU-39: a View has no `getFrame`, so
		// the optional call answered undefined and AddGemRBOptionsButton threw on `frame.x`.
		addGemRBOptionsButton(
			optionsWindow,
			svc.View_GetFrame(keyboardButton),
			0,
			60,
			"GBTNLRG2",
			0,
			svc,
		);
	}

	// :58–59 — the page takes focus and the menu behind it stops taking clicks.
	optionsWindow.focus?.();
	startWinView("OnLoad")?.setDisabled?.(true);
	return optionsWindow;
}

/** The module's page window (Options.py:13), for tests. */
export function getOptionsWindow() {
	return optionsWindow;
}
