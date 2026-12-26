// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/Start.py — PST's intro movies and main menu.
//
// PST's menu is three buttons on a single START window (0): New Life (control 0), Resume (2) and
// Quit (3, also the Escape key). The version label is created at a fixed 640×30 frame at y=415 with
// the `FONTDLG` face — PST is the only pack that does not centre it on the pack width — and the title
// music is `Main.mus`, not the shared `Theme.mus`.
//
// The intro is a three-movie chain guarded by one `SkipIntroVideos` variable that the same call sets,
// so a second entry never replays them. Quit is a modal START window 3 with strrefs 20582/23787/23789.
//
// `GemRB.Version` (:33) is a dead attribute upstream — the module registers `GEMRB_VERSION`
// (GUIScript.cpp:13204) and nothing else — so upstream's AttributeError leaves the label empty and
// aborts the rest of OnLoad. The port reads the constant that exists (FA-45, r2084): the label
// fills, and the deviation is recorded in decisions.md.

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { controlSetColor } from "../../plugins/GUIScript/GUIScript.js";
import { createWindowLabel } from "../GUIClasses.js";

/** Start.py:16–21 — the intro chain, in upstream's order. */
const INTRO_MOVIES = ["BISLOGO", "TSRLOGO", "OPENING"];

/** Start.py:32 — the version label's authored frame and face. */
const VERSION_LABEL = Object.freeze({
	id: 0x0fff0000,
	x: 0,
	y: 415,
	w: 640,
	h: 30,
	font: "FONTDLG",
});

/** Play each movie in order, awaiting one before starting the next (upstream blocks on each). */
function playMovies(svc, refs) {
	let playback = null;
	for (const ref of refs) {
		const next = () => svc.playMovie?.(ref, 1);
		playback = playback?.then ? playback.then(next) : next();
	}
	return playback;
}

/**
 * OnLoad (Start.py:18–44) — the intro chain unless `SkipIntroVideos` is set, then the START menu:
 * three buttons, the version label and the title music.
 * @param {object} svc the GUI-script facade
 * @returns {object|null|Promise} the START window (or the intro chain's promise)
 */
export function onLoad(svc) {
	const finish = () => {
		svc.setVar?.("SkipIntroVideos", 1); // :21
		return openMainMenu(svc);
	};
	if (!Number(svc.getVar?.("SkipIntroVideos") ?? 0)) {
		const playback = playMovies(svc, INTRO_MOVIES); // :17–19
		return playback?.then ? playback.then(finish) : finish();
	}
	return openMainMenu(svc);
}

/** The START window and its three buttons (Start.py:23–38). */
function openMainMenu(svc) {
	const window = svc.loadWindow?.(0, "START") ?? null; // :23
	if (!window) {
		Log(LogLevel.ERROR, "pst/Start", "OnLoad: START window 0 is unavailable");
		return null;
	}
	const newLife = window.getControl(0); // :24
	const resumeLife = window.getControl(2); // :25
	const exit = window.getControl(3); // :26
	if (newLife)
		newLife.setAction(ControlAction.Click, () => newLifePress(svc)); // :27
	else Log(LogLevel.WARNING, "pst/Start", "OnLoad: START has no New Life button (control 0)");
	if (resumeLife)
		resumeLife.setAction(ControlAction.Click, () => resumeLifePress(svc)); // :28
	else Log(LogLevel.WARNING, "pst/Start", "OnLoad: START has no Resume button (control 2)");
	if (exit) {
		exit.setAction(ControlAction.Click, () => quitPress(svc)); // :29
		exit.makeEscape(); // :30
	} else {
		Log(LogLevel.WARNING, "pst/Start", "OnLoad: START has no Quit button (control 3)");
	}

	// :32–34 — the version label: FONTDLG, one centred line, white.
	const label = createWindowLabel(
		window,
		VERSION_LABEL.id,
		VERSION_LABEL.x,
		VERSION_LABEL.y,
		VERSION_LABEL.w,
		VERSION_LABEL.h,
		VERSION_LABEL.font,
		"",
		IE_FONT_SINGLE_LINE | IE_FONT_ALIGN_CENTER,
	);
	// :33 — upstream reads `GemRB.Version`, an attribute the module never registers (only
	// `GEMRB_VERSION`, GUIScript.cpp:13204), so upstream raises AttributeError here and the rest
	// of OnLoad never runs. The port reads the constant that exists (FA-45).
	label.setText(String(svc.GEMRB_VERSION ?? "")); // :33
	// :34 Label.SetColor({r: 255, g: 255, b: 255}) is Control_SetColor (GUIScript.cpp:1241–1243):
	// SetColors(color, ColorBlack) plus UseColor; ColorFromPy fills alpha 0xff
	// (PythonConversions.cpp:28–34). A bare setColors never set UseColor, so the white never printed.
	controlSetColor(svc.gs, label, new Color(255, 255, 255, 255));

	window.focus?.(); // :36 StartWindow.Focus()
	svc.loadMusicPL?.("Main.mus"); // :38 — PST's own title theme
	return window;
}

/**
 * QuitPress (Start.py:41–57) — the modal confirmation on START window 3: the text area carries strref
 * 20582, Confirm (1) quits and is the default press, Cancel (2) closes the window and is the Escape key.
 * The shadow is grey (`MODAL_SHADOW_GRAY`).
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the quit window
 */
export function quitPress(svc) {
	const window = svc.loadWindow?.(3, "START") ?? null; // :42
	if (!window) {
		Log(LogLevel.ERROR, "pst/Start", "QuitPress: START window 3 is unavailable");
		return null;
	}
	const textArea = window.getControl(0); // :43
	if (textArea)
		textArea.setText(String(svc.getString?.(20582) ?? 20582)); // :44
	else Log(LogLevel.WARNING, "pst/Start", "QuitPress: START 3 has no text area (control 0)");

	const confirm = window.getControl(1); // :46
	if (confirm) {
		confirm.setText(String(svc.getString?.(23787) ?? 23787)); // :47
		confirm.setAction(ControlAction.Click, () => svc.quit?.()); // :48 lambda: GemRB.Quit()
		confirm.makeDefault(); // :49
	} else {
		Log(LogLevel.WARNING, "pst/Start", "QuitPress: START 3 has no Confirm button");
	}

	const cancel = window.getControl(2); // :51
	if (cancel) {
		cancel.setText(String(svc.getString?.(23789) ?? 23789)); // :52
		cancel.setAction(ControlAction.Click, () => window.close?.()); // :53 QuitWindow.Close
		cancel.makeEscape(); // :54
	} else {
		Log(LogLevel.WARNING, "pst/Start", "QuitPress: START 3 has no Cancel button");
	}

	window.displayModal?.(ModalShadow.Gray); // :56 ShowModal(MODAL_SHADOW_GRAY)
	return window;
}

/**
 * NewLifePress (Start.py:59–64) — `PlayMode` 0 (an initial start, not an in-game change), the base
 * game loaded with no save, then the `NewLife` script.
 * @param {object} svc the GUI-script facade
 */
export function newLifePress(svc) {
	svc.setVar?.("PlayMode", 0); // :61
	svc.setupLoadGame?.(null); // :62 LoadGame(None) — the base game
	svc.setNextScript?.("NewLife"); // :63
}

/**
 * ResumeLifePress (Start.py:66–70) — `PlayMode` 0 again ("initial load", not an in-game one), then the
 * load window.
 * @param {object} svc the GUI-script facade
 */
export function resumeLifePress(svc) {
	svc.setVar?.("PlayMode", 0); // :68
	svc.setNextScript?.("GUILOAD"); // :69
}

/** The names as the Python module spells them (the dispatcher resolves by name). */
export const OnLoad = onLoad;
export const QuitPress = quitPress;
export const NewLifePress = newLifePress;
export const ResumeLifePress = resumeLifePress;
