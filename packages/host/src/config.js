// SPDX-License-Identifier: GPL-2.0-or-later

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
