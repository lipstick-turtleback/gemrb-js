// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/QuitGame.py — the endgame sequence.
//
// Faithful 1:1 port (w9-GUISC-2). TextScreen.py:185's finale path sets
// `SetNextScript("QuitGame")`; with no port the credits screen never quit. The
// script is a pure dispatch: quit the game, then hand over to the demo-end slides
// (bg2/DemoEnd.py) or back to the main menu, keyed by the `QuitGame3` var.

/**
 * OnLoad (QuitGame.py:10–17).
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 */
export function onLoad(svc) {
	svc.quitGame();
	const which = svc.getVar("QuitGame3");
	svc.setNextScript(which === -1 ? "DemoEnd" : "Start");
}
