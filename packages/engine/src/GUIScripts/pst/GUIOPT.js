// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIOPT.py — PST's options pages (GUIOPT winpack).
//
// Upstream's file header lists the packs it drives (:8–17): 0 the "peacock tail" main
// window, 1 video, 2/3/4 message windows (one/two/three buttons), 5 audio, 6 gameplay,
// 8 feedback, 9 autopause — plus GUIKEYS 0 for the key map and GUIMOVIE 0 for the movie
// list. Every sub-page binds its controls through `GUIOPTControls` and closes through
// `showOptionsDialog` (Done 1403 / Cancel 4196, GUIOPTControls.py:15–17; PST's `Cancel` variable 0/1), which is
// where the port's `optHelpText` / `optBuddyLabel` / `hasMouseOver` additions come from.
//
// Four PST-specific shapes:
//  - **the main page pauses once and force-saves the config** (`GamePause(1, 1)`, then
//    `SaveConfig`, :34–35) and closes a container window that may be open (:37);
//  - **the Load Game button is whitespace-normalised** because the German strref has two
//    spaces (" ".join(GetString(2592).split()), :52–54);
//  - **audio cancel restores the saved volumes** from a module dictionary (:125, :133–140);
//  - **the key-map page is data-driven**: a literal `key_list` of (label, key) pairs,
//    60 rows a page, section headers where the key is None (:339–417).
//
// `svc` seams: loadWindow, getView, getString, getVar, setVar, setToken, gamePause,
// saveConfig, updateVolume, SetGamma, updateTooltipDelay, setMouseScrollSpeed, quitGame,
// setNextScript, playMovie, version, gs, helpControl.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../../core/GUI/Window.js";
import {
	controlSetColor,
	controlSetVarAssoc,
	tableGetValue,
	textAreaSetOptions,
} from "../../plugins/GUIScript/GUIScript.js";
import { colorFromPy } from "../../plugins/GUIScript/PythonConversions.js";
import { closeContainerWindow } from "../Container.js";
import {
	createTopWinLoader,
	openWindowOnce,
	toggleAlwaysRun,
	toggleWindow,
} from "../GUICommonWindows.js";
import {
	optBuddyLabel,
	optButton,
	optCheckbox,
	optHelpText,
	optSlider,
	showOptionsDialog,
} from "../GUIOPTControls.js";
import { addGemRBOptionsButton } from "../GUIOPTExtra.js";
import { openSaveWindow } from "./GUISAVE.js";

/** ie_sounds.py:63–64 — the two volume groups PST's audio page refreshes. */
const GEM_SND_VOL_MUSIC = 1;
const GEM_SND_VOL_AMBIENTS = 2;

/** GUIOPT.py:125 — the audio page's cancel snapshot, a module global upstream. */
const savedAudioOptions = new Map();

/** GUIOPT.py:339–356 — the literal key map: (action label, key), None = a section head. */
export const KEY_LIST = [
	["GemRB", null],
	["Grab pointer", "^G"],
	["Toggle fullscreen", "^F"],
	["Enable cheats", "^T"],
	["", null],

	["IE", null],
	["Open Inventory", "I"],
	["Open Priest Spells", "P"],
	["Open Mage Spells", "S"],
	["Pause Game", "SPC"],
	["Select Weapon", ""],
	["", null],
];
export const KEYS_PAGE_SIZE = 60; // :356
export const KEYS_PAGE_COUNT = Math.floor((KEY_LIST.length - 1) / KEYS_PAGE_SIZE) + 1; // :357

/** GUIOPT.py:419 — the row whose two labels are highlighted (None = none yet). */
let lastKeyAction = null;

/**
 * TrySavingConfiguration (GUIOPT.py:88–90) — the pages persist their live changes on every
 * close. Upstream `print`s on failure; the port logs (rule 12).
 * @param {object} svc the GUI-script facade
 */
export function trySavingConfiguration(svc) {
	if (svc?.saveConfig?.() === false) {
		Log(LogLevel.ERROR, "pst/GUIOPT", "TrySavingConfiguration: could not write the config");
	}
}

/**
 * InitOptionsWindow (GUIOPT.py:32–84) — the "peacock tail" main page.
 * @param {object} svc the GUI-script facade
 * @param {object} window GUIOPT 0
 */
export function initOptionsWindow(svc, window) {
	svc.gamePause?.(1, 1); // :34
	trySavingConfiguration(svc); // :35
	closeContainerWindow(svc); // :37

	const configOptButton = (button, strref, action) => {
		if (!button) {
			Log(LogLevel.WARNING, "pst/GUIOPT", "InitOptionsWindow: missing button for {}", strref);
			return;
		}
		button.setText(svc.getString(strref)); // :40
		button.setAction(ControlAction.Click, action); // :41
	};

	configOptButton(window.getControl(0), 28638, () => window.close()); // :44 Return to Game
	configOptButton(window.getControl(1), 2595, () => openQuitMsgWindow(svc)); // :47 Quit Game
	// :51–55 — Load Game, whitespace-normalised for the German strref.
	const loadButton = window.getControl(2);
	const loadGameString = svc.getString(2592);
	const squished = loadGameString.split(/\s+/).filter(Boolean).join(" ");
	loadButton?.setText(squished);
	loadButton?.setAction(ControlAction.Click, () => openLoadMsgWindow(svc));
	configOptButton(window.getControl(3), 20639, () => openSaveWindow(svc)); // :58 Save Game
	configOptButton(window.getControl(4), 28781, () => openVideoOptionsWindow(svc)); // :61
	configOptButton(window.getControl(5), 29720, () => openAudioOptionsWindow(svc)); // :64
	configOptButton(window.getControl(6), 29722, () => openGameplayOptionsWindow(svc)); // :67
	configOptButton(window.getControl(7), 29723, () => openKeyboardMappingsWindow(svc)); // :70
	configOptButton(window.getControl(9), 38156, () => openMoviesWindow(svc)); // :73 Movies

	const version = window.getControl(0x10000007); // :76
	if (version)
		version.setText(String(svc.GEMRB_VERSION ?? "")); // GemRB.Version upstream (FA-44)
	else Log(LogLevel.WARNING, "pst/GUIOPT", "InitOptionsWindow: no version label (0x10000007)");

	// :80–81 — the GemRB options button is sized from the Audio button's frame.
	const audioButton = window.getControl(5);
	if (audioButton) addGemRBOptionsButton(window, audioButton.frame, 115, 80, "OSSAVE", 0, svc);
	else Log(LogLevel.WARNING, "pst/GUIOPT", "InitOptionsWindow: no Audio button to anchor on");
}

/**
 * ToggleOptionsWindow / OpenOptionsWindow (GUIOPT.py:85–86) — the two top-window loaders,
 * rebuilt per call because the Python module-level values are closures over `GemRB`.
 * @param {object} svc the GUI-script facade
 */
export function toggleOptionsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		0,
		"GUIOPT",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initOptionsWindow(svc, window),
	)(button);
}

export function openOptionsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		0,
		"GUIOPT",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initOptionsWindow(svc, window),
	)(button);
}

/**
 * OpenVideoOptionsWindow (GUIOPT.py:94–116) — brightness/gamma and the three blit toggles;
 * the gamma slider takes effect as it moves.
 */
export function openVideoOptionsWindow(svc) {
	const window = svc.loadWindow(1, "GUIOPT"); // :100
	viewAddAlias(window, "SUB_WIN", 0); // :101
	window.setEventHandler(WindowAction.Closed, () => trySavingConfiguration(svc)); // :97–102

	const controls = { ...svc, helpControl: 9 };
	optHelpText(window, controls, 9, 31052); // :104
	optSlider(window, controls, {
		id: 1,
		label: 10,
		name: 31234,
		help: 31431,
		variable: "Brightness Correction",
		onChange: () => gammaFeedback(svc, window, 31431),
	}); // :108
	optSlider(window, controls, {
		id: 2,
		label: 11,
		name: 31429,
		help: 31459,
		variable: "Gamma Correction",
		onChange: () => gammaFeedback(svc, window, 31459),
	}); // :109
	optCheckbox(window, controls, {
		id: 6,
		label: 15,
		name: 30898,
		help: 31221,
		variable: "SoftBlt",
	});
	optCheckbox(window, controls, {
		id: 4,
		label: 13,
		name: 30896,
		help: 31216,
		variable: "SoftMirrorBlt",
	});
	optCheckbox(window, controls, {
		id: 5,
		label: 14,
		name: 30897,
		help: 31220,
		variable: "SoftSrcKeyBlt",
	}); // :111–113
	showOptionsDialog(window, controls, { done: 7, cancel: 8 }); // :105–106
	window.displayModal(ModalShadow.Gray); // :115
	return window;
}

/**
 * GammaFeedback (GUIOPT.py:118–121) — show the slider's help line and re-apply the gamma:
 * brightness is the raw value / 5 (0–40) and contrast / 20 (0–5), the ranges
 * `GemRB.SetGamma` validates (GUIScript.cpp:10930–10950).
 */
export function gammaFeedback(svc, window, feedbackRef) {
	window.getControl(9)?.setText(svc.getString(feedbackRef)); // :119
	const brightness = ((svc.getVar?.("Brightness Correction") ?? 0) / 5) | 0;
	const contrast = ((svc.getVar?.("Gamma Correction") ?? 0) / 20) | 0;
	svc.SetGamma?.(Math.max(0, Math.min(40, brightness)), Math.max(0, Math.min(5, contrast))); // :120
}

/**
 * OpenAudioOptionsWindow (GUIOPT.py:127–162) — five volume sliders and three processing
 * toggles; Cancel restores the snapshot taken when the page opened (:145–146).
 */
export function openAudioOptionsWindow(svc) {
	const window = svc.loadWindow(5, "GUIOPT"); // :130
	viewAddAlias(window, "SUB_WIN", 0); // :131

	window.setEventHandler(WindowAction.Closed, () => {
		if (svc.getVar?.("Cancel") === 1) {
			for (const [k, v] of savedAudioOptions) svc.setVar?.(k, v); // :136–137
			updateVolume(svc, window, 31210); // :138
		}
		trySavingConfiguration(svc);
	}); // :133–142

	for (const variable of [
		"Volume Ambients",
		"Volume SFX",
		"Volume Voices",
		"Volume Music",
		"Volume Movie",
		"Sound Processing",
		"Music Processing",
	]) {
		savedAudioOptions.set(variable, svc.getVar?.(variable) ?? 0); // :145–146
	}

	const controls = { ...svc, helpControl: 9 };
	optHelpText(window, controls, 9, 31210); // :148
	optSlider(window, controls, {
		id: 1,
		label: 10,
		name: 31460,
		help: 31227,
		variable: "Volume Ambients",
		onChange: () => updateVolume(svc, window, 31227),
	}); // :152
	optSlider(window, controls, {
		id: 2,
		label: 11,
		name: 31466,
		help: 31228,
		variable: "Volume SFX",
		onChange: () => updateVolume(svc, window, 31228),
	}); // :153
	optSlider(window, controls, {
		id: 3,
		label: 12,
		name: 31467,
		help: 31226,
		variable: "Volume Voices",
		onChange: () => updateVolume(svc, window, 31226),
	}); // :154
	optSlider(window, controls, {
		id: 4,
		label: 13,
		name: 31468,
		help: 31225,
		variable: "Volume Music",
		onChange: () => updateVolume(svc, window, 31225),
	}); // :155
	optSlider(window, controls, {
		id: 5,
		label: 14,
		name: 31469,
		help: 31229,
		variable: "Volume Movie",
		onChange: () => updateVolume(svc, window, 31229),
	}); // :156
	optCheckbox(window, controls, {
		id: 6,
		label: 15,
		name: 30900,
		help: 31224,
		variable: "Environmental Audio",
	}); // :158
	optCheckbox(window, controls, {
		id: 16,
		label: 17,
		name: 63242,
		help: 63244,
		variable: "Sound Processing",
	}); // :159
	optCheckbox(window, controls, {
		id: 18,
		label: 19,
		name: 63243,
		help: 63247,
		variable: "Music Processing",
	}); // :160
	showOptionsDialog(window, controls, { done: 7, cancel: 8 }); // :149–150
	window.displayModal(ModalShadow.Gray); // :162
	return window;
}

/**
 * UpdateVolume (GUIOPT.py:164–169) — show the slider's help line and re-apply the music and
 * ambient volumes (the two groups `GemRB.UpdateVolume` takes).
 */
export function updateVolume(svc, window, volumeRef) {
	window.getControl(9)?.setText(svc.getString(volumeRef)); // :166–167
	svc.updateVolume?.(GEM_SND_VOL_MUSIC); // :168
	svc.updateVolume?.(GEM_SND_VOL_AMBIENTS); // :169
}

/** OpenGameplayOptionsWindow (GUIOPT.py:173–202). */
export function openGameplayOptionsWindow(svc) {
	const window = svc.loadWindow(6, "GUIOPT"); // :176
	viewAddAlias(window, "SUB_WIN", 0); // :177
	window.setEventHandler(WindowAction.Closed, () => trySavingConfiguration(svc)); // :179–182

	const controls = { ...svc, helpControl: 12 };
	optHelpText(window, controls, 12, 31212); // :184
	// :189–192 — Tooltips uses factor 1 (the last argument upstream) and re-applies the delay.
	optSlider(window, controls, {
		id: 1,
		label: 13,
		name: 31481,
		help: 31232,
		variable: "Tooltips",
		onChange: () => updateTooltips(svc, window),
	});
	optSlider(window, controls, {
		id: 2,
		label: 14,
		name: 31482,
		help: 31230,
		variable: "Mouse Scroll Speed",
		onChange: () => updateMouseSpeed(svc, window),
	});
	optSlider(window, controls, {
		id: 3,
		label: 15,
		name: 31480,
		help: 31231,
		variable: "Keyboard Scroll Speed",
	});
	optSlider(window, controls, {
		id: 4,
		label: 16,
		name: 31479,
		help: 31233,
		variable: "Difficulty Level",
	});
	optCheckbox(window, controls, {
		id: 5,
		label: 17,
		name: 31217,
		help: 31222,
		variable: "Always Dither",
	}); // :194
	optCheckbox(window, controls, { id: 6, label: 18, name: 31218, help: 31223, variable: "Gore" }); // :195
	optCheckbox(window, controls, {
		id: 22,
		label: 23,
		name: 62418,
		help: 62419,
		variable: "Always Run",
		onPress: () => toggleAlwaysRun(svc),
	}); // :196
	pstOptButton(svc, window, 12, 31213, 8, 20, 31478, () => openFeedbackOptionsWindow(svc)); // :198
	pstOptButton(svc, window, 12, 31214, 9, 21, 31470, () => openAutopauseOptionsWindow(svc)); // :199
	showOptionsDialog(window, controls, { done: 10, cancel: 11 }); // :186–187
	window.displayModal(ModalShadow.Gray); // :201
	return window;
}

/** UpdateTooltips (GUIOPT.py:204–206) — help line plus `GemRB.UpdateTooltipDelay`. */
export function updateTooltips(svc, window) {
	window.getControl(12)?.setText(svc.getString(31232)); // :205
	svc.UpdateTooltipDelay?.(); // :206
}

/** UpdateMouseSpeed (GUIOPT.py:208–210) — help line plus the live edge-scroll speed. */
export function updateMouseSpeed(svc, window) {
	window.getControl(12)?.setText(svc.getString(31230)); // :209
	svc.SetMouseScrollSpeed?.(svc.getVar?.("Mouse Scroll Speed") ?? 0); // :210
}

/** OpenFeedbackOptionsWindow (GUIOPT.py:214–240) — the "states / misc" feedback page. */
export function openFeedbackOptionsWindow(svc) {
	const window = svc.loadWindow(8, "GUIOPT"); // :217
	viewAddAlias(window, "SUB_WIN", 1); // :218
	// :219 — the circle slider is the GUI feedback level minus one.
	svc.setVar?.("Circle Feedback", (svc.getVar?.("GUI Feedback Level") ?? 1) - 1);

	const controls = { ...svc, helpControl: 9 };
	optHelpText(window, controls, 9, 31213); // :221
	optSlider(window, controls, {
		id: 1,
		label: 10,
		name: 37463,
		help: 37411,
		variable: "Circle Feedback",
		onChange: () => updateMarkerFeedback(svc),
	}); // :225
	optSlider(window, controls, {
		id: 2,
		label: 11,
		name: 37586,
		help: 37447,
		variable: "Locator Feedback Level",
	}); // :226
	optSlider(window, controls, {
		id: 20,
		label: 21,
		name: 54879,
		help: 54878,
		variable: "Selection Sounds Frequency",
	}); // :227
	optSlider(window, controls, {
		id: 22,
		label: 23,
		name: 55012,
		help: 54880,
		variable: "Command Sounds Frequency",
	}); // :228
	// :234–238 — five bits of the same mask, in PST's own order.
	for (const [id, label, name, help, bit] of [
		[6, 15, 37594, 37460, 8],
		[17, 19, 37596, 37462, 32],
		[3, 12, 37588, 37453, 1],
		[4, 13, 37590, 37457, 2],
		[5, 14, 37592, 37458, 64],
	]) {
		optCheckbox(window, controls, { id, label, name, help, variable: "Effect Text Level", bit });
	}
	showOptionsDialog(window, controls, { done: 7, cancel: 8 }); // :222–223
	window.displayModal(ModalShadow.Gray); // :240
	return window;
}

/** UpdateMarkerFeedback (GUIOPT.py:242–243) — store the GUI feedback level back. */
export function updateMarkerFeedback(svc) {
	svc.setVar?.("GUI Feedback Level", (svc.getVar?.("Circle Feedback") ?? 0) + 1);
}

/** OpenAutopauseOptionsWindow (GUIOPT.py:247–266) — seven bits of `Auto Pause State`. */
export function openAutopauseOptionsWindow(svc) {
	const window = svc.loadWindow(9, "GUIOPT"); // :250
	viewAddAlias(window, "SUB_WIN", 1); // :251

	const controls = { ...svc, helpControl: 1 };
	optHelpText(window, controls, 1, 31214); // :253
	// :258–264 — "checkboxes OR the values if they associate to the same variable".
	for (const [id, label, name, help, bit] of [
		[2, 9, 37598, 37688, 4],
		[3, 10, 37681, 37689, 8],
		[4, 11, 37682, 37690, 16],
		[5, 12, 37683, 37691, 2],
		[6, 13, 37684, 37692, 1],
		[7, 14, 37685, 37693, 32],
		[8, 15, 37686, 37694, 64],
	]) {
		optCheckbox(window, controls, { id, label, name, help, variable: "Auto Pause State", bit });
	}
	showOptionsDialog(window, controls, { done: 16, cancel: 17 }); // :254–255
	window.displayModal(ModalShadow.Gray); // :266
	return window;
}

/** OpenLoadMsgWindow (GUIOPT.py:271–288) — "loading destroys the current game" (GUIOPT 3). */
export function openLoadMsgWindow(svc) {
	const window = svc.loadWindow(3, "GUIOPT"); // :272
	optButton(window, svc, 0, 28648, () => loadGame(svc)); // :275–277 Load
	optButton(window, svc, 1, 4196, () => window.close()); // :280–282 Cancel
	const text = window.getControl(3); // :285
	text?.setText(svc.getString(39432)); // :286
	window.displayModal(ModalShadow.Gray); // :288
	return window;
}

/** LoadGame (GUIOPT.py:291–293) — drop the running game and go to the load screen. */
export function loadGame(svc) {
	svc.quitGame?.(); // :292
	svc.setNextScript?.("GUILOAD"); // :293
}

/** OpenQuitMsgWindow (GUIOPT.py:299–327) — save/quit/cancel (GUIOPT 4). */
export function openQuitMsgWindow(svc) {
	const window = svc.loadWindow(4, "GUIOPT"); // :300
	const save = optButton(window, svc, 0, 28645, () => saveGame(svc)); // :303–305 Save
	// :306–309 — saving needs a live game view ("GC"); without it the button is disabled.
	if (save) save.setState(svc.getView?.("GC") ? ButtonState.ENABLED : ButtonState.DISABLED);
	optButton(window, svc, 1, 2595, () => quitGame(svc)); // :312–314 Quit Game
	const cancel = optButton(window, svc, 2, 4196, () => window.close()); // :317–319 Cancel
	cancel?.makeEscape(); // :320 MakeEscape (CHU-61)
	const text = window.getControl(3); // :323
	text?.setText(svc.getString(39430)); // :324 — "or 39431, cannot be saved atm"
	window.displayModal(ModalShadow.Gray); // :326
	return window;
}

/** QuitGame (GUIOPT.py:329–331) — quit and hand the next launch to `Start`. */
export function quitGame(svc) {
	svc.quitGame?.();
	svc.setNextScript?.("Start");
}

/** SaveGame (GUIOPT.py:333–335) — flip `QuitAfterSave` and open PST's save page. */
export function saveGame(svc) {
	svc.setVar?.("QuitAfterSave", 1); // :334
	openSaveWindow(svc); // :335
}

/**
 * OpenKeyboardMappingsWindow (GUIOPT.py:359–383) — GUIKEYS 0: Default (49051, unbound),
 * Done (1403, default), Cancel (4196, escape) and the first page of the key list.
 */
export function openKeyboardMappingsWindow(svc) {
	lastKeyAction = null; // :362
	const window = svc.loadWindow(0, "GUIKEYS"); // :364
	const def = window.getControl(3); // :367
	def?.setText(svc.getString(49051)); // :368 — upstream leaves OnPress commented out
	const done = window.getControl(4); // :372
	done?.setText(svc.getString(1403));
	done?.setAction(ControlAction.Click, () => window.close());
	done?.makeDefault(); // :375 MakeDefault (CHU-61)
	const cancel = window.getControl(5); // :378
	cancel?.setText(svc.getString(4196));
	cancel?.setAction(ControlAction.Click, () => window.close());
	cancel?.makeEscape(); // :381 MakeEscape (CHU-61)
	keysSetupPage(svc, window, 0); // :383
	return window;
}

/**
 * keys_setup_page (GUIOPT.py:385–416) — fill one 60-row page: the page label's tokens, then
 * for every row either a section header (key None: blank key cell + coloured label) or the
 * key and its action label, both bound to `KeyAction`.
 */
export function keysSetupPage(svc, window, pageno) {
	const page = window.getControl(0x10000001); // :387
	svc.SetToken?.("PAGE", String(pageno + 1)); // :388
	svc.SetToken?.("NUMPAGES", String(KEYS_PAGE_COUNT)); // :389
	page?.setText(svc.getString(49053)); // :390

	for (let i = 0; i < KEYS_PAGE_SIZE; i++) {
		const row = KEY_LIST[pageno * KEYS_PAGE_SIZE + i]; // :392–397
		const label = row ? row[0] : "";
		const key = row ? row[1] : null;
		const keyCell = window.getControl(0x10000005 + i); // :401 / :408
		const nameCell = window.getControl(0x10000041 + i); // :404 / :413
		if (key == null) {
			// :399–406 — a section header: cyan text, no key binding.
			keyCell?.setText("");
			nameCell?.setText(label);
			if (nameCell) controlSetColor(svc.gs, nameCell, colorFromPy({ r: 0, g: 255, b: 255 }));
			continue;
		}
		keyCell?.setText(key);
		nameCell?.setText(label);
		for (const cell of [keyCell, nameCell]) {
			if (cell) controlSetVarAssoc(svc.gs, cell, "KeyAction", i); // :411, :416
		}
	}
}

/**
 * OnActionLabelPress (GUIOPT.py:420–436) — highlight the pressed row yellow and repaint the
 * previous one white. Not bound by `keys_setup_page` (upstream leaves both OnPress lines
 * commented out, :410/:415); the function is kept for the future binding.
 * @param {object} svc the GUI-script facade
 * @param {object} window GUIKEYS 0
 */
export function onActionLabelPress(svc, window) {
	const i = svc.getVar?.("KeyAction") ?? 0; // :423
	const white = colorFromPy({ r: 255, g: 255, b: 255 });
	if (lastKeyAction != null) {
		// :425–429 — the previous row goes back to white.
		const keyCell = window.getControl(0x10000005 + lastKeyAction);
		const nameCell = window.getControl(0x10000041 + lastKeyAction);
		if (keyCell) controlSetColor(svc.gs, keyCell, white);
		if (nameCell) controlSetColor(svc.gs, nameCell, white);
	}
	// :431–434 — the pressed row turns yellow.
	const keyCell = window.getControl(0x10000005 + i);
	const nameCell = window.getControl(0x10000041 + i);
	if (keyCell) controlSetColor(svc.gs, keyCell, colorFromPy({ r: 255, g: 255, b: 0 }));
	if (nameCell) controlSetColor(svc.gs, nameCell, colorFromPy({ r: 255, g: 255, b: 0 }));
	lastKeyAction = i; // :436
}

/** OpenMoviesWindow (GUIOPT.py:442–466) — GUIMOVIE 0: play, credits, done and the list. */
export function openMoviesWindow(svc) {
	const window = svc.loadWindow(0, "GUIMOVIE"); // :443
	optButton(window, svc, 2, 33034, () => onPlayMoviePress(svc)); // :446–448 Play Movie
	optButton(window, svc, 3, 33078, () => onCreditsPress(svc)); // :451–453 Credits
	optButton(window, svc, 4, 1403, () => window.close()); // :456–458 Done

	const list = window.getControl(0); // :461
	const movieTable = svc.gs?.gameData?.loadTable?.("MOVIDESC") ?? null; // :462
	svc.setVar?.("SelectedMovie", 0); // :463
	if (!movieTable) {
		Log(LogLevel.ERROR, "pst/GUIOPT", "OpenMoviesWindow: MOVIDESC.2da is missing");
		return window;
	}
	// :464 — `MovieTable.GetValue (i, 0)` answers an int for a numeric cell (a strref, which
	// SetOptions resolves); `SetOptions (…, 'SelectedMovie', -1)` then binds the list to the
	// variable (GUIClasses.py:300–303). The port had the raw cell text and no binding (CHU-62).
	const texts = [];
	for (let i = 0; i < movieTable.getRowCount(); i++) texts.push(tableGetValue(movieTable, i, 0));
	if (list) {
		textAreaSetOptions(svc.gs, list, texts);
		controlSetVarAssoc(svc.gs, list, "SelectedMovie", -1);
	} else {
		Log(LogLevel.ERROR, "pst/GUIOPT", "OpenMoviesWindow: GUIMOVIE has no movie list");
	}
	window.displayModal(ModalShadow.Black); // :466
	return window;
}

/** OnPlayMoviePress (GUIOPT.py:469–475) — the selected MOVIDESC row name is the movie. */
export function onPlayMoviePress(svc) {
	const selected = svc.getVar?.("SelectedMovie") ?? 0; // :470
	const movieTable = svc.gs?.gameData?.loadTable?.("MOVIDESC") ?? null; // :472
	if (!movieTable) {
		Log(LogLevel.ERROR, "pst/GUIOPT", "OnPlayMoviePress: MOVIDESC.2da is missing");
		return;
	}
	const key = movieTable.getRowName(selected); // :473
	svc.playMovie?.(key, 1); // :475
}

/** OnCreditsPress (GUIOPT.py:478–479). */
export function onCreditsPress(svc) {
	svc.playMovie?.("CREDITS", 1);
}

/**
 * PSTOptButton (GUIOPT.py:483–498) — the sub-pages' own button: hover (and press, for
 * gamepads) shows the control's help line, and the buddy label shares that text.
 * @param {object} svc the GUI-script facade
 * @param {object} window the page's window
 * @param {number} helpId the help textarea's control id
 * @param {number} ctlname the help strref this control shows
 * @param {number} buttonId the button
 * @param {number} labelId its buddy label
 * @param {number} labelStrref the label's own text
 * @param {Function} action the press action
 */
export function pstOptButton(svc, window, helpId, ctlname, buttonId, labelId, labelStrref, action) {
	const help = window.getControl(helpId); // :488
	const button = window.getControl(buttonId); // :487
	const defaultValue = help?.value ?? 0;
	if (button) {
		button.setAction(ControlAction.HoverBegin, () => help?.setText(svc.getString(ctlname))); // :489
		button.setAction(ControlAction.HoverEnd, () => help?.setText(svc.getString(defaultValue))); // :490
		// :492–496 — gamepad users generate no mouseover, so the press shows the help itself.
		button.setAction(ControlAction.Click, () => {
			help?.setText(svc.getString(ctlname));
			action();
		});
	}
	optBuddyLabel(
		window,
		{ ...svc, helpControl: helpId },
		labelId,
		labelStrref,
		svc.getString(ctlname),
		svc.getString(defaultValue),
	); // :498
}

/** The key-map page's highlighted row (GUIOPT.py:419), for the tests. */
export function getLastKeyAction() {
	return lastKeyAction;
}

/** Drop the audio snapshot (a new game / a test fixture). */
export function resetSavedAudioOptions() {
	savedAudioOptions.clear();
}
