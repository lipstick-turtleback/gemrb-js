/**
 * The right answer for real icons on which the rules or the network were wrong. A shadow is the thing itself, moved, in one dark color.
 * So where it is known how far it was moved, each pixel can be told: it is shadow when it has that color and a pixel of the thing lies
 * just as far before it. That finds the gaps between the strings of a lyre, a pixel wide.
 *
 * Each of these answers was looked at before it was written here. A black part inside a thing would be taken for its shadow, so
 * helmets and dark cloaks cannot be done like this.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { partsOf } from "./choose-icons.js";

/** Red, green and blue together: how much the color may differ, and what a dark speck beside the shadow has at most. */
const [ALIKE, DARK] = [12, 200];
/** So many dark pixels that hang on nothing belong to the rim of the shadow. */
const SPECK = 12;

/** The icons of Baldur's Gate II, and how far their shadow falls: to the right and down. */
export const KNOWN = {
	"IFIRSEED#0": [2, 2],
	"IHALB06#0": [3, 2],
	"IMISC3M#0": [7, 3],
	"IMISC3N#0": [8, 2],
	"IMISC3O#0": [7, 3],
	"IMISC5O#0": [6, 3],
	"IMISC6C#0": [2, 2],
	"IMISC6W#0": [4, 4],
	"IMISCBI#0": [4, 1],
	"IPLOT04I#1": [4, 3],
	"IBLUN30A#1": [3, 2],
	"1HELM24#0": [5, 4],
	"OHDISMS1#0": [-12, 1],
	"OHDISMS2#0": [-12, 1],
	"OHDISMS3#0": [-11, 1],
	"OHNIAML1#0": [5, 0],
};

/** The color that most dark pixels have. */
function inkOf(rgba) {
	const counts = new Map();
	for (let i = 0; i < rgba.length; i += 4) {
		if (rgba[i + 3] < 128 || rgba[i] + rgba[i + 1] + rgba[i + 2] >= DARK) continue;
		const color = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
		counts.set(color, (counts.get(color) ?? 0) + 1);
	}
	const [most] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
	return [most >> 16, (most >> 8) & 255, most & 255];
}

/**
 * @param {{w: number, h: number, rgba: Uint8Array}} icon
 * @param {number[]} moved how far to the right (or left, below 0) and down, and how much the color may differ
 * @returns {Uint8Array} 1 for each pixel of the shadow
 */
export function shadowByMove({ w, h, rgba }, [dx, dy, alike = ALIKE]) {
	const ink = inkOf(rgba);
	const there = (i) => rgba[i * 4 + 3] >= 128;
	const apart = (i) => ink.reduce((sum, c, n) => sum + Math.abs(rgba[i * 4 + n] - c), 0);
	const mask = new Uint8Array(w * h);
	// from above, so that it is known of the pixel before whether it is a part of the thing
	for (let i = 0; i < w * h; i++) {
		const [x, y] = [(i % w) - dx, Math.floor(i / w) - dy];
		const from = y * w + x;
		if (x < 0 || x >= w || y < 0 || !there(from) || mask[from]) continue;
		if (there(i) && apart(i) <= alike) mask[i] = 1;
	}
	const isDark = (i) => rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2] < DARK;
	for (const part of partsOf(w, h, (i) => there(i) && !mask[i]))
		if (part.length <= SPECK && part.every(isDark)) for (const i of part) mask[i] = 1;
	return mask;
}

/** Gives an icon of the first game its right answer as `known`, when it is one of these. */
export const withKnownShadow = (icon) =>
	KNOWN[icon.name] ? { ...icon, known: shadowByMove(icon, KNOWN[icon.name]) } : icon;
