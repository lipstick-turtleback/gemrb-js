// Window art at twice its size (owner request 2026-12-24; docs/engine/mechanics/presentation/rendering.md
// § Window art): backgrounds, buttons, icons, portraits and the cursor. The ported engine stays as it is:
// this wraps the one call that draws them (Video::BlitSprite, Video.cpp:178-202). The original shows until
// its enlarged twin is there. Letters, creatures and the world are drawn by other calls.
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@grb/engine";
import { createDoubler } from "./doubler.js";
import { createFineFrames } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";

/** Pixels of the originals kept, about five whole windows; each takes 36 bytes with its twin. */
const KEPT_PIXELS = 3_000_000;
/** Larger pictures, such as the map of the world, stay as they are. */
const LARGEST = 1_200_000;

/** A number for what a sprite shows: a window that is opened again reads its art anew. */
export function contentName({ pixels, Frame: { w, h } }) {
	const bytes = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
	let [a, b] = [0x811c9dc5, 0x1505];
	const whole = pixels.byteOffset % 4 === 0 ? bytes.length >> 2 : 0;
	const words = whole ? new Uint32Array(pixels.buffer, pixels.byteOffset, whole) : [];
	for (let i = 0; i < whole; i++) {
		a = Math.imul(a ^ words[i], 0x01000193);
		b = (Math.imul(b, 33) + words[i]) | 0;
	}
	for (let i = whole * 4; i < bytes.length; i++) {
		a = Math.imul(a ^ bytes[i], 0x01000193);
		b = (Math.imul(b, 33) + bytes[i]) | 0;
	}
	return `${w}x${h}.${a}.${b}`;
}

/**
 * Draw window art from enlarged twins from now on, as long as the switch says so.
 * @param {object} video the engine's driver
 * @param {{windows: boolean}} choice bindDetail's, read at every draw, so the switch works at once
 * @param {() => void} arrived windows keep their picture until something in them changes: draw them again
 * @param {{scale?: Function}} [parts]
 * @returns {() => void} puts the engine's own methods back
 */
export function installWindowArt(video, choice, arrived, parts = {}) {
	const budget = createFrameBudget();
	const log = (why) => mainLogger.warning("WindowArt", "window art stays as it is: {}", why);
	const scale = parts.scale ?? createDoubler(log, budget);
	const art = createFineFrames(video, {
		scale,
		budget,
		keptPixels: KEPT_PIXELS,
		nameOf: contentName,
		arrived,
	});
	const blit = video.blitSprite;
	const swap = video.swapBuffers;
	const wanted = () => choice.windows && video.density > 1;
	video.blitSprite = function (sprite, ...rest) {
		const { w, h } = sprite.Frame;
		const twin = wanted() && w * h <= LARGEST ? art.of(sprite, sprite.getPalette?.()) : null;
		return blit.call(this, twin ?? sprite, ...rest);
	};
	video.swapBuffers = function (...args) {
		if (wanted()) art.collect();
		else if (art.size) art.clear();
		return swap.apply(this, args);
	};
	return () => {
		video.blitSprite = blit;
		video.swapBuffers = swap;
	};
}
