// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: margins, sliders and captions of the Enhanced Editions' windows, from the profile of the game.

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { ButtonFlags } from "../core/GUI/Button.js";
import { LabelFlags, labelCase } from "../core/GUI/Label.js";
import { corrects, gameProfile } from "../games/index.js";

/**
 * Port deviation (rule 25; HEADCASE-1): BG2:EE has "SKILLS" and "RACE" over its pages beside "Level Up" and
 * "Inventory", and "PROFICIENCY SLOTS" beside "Appearance". All titles and headings are written the second way, as in the
 * other two games. Abbreviations such as "THAC0" and "AC" stay.
 */
export function titleCase(text, game) {
	const shouted =
		text === text.toUpperCase() && /^\D*\p{L}{3}\D*$/u.test(text) && corrects(game, "HEADCASE-1");
	return shouted ? labelCase(text.toLowerCase()) : text;
}

const SMALL_BOX = 40;

/**
 * Port deviation (owner directive, rule 25; TEXTMARGIN-1): the Enhanced Editions' window files put most
 * text areas right against the frame that is painted around them, some 1 px from it, some 20. Every page
 * looked different and many texts touched their border. The margins in the profile, measured in the art, put the
 * text of all of them 10 px from the left and 8 px from the top.
 *
 * Every box of Icewind Dale II is 2 px from its frame, so its profile has one margin for all, `textRoom` (TEXTROOM-1). A
 * box for one or two lines has no space to give.
 *
 * @returns {{left: number, top: number, bottom?: number, right?: number}|null} null where the window file leaves enough space
 */
export function textInset(game, chuName, windowId, controlId, height = Infinity) {
	const { textMargins, textRoom } = gameProfile(game);
	const found =
		textMargins?.[chuName.toUpperCase()]?.[`${windowId}:${controlId}`] ??
		(height >= SMALL_BOX ? textRoom : null);
	if (!found) return null;
	const [left, top, bottom, right] = found;
	const inset = { left, top };
	if (bottom !== undefined) inset.bottom = bottom;
	if (right !== undefined) inset.right = right;
	return inset;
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
 *
 * BG1:EE and BG2:EE have their labels up to 27 px beside the middle of the plates, the other way too: the profile has by how
 * much each moves (LABELPLATE-1).
 */
export function placeOnPlank(game, label, chuName, windowId, controlId) {
	const { font } = label;
	const id = controlId === 0x0fffffff ? -1 : controlId - 0x10000000;
	const at = `${windowId}:${id}`;
	const shift = gameProfile(game).labelShifts?.[chuName.toUpperCase()]?.[at];
	if (shift) label.setFrameOrigin(new Point(label.frame.x + shift[0], label.frame.y + shift[1]));
	const plank = gameProfile(game).planks?.[chuName.toUpperCase()]?.[at];
	if (plank == null || !font) return;
	const { frame } = label;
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

/** The part of a picture that is painted, from its origin; null for an empty one. */
function paintedPart(picture) {
	const { Frame } = picture;
	let [left, top, right, bottom] = [Frame.w, Frame.h, -1, -1];
	for (let y = 0; y < Frame.h; y++)
		for (let x = 0; x < Frame.w; x++) {
			if (picture.isPixelTransparent(new Point(x, y))) continue;
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = y;
		}
	return right < 0
		? null
		: [left - Frame.x, top - Frame.y, right + 1 - Frame.x, bottom + 1 - Frame.y];
}

/** The painted parts of all pictures on a button: one of its own, or several over each other. */
const paintedParts = (button) =>
	[button.picture, ...button.pictureList]
		.filter(Boolean)
		.map((picture) => paintedPart(picture))
		.filter(Boolean);

const places = new WeakMap();

/**
 * Port deviation (owner request, rule 25; ITEMART-1): the large drawing of an item in the middle of its control. Its files
 * have empty margins of any size, and the hotspot of some is a corner, so the drawing stood in another place for each item.
 * The button centers the hotspots of its pictures (Button.cpp:200–204); the control moves by what is missing, always from
 * the place it had at first: the page of an item is filled again in the same window once it is identified (ARTTWICE-1).
 */
export function centerDrawing(button) {
	const parts = paintedParts(button);
	if (!parts.length) return;
	const middle = (from, to) =>
		Math.trunc((Math.min(...parts.map((p) => p[from])) + Math.max(...parts.map((p) => p[to]))) / 2);
	button.setFlags(ButtonFlags.CENTER_PICTURES, BitOp.OR);
	const { x, y, w, h } = places.get(button) ?? button.frame;
	places.set(button, { x, y, w, h });
	button.setFrame(new Region(x - middle(0, 2), y - middle(1, 3), w, h));
}

const WHITE = new Color(255, 255, 255, 255);

/**
 * Port addition (owner request; ITEMNAME-1): the name of an item or a spell on a dark plate, in the larger plain letters of
 * the questions if it fits into `room`, or else in the plain ones of a text. The files name small capitals for some.
 */
export function plainName(name, room, svc) {
	if (!name?.font || !corrects(svc, "ITEMNAME-1")) return;
	const large = svc.getFont?.("QUESTION");
	const fits = large && large.stringSizeWidth(name.text) < room;
	name.font = (fits ? large : svc.getFont?.("NORMAL")) ?? name.font;
	name.setFlags(LabelFlags.UseColor, BitOp.OR);
	name.setColors(WHITE, new Color(0, 0, 0, 255));
	name.setAlignment(IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
}

/**
 * Port addition (owner request; ITEMNAME-1): the name of an item alone in the middle of the plate the profile names. The
 * small icon the files put there only repeats the large drawing beside the text; an item without a drawing has its icon in
 * the place of it. A name longer than the plate goes on in a second line. In IWD:EE, which shows no drawing, the icon and
 * the name have places of their own.
 *
 * @param {{name: number, icon: number, drawing: number}} ids of the controls
 */
export function nameItem(window, ids, svc) {
	const plate = gameProfile(svc).itemPlate;
	const name = window.getControl(ids.name);
	if (plate && name?.font) {
		const icon = window.getControl(ids.icon);
		const drawing = window.getControl(ids.drawing);
		if (paintedParts(drawing).length) icon.setVisible(false);
		else {
			icon.setFrame(new Region(drawing.frame));
			centerDrawing(icon);
		}
		const { x, y, w, h } = plate;
		name.setFrame(new Region(x - Math.trunc(w / 2), y - Math.trunc(h / 2), w, h));
	}
	plainName(name, name?.frame?.w, svc);
}
