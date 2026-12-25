// The shadows of items and of the figure in the inventory (owner request 2026-12-25; docs/engine/mechanics/presentation/
// rendering.md § Soft shadows). They are a part of the pictures: black, solid or half transparent, with stepped edges.
// SPDX-License-Identifier: GPL-2.0-or-later
import { PixelFormat, Region } from "@grb/engine";
import { toRGBA } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";
import { createPicturePool } from "./picture-cache.js";
import { shrink } from "./window-scale.js";

/** Red, green and blue together: the shadow is black, or nearly. */
const BLACK = 30;
/** The rim of an item's shadow has single dark gray pixels. */
const DARK = 200;
/** Each part of a shadow has at least this many pixels; smaller black spots are a part of the thing. */
const SMALLEST = 8;
/**
 * The light comes from the upper left, so a shadow ends to the right or below, after at most this many pixels.
 * The inside of a black robe goes on, or ends at a seam.
 */
const WIDEST = 9;
/** And its largest part at least this share of the picture: the stones behind spells have a few black pixels on their rim. */
const SHARE = 0.03;
/** All of it together is at most this share: what is black all over is a black thing. */
const MOST = 0.75;
/** Groups of at most this many dark pixels beside a shadow belong to it, if they are a small part of the picture. */
const SPECK = 24;

/** Groups of touching pixels that `wanted` accepts. @returns {number[][]} */
function groups(w, h, wanted) {
	const seen = new Uint8Array(w * h);
	const found = [];
	for (let start = 0; start < w * h; start++) {
		if (seen[start] || !wanted(start)) continue;
		seen[start] = 1;
		const group = [start];
		// grows only by pixels not seen before, so it ends after w × h of them
		for (let n = 0; n < group.length; n++) {
			const x = group[n] % w;
			const y = (group[n] - x) / w;
			for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++)
				for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) {
					const at = j * w + i;
					if (seen[at] || !wanted(at)) continue;
					seen[at] = 1;
					group.push(at);
				}
		}
		found.push(group);
	}
	return found;
}

/**
 * Which pixels of a picture are its shadow: black ones that end outside of it, and the specks on their rim.
 * @param {Uint8Array} rgba
 * @returns {Uint8Array | null} 1 for each such pixel; null when it has no shadow
 */
export function findShadow(rgba, w, h) {
	const light = (i) => rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2];
	const clear = (i) => rgba[i * 4 + 3] === 0;
	const mask = new Uint8Array(w * h);
	const beside = (i, wanted) => {
		const x = i % w;
		return (
			(x > 0 && wanted(i - 1)) ||
			(x < w - 1 && wanted(i + 1)) ||
			(i >= w && wanted(i - w)) ||
			(i < w * (h - 1) && wanted(i + w))
		);
	};
	const black = (i) => !clear(i) && light(i) < BLACK;
	const outside = (x, y) => x >= w || y >= h || clear(y * w + x);
	/** Whether the shadow ends this way, with one dark gray pixel at most on its rim. */
	const reaches = (x, y, dx, dy) => {
		for (let n = 0; n <= WIDEST; n++) {
			const [X, Y] = [x + n * dx, y + n * dy];
			if (outside(X, Y)) return true;
			if (!black(Y * w + X)) return light(Y * w + X) < DARK && outside(X + dx, Y + dy);
		}
		return false;
	};
	const ends = (i) => {
		const x = i % w;
		const y = (i - x) / w;
		return reaches(x, y, 1, 0) || reaches(x, y, 0, 1) || reaches(x, y, 1, 1);
	};
	let solid = 0;
	for (let i = 0; i < w * h; i++) if (!clear(i)) solid++;
	let any = false;
	// that of the figure is half transparent, which nothing else in these pictures is
	for (let i = 0; i < w * h; i++)
		if (rgba[i * 4 + 3] > 0 && rgba[i * 4 + 3] < 192 && black(i)) any = mask[i] = 1;
	const parts = groups(w, h, (i) => black(i) && !mask[i] && ends(i)).filter(
		({ length }) => length >= SMALLEST,
	);
	const dark = parts.flat();
	if (parts.some(({ length }) => length >= solid * SHARE) && dark.length <= solid * MOST)
		for (const i of dark) any = mask[i] = 1;
	if (!any) return null;
	for (const group of groups(w, h, (i) => !clear(i) && !mask[i]))
		if (
			group.length <= Math.min(SPECK, solid / 10) &&
			group.every((i) => light(i) < DARK) &&
			group.some((i) => beside(i, (n) => mask[n] === 1))
		)
			for (const i of group) mask[i] = 1;
	return mask;
}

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
 */
export function createIconShadows(
	video,
	nameOf,
	pool = createPicturePool(),
	budget = createFrameBudget(),
) {
	const cleans = pool.cache(4);
	const softs = pool.cache(20);
	const originals = new WeakMap();
	let waiting = false;
	const known = new WeakMap(); // sprite → { version, key }; the key is null without a shadow
	const make = (key, { Frame: { x, y, w, h }, renderFlags }, rgba, W, H) => {
		const mask = findShadow(rgba, W, H);
		if (!mask) return null;
		const [clean, shade] = [rgba.slice(), new Uint8Array(W * H * 4)];
		for (let i = 0; i < mask.length; i++) {
			if (!mask[i]) continue;
			shade[i * 4 + 3] = rgba[i * 4 + 3];
			clean.fill(0, i * 4, i * 4 + 4);
		}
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
		const rgba = source.pixels ? toRGBA(source, palette) : null;
		let made = null;
		let key = null;
		if (rgba) {
			const { x, y, w, h } = sprite.Frame;
			const { w: W, h: H } = source.Frame;
			key = `${nameOf({ pixels: rgba, Frame: source.Frame })},${x},${y},${w},${h},${sprite.renderFlags}`;
			const [clean, soft] = [cleans.get(key), softs.get(key)];
			made = clean && soft ? { clean, soft } : make(key, sprite, rgba, W, H);
		}
		known.set(sprite, { version, key: made ? key : null });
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
