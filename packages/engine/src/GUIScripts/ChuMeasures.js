// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: margins, sliders and captions of the Enhanced Editions' windows, from the profile of the game.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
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

/** The middle of the letters in a line of the font: between that of its capitals and that of its small letters. */
function letterMiddle(font) {
	const middle = (letter) => {
		const { pos, size } = font.getGlyph(letter.charCodeAt(0));
		return pos.y + size.h / 2;
	};
	return (middle("H") + middle("x")) / 2;
}

/**
 * Port deviation (owner request, rule 25; PLANK-1): IWD:EE paints a plank behind the titles and names of its windows, and
 * the file puts the labels up to 7 px beside its middle. The profile has the middles, measured in the art; the label moves
 * until its letters stand there, whatever room its font leaves above and below them.
 */
export function placeOnPlank(game, label, chuName, windowId, controlId) {
	const { font, frame } = label;
	const id = controlId === 0x0fffffff ? -1 : controlId - 0x10000000;
	const plank = gameProfile(game).planks?.[chuName.toUpperCase()]?.[`${windowId}:${id}`];
	if (plank == null || !font) return;
	const letters = frame.y + Math.trunc((frame.h - font.LineHeight) / 2) + letterMiddle(font);
	label.setFrameOrigin(new Point(frame.x, frame.y + Math.round(plank - letters)));
}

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

/**
 * Port addition (rule 25; SKILLROOM-1): a copy of a window's background with the place `to` covered by a plain piece of the
 * same art that starts at `from`, `rows` high; a taller place takes that piece mirrored, so that no seam shows.
 *
 * @param {Sprite2D} art
 * @param {{to: number[], from: number[], rows: number}} cover to: x, y, width, height; from: x, y
 */
export function coverArt(art, { to: [x, y, w, h], from: [fromX, fromY], rows }) {
	const size = art.format?.Bpp;
	if (!size || !ArrayBuffer.isView(art.pixels)) {
		Log(LogLevel.WARNING, "ChuMeasures", "CoverArt: the background has no pixels to copy");
		return art;
	}
	const pitch = art.pitch || art.Frame.w * size;
	const { buffer, byteOffset, byteLength } = art.pixels;
	const pixels = new Uint8Array(buffer, byteOffset, byteLength).slice();
	for (let row = 0; row < h; row++) {
		const at = row % (rows * 2);
		const source = (fromY + (at < rows ? at : rows * 2 - 1 - at)) * pitch + fromX * size;
		pixels.copyWithin((y + row) * pitch + x * size, source, source + w * size);
	}
	return new Sprite2D(art.Frame, pixels, art.format, pitch);
}
