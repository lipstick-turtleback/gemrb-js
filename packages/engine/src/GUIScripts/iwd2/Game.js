// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Game.py — IWD2's campaign entry and expansion upgrade.
//
// Same filename as bg2's Game.py, different law, which is why it lives in the per-game table
// (`GAME_SCRIPT_MODULES.iwd2`, boot.js). Three differences from the bg2 script, each cited below:
// the protagonist mode is 2 rather than 1, the save directory token is set before the message
// window loads, and the expansion upgrade goes straight to 3 (IWD2 has no ToB step).

import { maxPartySize } from "../GameCheck.js";
import { setSaveDir } from "../GUICommon.js";
// Game.py:9 `import MessageWindow` — GemRB puts the game's own GUIScripts dir first on sys.path
// (GUIScript.cpp:13232–13245), so inside iwd2/Game.py the name resolves to *iwd2*'s file, which
// loads the whole bottom HUD (windows 0, 1 and 7) instead of binding bg2's already-loaded pane.
import { onLoad as onLoadMessageWindow } from "./MessageWindow.js";

/**
 * EnterGame (iwd2/Game.py:13–20) — party size, protagonist mode, save dir, message window.
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 */
export function enterGame(svc) {
	// Game.py:14–15 — MAX_PARTY_SIZE comes from GameCheck (GetVar("MaxPartySize"), :13) and IWD2
	// asks for protagonist mode 2 where bg2 asks for 1 (`Actor.cpp`'s protagonist selection then
	// lets the whole party be chosen instead of the protagonist alone).
	svc.game.setPartySize(maxPartySize(svc));
	svc.game.setProtagonistMode(2);
	// Game.py:17 — GUICommon.SetSaveDir(): an IWD game saves to `mpsave` (GUICommon.py:723–729).
	setSaveDir(svc);
	// Game.py:19 — the message pane must exist before the first MainLoop tick (MessageWindow.py).
	onLoadMessageWindow(svc);
}

/**
 * GameExpansion (iwd2/Game.py:22–25) — upgrade a savegame to the current expansion level.
 *
 * The comment upstream ("the original savegames got 0, but the engine upgrades all saves to 3")
 * is the whole law: IWD2 has one expansion step, unlike BG2's ToB chain (Game.py's 4/5 branches).
 * @param {object} svc the GUI-script facade
 */
export function gameExpansion(svc) {
	svc.gameSetExpansion(3);
}
