// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/QuitGame.py — IWD2's endgame hand-off.
//
// The file is twelve lines because the work lives in the shared GUIWORLD module: IWD2's
// TextScreen hands over to `QuitGame`, and `QuitGame` only has to run the death window's
// ending sequence (GUIWORLD.py:119–142). bg2's QuitGame is a *different* script with the
// same name — it quits and then picks DemoEnd or Start by the `QuitGame3` var — which is
// why the port keeps them in per-game tables and resolves them by GameType, exactly as
// GemRB's `sys.path` ordering does (GUIScript.cpp:13232–13245, see boot.js
// `GUI_SCRIPT_GAME_DIR`).

import { DeathWindowEnd } from "../GUIWORLD.js";

/**
 * OnLoad (iwd2/QuitGame.py:10–12) — display the endgame sequence.
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 */
export function onLoad(svc) {
	// no arguments, no return value upstream; the death window's ending owns the rest
	DeathWindowEnd(svc);
}
