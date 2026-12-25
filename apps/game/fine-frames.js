// Creature frames at twice the size, made once and kept (owner request 2026-12-23;
// docs/engine/mechanics/presentation/rendering.md § Creature edges).
// SPDX-License-Identifier: GPL-2.0-or-later
import { decodeRLEData, PixelFormat, Region } from "@grb/engine";
import { enlarge } from "./enlarge.js";
import { createFrameBudget } from "./frame-budget.js";
import { createPicturePool } from "./picture-cache.js";

/** Frames the graphics card may have to work on at once. */
const UNDER_WAY = 24;

/** The same for a sprite without a palette, as window art is; null when its colours lie in another order. */
function wholeColours({ format, pixels, Frame: { w, h }, pitch }) {
	const order = format.Rmask === 0xff && format.Gmask === 0xff00 && format.Bmask === 0xff0000;
	if (!order || format.HasColorKey || (pitch || w * 4) !== w * 4 || !ArrayBuffer.isView(pixels))
		return null;
	const out = new Uint8Array(pixels.buffer, pixels.byteOffset, w * h * 4).slice();
	const solid = !format.Amask;
	for (let i = 0; i < out.length; i += 4)
		if (solid) out[i + 3] = 255;
		else if (!out[i + 3]) out[i] = out[i + 1] = out[i + 2] = 0;
	return out;
}

/** The colours of a sprite as RGBA; null when the engine cannot read them. */
export function toRGBA(sprite, palette) {
	const { format, pixels } = sprite;
	const { w, h } = sprite.Frame;
	if (format?.Bpp === 4 && !palette) return wholeColours(sprite);
	const colors = palette?.colorData();
	if (format?.Bpp !== 1 || !colors || !ArrayBuffer.isView(pixels)) return null;
	const indices = format.RLE ? decodeRLEData(pixels, sprite.Frame.size, format.ColorKey) : pixels;
	const out = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) {
		if (format.HasColorKey && indices[i] === format.ColorKey) continue;
		const c = indices[i] * 4;
		if (!colors[c + 3]) continue;
		out[i * 4] = colors[c];
		out[i * 4 + 1] = colors[c + 1];
		out[i * 4 + 2] = colors[c + 2];
		out[i * 4 + 3] = colors[c + 3];
	}
	return out;
}

/**
 * What `scale` is asked for a sprite, which is also the name it is kept by; null when the engine cannot read it.
 * @param {object} [original] the larger picture the sprite was shrunk from
 * @returns {[Uint8Array, number, number, ...number[]] | null}
 */
export function requestFor(sprite, palette, original) {
	const pixels = toRGBA(sprite, palette);
	return pixels && requestOf(sprite, pixels, original);
}
function requestOf(sprite, pixels, original) {
	const { w, h } = sprite.Frame;
	const larger = original && toRGBA(original, original.getPalette?.());
	return larger ? [larger, original.Frame.w, original.Frame.h, 2 * w, 2 * h] : [pixels, w, h];
}

/**
 * Enlarged frames in the colours of their owner, made when first shown or shortly before.
 * @param {(sprite: object) => string|number} [nameOf] tells pictures apart; each decoded one is its own if omitted
 * @param {(sprite: object) => object|undefined} [originalOf] the larger picture that a sprite was shrunk from; `scale`
 *   gets it, and as its fourth and fifth argument the size to make of it
 * @param {() => void} [arrived] an enlarged frame can be drawn from now on
 */
export function createFineFrames(
	video,
	{
		scale = (rgba, w, h, piece) => () => enlarge(rgba, w, h, piece),
		keptPixels,
		pool = createPicturePool(keptPixels === undefined ? undefined : keptPixels * 20),
		budget = createFrameBudget(),
		nameOf = null,
		originalOf = null,
		arrived = () => {},
	} = {},
) {
	const ids = new WeakMap();
	const looks = new WeakMap(); // palette → { version, key }
	const kept = pool.cache();
	const begun = new Map(); // key → { sprite, pixels, finish }, in the order of asking
	let nextId = 0;
	let looked = -1;
	let closed = false;
	const lookOf = (palette) => {
		const version = palette.getVersion?.()?.value ?? 0;
		let look = looks.get(palette);
		if (look?.version !== version) {
			let [a, b] = [0x811c9dc5, 0x1505];
			for (const v of palette.colorData()) {
				a = Math.imul(a ^ v, 0x01000193);
				b = (Math.imul(b, 33) + v) | 0;
			}
			look = { version, key: `${a}.${b}` };
			looks.set(palette, look);
		}
		return look.key;
	};
	const keyOf = (sprite, palette, piece) => {
		if (!ids.has(sprite.pixels)) ids.set(sprite.pixels, nameOf?.(sprite) ?? nextId++);
		const { x, y } = sprite.Frame;
		return `${ids.get(sprite.pixels)},${x},${y},${sprite.renderFlags},${palette ? lookOf(palette) : ""}${piece ? ",piece" : ""}`;
	};
	/** Take in one frame if it is ready. */
	const collect = (key) => {
		const { sprite, pixels, finish } = begun.get(key);
		const { x, y, w, h } = sprite.Frame;
		const dense = finish();
		if (dense === null) return;
		begun.delete(key);
		if (!dense) {
			closed = true; // `scale` cannot, and has logged why
			return;
		}
		video.setDensePixels(pixels, 2, dense, () => true, true);
		const fine = video.createSprite(new Region(x, y, w, h), pixels, PixelFormat.rgba32Bit());
		fine.renderFlags = sprite.renderFlags;
		const saved = kept.put(key, fine);
		if (saved) arrived();
		return saved;
	};
	const begin = (key, sprite, palette, piece, ahead) => {
		if (begun.size >= UNDER_WAY || !budget.allows(ahead)) return false;
		return budget.run(() => {
			const pixels = toRGBA(sprite, palette);
			if (!pixels) return false;
			const request = requestOf(sprite, pixels, originalOf?.(sprite));
			const finish = scale(...request, ...(piece ? [piece] : []));
			begun.set(key, { sprite, pixels, finish });
			return true;
		});
	};
	/** Once for each drawn picture: take in what the graphics card has finished. */
	const collectAll = () => {
		if (!begun.size || looked === budget.picture) return;
		looked = budget.picture;
		for (const key of begun.keys()) {
			if (!budget.allows()) break;
			budget.run(() => collect(key));
		}
	};
	return {
		stats: () => {
			// A reply can wait here until the next frame budget. Never collect it just to measure.
			let awaitingPickup = 0;
			for (const { finish } of begun.values()) if (finish.ready?.()) awaitingPickup++;
			return {
				...kept.stats(begun.size),
				awaitingPickup,
			};
		},
		get size() {
			return kept.size;
		},
		/** The enlarged twin of `sprite` in the colours of `palette`, or null to draw it as it is. `piece`: see `enlarge`. */
		of(sprite, palette, piece = false) {
			if (closed || !sprite?.pixels || !(palette || sprite.format?.Bpp === 4)) return null;
			collectAll();
			const key = keyOf(sprite, palette, piece);
			const fine = kept.get(key);
			if (fine) return fine;
			// Without the shader a frame is ready at once.
			if (begun.has(key) || !begin(key, sprite, palette, piece, false)) return null;
			return budget.run(() => collect(key)) ?? null;
		},
		/** Once for each drawn picture, for work that goes on while none of the frames is drawn. */
		collect: collectAll,
		/** Forget all of them. */
		clear() {
			kept.clear();
			begun.clear();
		},
		/** Make a frame that will be shown soon. @returns {boolean} false to ask again later */
		prepare(sprite, palette, piece = false) {
			if (!sprite?.pixels || !palette) return true;
			const key = keyOf(sprite, palette, piece);
			return kept.has(key) || begun.has(key) || begin(key, sprite, palette, piece, true);
		},
	};
}
