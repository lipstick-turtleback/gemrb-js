// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/QuitGame.py — PST's endgame sequence.
//
// This is the first PST script in the per-game table, and it is *not* the shared endgame: PST owns
// the whole chain (four death movies chosen by `QuitGame1`/`QuitGame2`, then either the death window
// for `QuitGame3` or the credits-and-quit tail), and its `DeathWindowEnd` is a local function here
// rather than GUIWORLD's. bg2's same-named script quits and picks DemoEnd/Start by `QuitGame3`, and
// iwd2's is a twelve-line hand-off to GUIWORLD's death window — three scripts, one name, which is
// why they live in per-game tables and resolve by GameType (GUIScript.cpp:13232–13245; see boot.js
// `GUI_SCRIPT_GAME_DIR`).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { getScriptingView } from "../../core/GUI/GUIScriptInterface.js";
import { setGameGUIHidden } from "../CommonWindow.js";

/** QuitGame.py:13 — the movie table, indexed by the `QuitGame1`/`QuitGame2`/`QuitGame3` vars. */
const MOVIES = Object.freeze(["", "T1DEATH", "T1ABSORB", "FINALE", "CREDITS"]);

/** The GUICommon.GameWindow proxy (`GUIClasses.GWindow(ID=0, SCRIPT_GROUP="GAMEWIN")`, GUICommon.py:769). */
function gameWindow(svc) {
	const win = getScriptingView("GAMEWIN", 0) ?? svc?.getView?.("GAMEWIN", 0) ?? null;
	if (!win) Log(LogLevel.WARNING, "pst/QuitGame", "no GAMEWIN to disable");
	return win;
}

/** pst/QuitGame.py:19–28 — the PlayMovie index must exist, or upstream raises IndexError. */
function playMovieAt(svc, which, source) {
	if (!Number.isInteger(which) || which < 0 || which >= MOVIES.length) {
		// Upstream indexes the list unchecked; the port names the refusal (rule 12).
		Log(LogLevel.ERROR, "pst/QuitGame", "{}: movie index {} is out of range", source, which);
		return null;
	}
	return svc.playMovie?.(MOVIES[which], 1) ?? null;
}

/**
 * OnLoad (pst/QuitGame.py:14–33) — display the endgame sequence. The three vars are read in order:
 * the first two only *play* their movie when they are set (a set 0 is the empty entry, not "unset"),
 * and the third picks between the death window and the credits tail.
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 */
export function onLoad(svc) {
	setGameGUIHidden(svc.game, true); // :14 CommonWindow.SetGameGUIHidden(True)

	// :16–21 — `is not None`: a set variable plays its entry, including the empty movie 0.
	for (const name of ["QuitGame1", "QuitGame2"]) {
		const which = svc.getVar?.(name);
		if (which !== null && which !== undefined) playMovieAt(svc, Number(which), name);
	}
	// :23–29 — `if which:` is truthiness: 0 (or unset, which reads as None upstream) means credits.
	const third = svc.getVar?.("QuitGame3");
	if (third) {
		deathWindowEnd(svc);
		return;
	}
	playMovieAt(svc, 4, "QuitGame3");
	svc.quitGame?.();
	svc.setNextScript?.("Start");
}

/** DonePress (pst/QuitGame.py:32–34) — the death window's only button. */
export function donePress(svc) {
	svc.quitGame?.();
	svc.setNextScript?.("Start");
}

/**
 * DeathWindowEnd (pst/QuitGame.py:36–52) — pause, show window 25 of the pack with the death reason
 * in label 0x0fffffff, wire Done to `DonePress`, and grey the playing field out.
 */
export function deathWindowEnd(svc) {
	svc.gamePause?.(1, 3); // :37 GamePause(1, 3)
	const pack = svc.getWindowPack?.() ?? svc.windowPack?.() ?? "";
	const window = svc.loadWindow?.(25, pack) ?? null;
	if (!window) {
		Log(
			LogLevel.ERROR,
			"pst/QuitGame",
			"DeathWindowEnd: window 25 of pack {} is unavailable",
			pack,
		);
		return null;
	}
	// :40–42 — the reason is the `QuitGame3` var itself, used as a strref.
	const label = window.getControl(0x0fffffff);
	// :44 — Label.SetText (strref): Control_SetText resolves a number as a strref (CHU-52).
	if (label) svc.Control_SetText(label, Number(svc.getVar?.("QuitGame3") ?? 0));
	else Log(LogLevel.WARNING, "pst/QuitGame", "DeathWindowEnd: window 25 has no reason label");
	// :44–48 — Done is the only way out of the window.
	const done = window.getControl(1);
	if (done) {
		svc.Control_SetText(done, 17237); // :48 — a strref, not the digits
		done.setAction(ControlAction.Click, () => donePress(svc)); // Button.OnPress (GUIClasses.py:269)
		done.makeDefault?.();
	} else {
		Log(LogLevel.WARNING, "pst/QuitGame", "DeathWindowEnd: window 25 has no Done button");
	}
	gameWindow(svc)?.setDisabled(true); // :50–51 GUICommon.GameWindow.SetDisabled(True)
	return window;
}
