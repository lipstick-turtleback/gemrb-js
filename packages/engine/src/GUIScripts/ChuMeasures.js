// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: margins, sliders and captions of the Enhanced Editions' windows, from the profile of the game.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { gameProfile } from "../games/index.js";

/**
 * Port deviation (owner directive, rule 25; TEXTMARGIN-1): the Enhanced Editions' window files put most
 * text areas right against the frame that is painted around them, some 1 px from it, some 20. Every page
 * looked different and many texts touched their border. The margins in the profile, measured in the art, put the
 * text of all of them 10 px from the left and 8 px from the top.
 *
 * @returns {{left: number, top: number}|null} null where the window file leaves enough space
 */
export function textInset(game, chuName, windowId, controlId) {
	const found =
		gameProfile(game).textMargins?.[chuName.toUpperCase()]?.[`${windowId}:${controlId}`];
	return found ? { left: found[0], top: found[1] } : null;
}

/**
 * Port deviation (rule 25; BGEE-TEXT-1): BG1:EE's window files were copied from BG2 with some of its string
 * numbers, which name lines from dialogues there. The profile has the right ones; the title of a window is -1.
 *
 * @returns {number|undefined} undefined where the window file is right
 */
export const captionRef = (game, chuName, windowId, controlId) =>
	gameProfile(game).captions?.[chuName.toUpperCase()]?.[
		`${windowId}:${controlId === 0x0fffffff ? -1 : controlId - 0x10000000}`
	];

/**
 * Port deviation (rule 25; BARPLACE-1): the place of a scroll bar whose own touches or crosses the painted frame,
 * [x, y, height]; its text ends where it stands.
 */
export const barPlace = (game, chuName, windowId, controlId) =>
	gameProfile(game).bars?.[chuName.toUpperCase()]?.[`${windowId}:${controlId}`];

/**
 * Port deviation (rule 25; SLIDERSPAN-1): the steps in the window files do not fit the bar. The full volume stood at 57% of
 * it, and the highest feedback level beyond its end. The steps are spread over the whole bar.
 *
 * @returns {number|null} the distance of two steps, or null for art that was not measured
 */
export function sliderStep(game, background, start, count) {
	const end = gameProfile(game).sliderEnds?.[String(background).toUpperCase()];
	return end && count > 1 ? (end - start) / (count - 1) : null;
}

/**
 * Port deviation (owner request, rule 25; OPTROWS-1): in the Enhanced Editions' files some rows and columns of
 * the option pages stand a few pixels apart, and the scroll bars of the store pages stand on the frame
 * (STOREBAR-1). The profile of the game has the new places of a page's controls; null keeps what the file says.
 */
export function placePage(window, svc, page) {
	for (const [id, x, y, w, h] of gameProfile(svc).places?.[page] ?? []) {
		const control = window.getControl(id);
		if (!control) {
			Log(LogLevel.WARNING, "ChuMeasures", "PlacePage: {} has no control {}", page, id);
			continue;
		}
		const { frame } = control;
		// The bar of a text lies inside the text, but its place here counts from the corner of the window too.
		const corner = control.superView?.convertPointToWindow(new Point()) ?? new Point();
		control.setFrame(
			new Region(
				x == null ? frame.x : x - corner.x,
				y == null ? frame.y : y - corner.y,
				w ?? frame.w,
				h ?? frame.h,
			),
		);
	}
}

/**
 * Port deviation (rule 25; BARFRAMES-1): some 60 scroll bars of each Enhanced Edition, most of them on pages the
 * original never shows, name the picture of the upper arrow for the rod and the knob too. They were drawn as a column
 * of arrow heads. The profile has the numbers the other bars of the same picture file use.
 *
 * @returns {{trough: number, slider: number}|undefined}
 */
export const barFrames = (game, image) =>
	gameProfile(game).barFrames?.[String(image).toUpperCase()];
