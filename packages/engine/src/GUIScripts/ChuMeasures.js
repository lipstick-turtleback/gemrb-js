// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: what was measured in the window art of BG2:EE (TEXTMARGIN-1, SLIDERSPAN-1)
/**
 * Port deviation (owner directive, rule 25; TEXTMARGIN-1): the Enhanced Edition's window files put most
 * text areas right against the frame that is painted around them, some 1 px from it, some 20. Every page
 * looked different and many texts touched their border. These margins, measured in the art, put the text of
 * all of them 10 px from the left and 8 px from the top. An area that has that much already is not listed.
 */

import { isBG2EE } from "./GameCheck.js";

/** Window file, window and control → the margins that are missing on the left and at the top. */
const TEXT_MARGINS = {
	GUICG: {
		"0:9": [7, 4],
		"1:5": [6, 3],
		"2:13": [4, 3],
		"3:11": [8, 3],
		"4:29": [0, 6],
		"6:19": [0, 10],
		"7:41": [9, 7],
		"8:12": [8, 3],
		"9:68": [0, 8],
		"10:12": [8, 3],
		"12:11": [8, 3],
		"15:2": [8, 3],
		"16:27": [0, 6],
		"17:27": [0, 6],
		"19:50": [1, 7],
		"20:4": [0, 7],
		"21:4": [3, 6],
		"22:5": [8, 3],
		"25:8": [7, 5],
		"25:9": [7, 5],
		"25:10": [7, 5],
		"25:19": [4, 3],
	},
	GUIINV: { "6:8": [3, 2] },
	GUIMG: { "6:25": [0, 1] },
	GUIOPT: { "6:33": [4, 1], "8:40": [2, 1], "9:28": [1, 1], "10:15": [3, 1], "12:16": [1, 1] },
	GUIREC: {
		"2:45": [0, 6],
		"3:110": [4, 2],
		"5:7": [1, 1],
		"6:9": [4, 0],
		"7:22": [4, 0],
		"8:41": [4, 0],
		"11:2": [6, 2],
		"11:4": [0, 2],
		"12:0": [0, 2],
		"13:0": [0, 2],
		"13:2": [0, 2],
		"14:9": [4, 0],
		"15:74": [4, 0],
		"16:8": [4, 0],
		"17:5": [4, 0],
		"20:5": [0, 2],
		"20:8": [0, 2],
		"24:0": [0, 2],
	},
	GUISTORE: { "7:12": [6, 4] },
	START: { "6:0": [1, 5], "8:0": [2, 6], "9:0": [2, 3] },
};

/** The margins of one text area, or null where the window file leaves enough space or the game is another. */
export function textInset(game, chuName, windowId, controlId) {
	if (!isBG2EE(game)) return null;
	const found = TEXT_MARGINS[chuName.toUpperCase()]?.[`${windowId}:${controlId}`];
	return found ? { left: found[0], top: found[1] } : null;
}

/** The bar of GUISLDR ends at 192 px of 200, and the knob is 11 px wide. */
const SLIDER_END = { GUISLDR: 181 };

/**
 * Port deviation (rule 25; SLIDERSPAN-1): the steps in the window files do not fit this bar. The full volume stood at 57% of
 * it, and the highest feedback level beyond its end. The steps are spread over the whole bar.
 *
 * @returns {number|null} the distance of two steps, or null for art that was not measured
 */
export function sliderStep(game, background, start, count) {
	const end = SLIDER_END[String(background).toUpperCase()];
	return end && count > 1 && isBG2EE(game) ? (end - start) / (count - 1) : null;
}
