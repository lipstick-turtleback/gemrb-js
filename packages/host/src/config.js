// SPDX-License-Identifier: GPL-2.0-or-later

import { AUTOPAUSE } from "@gemrb-js/engine";

/**
 * An enemy, a trap, a serious wound, a death. In twenty seconds of a fight "attacked" and "hit" would
 * stop the game 13 to 28 times each, "end of round" up to 10 and "weapon unusable" up to 5 times.
 */
const FIRST_PAUSES = [AUTOPAUSE.ENEMY, AUTOPAUSE.TRAP, AUTOPAUSE.WOUNDED, AUTOPAUSE.DEAD].reduce(
	(bits, flag) => bits | (1 << flag),
	0,
);

/**
 * What the page starts with when nothing was saved yet (owner, 2026-12-24 and 25). The engine takes every
 * other value from GemRB's `defaults.ini`. Why each was chosen: packages/engine-docs/mechanics/interface/options-window.md
 */
export const FIRST_CONFIG = `[Program Options]
GUIEnhancements = 63 ; the six standard conveniences, leave the portrait bar in place
Display Movie Subtitles = 1
Display Subtitles = 1
Tooltips = 20 ; half a second
Volume Ambients = 50 ; a brook is no louder than a sword
Volume Movie = 70 ; not twice as loud as the music before it
Volume Music = 50
Volume SFX = 50
[Game Options]
Always Dither = 1 ; who stands behind a wall stays visible
Auto Pause Center = 1
Auto Pause State = ${FIRST_PAUSES}
Bored Timeout = 3000 ; GemRB's own value when the key is missing
Cheats = 0 ; one ctrl and a letter would be enough to spoil a game
Critical Hit Screen Shake = 0
Hotkeys On Tooltips = 1
Nightmare Mode = 0
Story Mode = 0
Difficulty Level = 1 ; Normal
Gore = 1 ; as the original game starts (owner)
Subtitles = 1
[Graphics]
Zoom Lock = 0
`;

/** Frames per second at most: the loop's own cap, and GemRB's CapFPS. */
export const MAX_FPS = 60;

/** The world map of a save of Throne of Bhaal, or that of Shadows of Amn. */
export const worldMapOf = (name) => (name?.toUpperCase() === "WORLDM25" ? "WORLDM25" : "WORLDMAP");

/**
 * What GemRB.cfg says upstream.
 * @param {{ frame: {w: number, h: number}, worldMap?: string, settings?: string }} game `settings` is the text of
 *   the game's own ini file
 */
export function gameConfig({ frame, worldMap = "WORLDMAP", settings }) {
	return {
		// Upstream builds the display from these (Interface.cpp:458–466; InterfaceConfig.h:81–82), so
		// GetSystemVariable(SV_WIDTH/SV_HEIGHT) names the real screen. Without them it said 640×480, and windows
		// that fill the screen shrank to that.
		Width: frame.w,
		Height: frame.h,
		// The step of edge scrolling is per frame (Interface.cpp:996–1013). Without the cap it came from the
		// display's rate, measured once and far too low on a page that opened in the background (RV58-3).
		CapFPS: MAX_FPS,
		worldMap,
		globalScript: worldMap === "WORLDM25" ? "BALDUR25" : "BALDUR",
		iniText: settings,
		OverheadFont: "NORMAL", // speech over heads in the message window's lettering, not Tahoma
	};
}
