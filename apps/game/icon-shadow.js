// The shadows of items and of the figure in the inventory, drawn soft (owner request 2026-12-25; docs/engine/mechanics/presentation/
// rendering.md § Soft shadows). They are a part of the pictures: black, solid or half transparent, with stepped edges.
// SPDX-License-Identifier: GPL-2.0-or-later
import { PixelFormat, Region } from "@gemrb-js/engine";
import { findShadow, plausible, suitsNetwork, takeApart } from "@gemrb-js/shadow-finder";
import { shrink } from "@gemrb-js/upscalers";
import { toRGBA } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";
import { createPicturePool } from "./picture-cache.js";

/** Answers kept: more than the pictures of a full screen. */
const ASKED = 256;
/** Pixels of the game around a soft shadow, for what the blur carries out of the picture. */
const MARGIN = 3;
/** Three averages over this many pixels to each side, at twice the size: the edge is soft over 2 to 3 pixels. */
const REACH = 1;

/** The average of the pixels around each, along the rows; turned, so that a second call does the columns. */
function blurTurned(from, to, w, h) {
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			let sum = 0;
			for (let i = Math.max(0, x - REACH); i <= Math.min(w - 1, x + REACH); i++)
				sum += from[y * w + i];
			to[x * h + y] = sum / (2 * REACH + 1);
		}
}

/**
 * The shadow alone, with soft edges, at twice the size `w` x `h` and `MARGIN` around it. Beside the thing it stays as
 * dark as it was: the pixels under the thing do not count.
 * @param {Uint8Array} shade the shadow's pixels
 * @param {Uint8Array} clean all others
 * @returns {Uint8Array} RGBA
 */
function soften(shade, clean, W, H, w, h) {
	const [wide, high] = [2 * w, 2 * h];
	const [shadow, art] = [shade, clean].map((rgba) => shrink(rgba, W, H, wide, high));
	const [width, height] = [wide + 4 * MARGIN, high + 4 * MARGIN];
	const dark = new Float32Array(width * height);
	const free = new Float32Array(width * height).fill(1);
	for (let y = 0; y < high; y++)
		for (let x = 0; x < wide; x++) {
			const [o, i] = [(y + 2 * MARGIN) * width + x + 2 * MARGIN, (y * wide + x) * 4 + 3];
			dark[o] = shadow[i] / 255;
			free[o] = 1 - art[i] / 255;
		}
	const other = new Float32Array(width * height);
	for (const picture of [dark, free])
		for (let pass = 0; pass < 3; pass++) {
			blurTurned(picture, other, width, height);
			blurTurned(other, picture, height, width);
		}
	const out = new Uint8Array(width * height * 4);
	for (let i = 0; i < dark.length; i++)
		if (free[i] > 0.01) out[i * 4 + 3] = Math.round(255 * Math.min(1, dark[i] / free[i]));
	return out;
}

/** Every second pixel of every second row. */
function halved(dense, w, h) {
	const out = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) out[(y * w + x) * 4 + 3] = dense[(y * 4 * w + 2 * x) * 4 + 3];
	return out;
}

/**
 * Pictures without their shadows, and the shadows. Both are made once for what a picture shows, and kept.
 * @param {object} video the engine's driver
 * @param {(sprite: object) => string} nameOf
 * @param {object} [pool]
 * @param {object} [budget] a bag full of new things is spread over a few drawn pictures
 * @param {(rgba: Uint8Array, w: number, h: number) => () => Uint8Array|null|undefined} [find] looks for the shadow of an item:
 *   gives a function to ask for the mask. null: later, and the picture stays as it is; undefined: never, so `findShadow` does it
 */
export function createIconShadows(
	video,
	nameOf,
	pool = createPicturePool(),
	budget = createFrameBudget(),
	find = null,
) {
	const cleans = pool.cache(4);
	const softs = pool.cache(20);
	const originals = new WeakMap();
	let waiting = false;
	const answers = new Map(); // name of the pixels → what gives the answer of `find`, at most `ASKED`
	/** The mask; null without a shadow; undefined while `find` is at it. */
	const maskOf = (source, rgba, W, H) => {
		if (!find || !suitsNetwork(rgba, W, H)) return findShadow(rgba, W, H);
		const name = nameOf({ pixels: rgba, Frame: source.Frame }); // the same for a slot and a small button
		if (!answers.has(name)) {
			if (answers.size >= ASKED) {
				// one still worked on would be asked for again, and push out another: that never ends
				const old = [...answers].find(([, answer]) => answer() !== null);
				if (!old) return undefined;
				answers.delete(old[0]);
			}
			answers.set(name, find(rgba, W, H));
		}
		const answer = answers.get(name)();
		if (answer === null) return undefined;
		if (!answer) return findShadow(rgba, W, H); // it cannot run
		return plausible(answer, rgba, W, H);
	};
	const known = new WeakMap(); // sprite → { version, key }; the key is null without a shadow
	const make = (key, { Frame: { x, y, w, h }, renderFlags }, rgba, W, H, mask) => {
		const { clean, shade } = takeApart(rgba, mask);
		const keep = (cache, frame, pixels, dense) => {
			if (dense) video.setDensePixels(pixels, 2, dense, () => true, true);
			const sprite = video.createSprite(frame, pixels, PixelFormat.rgba32Bit());
			sprite.renderFlags = renderFlags;
			return cache.put(key, sprite);
		};
		const dense = soften(shade, clean, W, H, w, h);
		const [wide, high] = [w + 2 * MARGIN, h + 2 * MARGIN];
		const soft = keep(
			softs,
			new Region(x + MARGIN, y + MARGIN, wide, high),
			halved(dense, wide, high),
			dense,
		);
		const own = keep(cleans, new Region(x, y, w, h), shrink(clean, W, H, w, h));
		if (!soft || !own) return null;
		if (W !== w || H !== h) {
			const whole = video.createSprite(new Region(x, y, W, H), clean, PixelFormat.rgba32Bit());
			originals.set(own, whole);
		}
		return { clean: own, soft };
	};
	const part = (sprite, source, palette, version) => {
		// The drawings of the enhanced edition's item pages have all colors and soft edges. They have no shadow, but their ink is
		// black and half transparent, as only a shadow is in a picture with a palette.
		const mayHaveOne = source.pixels && source.format?.Bpp === 1;
		const rgba = mayHaveOne ? toRGBA(source, palette) : null;
		let made = null;
		let key = null;
		if (rgba) {
			const { x, y, w, h } = sprite.Frame;
			const { w: W, h: H } = source.Frame;
			key = `${nameOf({ pixels: rgba, Frame: source.Frame })},${x},${y},${w},${h},${sprite.renderFlags}`;
			const [clean, soft] = [cleans.get(key), softs.get(key)];
			made = clean && soft ? { clean, soft } : maskOf(source, rgba, W, H);
			if (made instanceof Uint8Array) made = make(key, sprite, rgba, W, H, made);
		}
		if (made === undefined) waiting = true;
		else known.set(sprite, { version, key: made ? key : null });
		return made;
	};
	return {
		stats: () => {
			const soft = softs.stats(0);
			return { ...soft, bytes: soft.bytes + cleans.stats(0).bytes };
		},
		/** `fitted` was shrunk from `original`: what is made of it is made from all of that. */
		note: (fitted, original) => originals.set(fitted, original),
		originalOf: (sprite) => originals.get(sprite),
		/** Once for each drawn picture. @returns {boolean} whether something had no time in it */
		turn() {
			const late = waiting;
			waiting = false;
			return late;
		},
		/** @returns {{clean: object, soft: object} | null | undefined} null: it has no shadow; undefined: ask again */
		of(sprite) {
			const source = originals.get(sprite) ?? sprite;
			const palette = source.getPalette?.();
			const version = palette?.getVersion?.()?.value ?? 0;
			const before = known.get(sprite);
			if (before?.version === version) {
				if (before.key === null) return null;
				const [clean, soft] = [cleans.get(before.key), softs.get(before.key)];
				if (clean && soft) return { clean, soft };
			}
			if (!budget.allows()) {
				waiting = true;
				return undefined;
			}
			return budget.run(() => part(sprite, source, palette, version));
		},
	};
}
