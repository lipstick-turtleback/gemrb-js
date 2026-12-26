// The dark line under every item and spell in its slot (owner requests 2026-12-25; docs/engine/mechanics/presentation/
// rendering.md § Outlines and glow). It follows the soft edge of the enlarged icon between the pixels, and fades out over
// a pixel of the game, which also covers what an old shadow left behind.
// SPDX-License-Identifier: GPL-2.0-or-later
import { BlitFlags, Color, PixelFormat, Region } from "@gemrb-js/engine";
import { lineAround, outlineMargin, outlinePixels, silhouette } from "./outline.js";
import { paintLine } from "./outline-card.js";

/** The picture on a button of at most this size is an icon; portraits have taller ones. */
export const ICON_BUTTON = 80;
/** Spell icons are at most this wide and high, items 47: a line as wide as theirs would look heavy. */
const SMALL_ICON = 32;
/** In half pixels of the game, as the line of creatures (creature-edges.js). */
export const ITEM_LINE = Object.freeze({ middle: 0.5, width: 3, soft: 2, dark: 0.85 });
export const SPELL_LINE = Object.freeze({ middle: 0.5, width: 1.5, soft: 1.5, dark: 0.8 });

/** The line for an icon of `w`×`h` pixels of the game, or null for a picture that is no icon. */
export function lineOfIcon({ w, h }) {
	if (Math.max(w, h) > ICON_BUTTON) return null;
	return Math.max(w, h) <= SMALL_ICON ? SPELL_LINE : ITEM_LINE;
}

/** The opacity of the line of an enlarged icon, `rim` doubled pixels wider on each side; null when it has none. */
export function traceIcon(rgba, w, h) {
	const line = lineOfIcon({ w: w / 2, h: h / 2 });
	if (!line) return null;
	const rim = 2 * outlineMargin(line);
	const { cover, W, H } = silhouette(rgba, w, h, rim);
	return { alpha: lineAround(cover, W, H, line), w: W, h: H, rim };
}

/**
 * The line of an enlarged icon as a picture of its own, drawn from the same point.
 * @param {object} sprite the icon at the game's size
 * @param {Uint8Array} dense its enlarged twin
 */
export function iconLine(video, { Frame: { x, y, w, h } }, dense) {
	const line = lineOfIcon({ w, h });
	if (!line) return null;
	const margin = outlineMargin(line);
	const [wide, high] = [w + 2 * margin, h + 2 * margin];
	const { cover } = silhouette(dense, 2 * w, 2 * h, 2 * margin);
	const input = { cover, w: wide, h: high, line };
	const { pixels, dense: ink } = video.paintsPictures
		? { pixels: new Uint8Array(wide * high * 4), dense: paintLine(input) }
		: outlinePixels(lineAround(cover, 2 * wide, 2 * high, line), wide, high);
	video.setDensePixels(pixels, 2, ink, () => true, true);
	const frame = new Region(x + margin, y + margin, wide, high);
	return video.createSprite(frame, pixels, PixelFormat.rgba32Bit());
}

const MIRRORS = BlitFlags.MIRRORX | BlitFlags.MIRRORY;
/** Draw a light or a line: it keeps its color in the dark, and what hides or fades its owner stays in force. */
export function blitInk(video, made, p, flags, [r, g, b], a) {
	const own = (flags & ~(MIRRORS | BlitFlags.GREY | BlitFlags.SEPIA)) | BlitFlags.BLENDED;
	video.blitGameSprite(made, p, own | BlitFlags.COLOR_MOD, new Color(r, g, b, a));
}
