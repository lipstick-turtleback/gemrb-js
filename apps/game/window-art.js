// Window art at twice its size (owner requests 2026-12-24 and 2026-12-25; docs/engine/mechanics/presentation/
// rendering.md § Window art): backgrounds, buttons, icons, portraits and the cursor. The ported engine stays
// as it is: this wraps the one call that draws them (Video::BlitSprite, Video.cpp:178-202). The original
// shows until its enlarged twin is there. Letters, creatures and the world are drawn by other calls.
// SPDX-License-Identifier: GPL-2.0-or-later
import { decodeRLEData, mainLogger, PixelFormat, Region, Sprite2D } from "@grb/engine";
import { createDoubler } from "./doubler.js";
import { createFineFrames } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";
import { LAYERS as LARGE_NETWORK } from "./shaders/cnn-x2-ul.js";
import { createTwinStore, openDisk, remembering } from "./twin-store.js";

/** Pixels of the originals kept, about five whole windows; each takes 36 bytes with its twin. */
const KEPT_PIXELS = 3_000_000;
/** The same for icons, about four hundred. */
const KEPT_ICON_PIXELS = 1_000_000;
/** Larger pictures, such as the map of the world, stay as they are. */
const LARGEST = 1_200_000;
/** The picture on a button of at most this size is an icon; portraits have taller ones. */
const ICON_BUTTON = 80;
/** Pixels of the largest part of a figure; those of the game have about 20,000. */
const LARGEST_JOINED = 200_000;
/** Bytes in the browser for each kind, packed. */
const WINDOWS_ON_DISK = 96_000_000;
const ICONS_ON_DISK = 32_000_000;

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

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);

/**
 * A picture made smaller, each new pixel the average of what it covers, in linear light and weighted by
 * opacity (as Video.spriteFit does it, but to a given size).
 */
export function shrink(rgba, w, h, W, H) {
	if (w === W && h === H) return rgba;
	const out = new Uint8Array(W * H * 4);
	for (let Y = 0; Y < H; Y++)
		for (let X = 0; X < W; X++) {
			const [left, right] = [(X * w) / W, ((X + 1) * w) / W];
			const [top, bottom] = [(Y * h) / H, ((Y + 1) * h) / H];
			const sum = [0, 0, 0];
			let covered = 0;
			for (let y = Math.floor(top); y < Math.min(h, bottom); y++)
				for (let x = Math.floor(left); x < Math.min(w, right); x++) {
					const part =
						(Math.min(x + 1, right) - Math.max(x, left)) *
						(Math.min(y + 1, bottom) - Math.max(y, top));
					const i = (y * w + x) * 4;
					const weight = part * rgba[i + 3];
					covered += weight;
					for (let c = 0; c < 3; c++) sum[c] += LINEAR[rgba[i + c]] * weight;
				}
			const o = (Y * W + X) * 4;
			if (covered <= 0) continue;
			for (let c = 0; c < 3; c++) out[o + c] = Math.round(255 * (sum[c] / covered) ** (1 / 2.2));
			out[o + 3] = Math.round((covered * W * H) / (w * h));
		}
	return out;
}

/** `double` for pictures that were shrunk to fit their slot too: `W`x`H` is made from all of the original. */
export function fitting(double) {
	return (rgba, w, h, W = 2 * w, H = 2 * h) => {
		if (W <= w && H <= h) return () => shrink(rgba, w, h, W, H);
		const finish = double(rgba, w, h);
		return () => {
			const twice = finish();
			return twice && shrink(twice, 2 * w, 2 * h, W, H);
		};
	};
}

/**
 * Two pictures drawn from one point as one, the second over the first; null when their colors differ.
 * @returns {Sprite2D | null}
 */
export function joinHalves(first, second) {
	const halves = [first, second];
	if (halves.some(({ format }) => format?.Bpp !== 1 || !format.HasColorKey)) return null;
	const palette = first.getPalette();
	const colors = palette?.colorData();
	const others = second.getPalette()?.colorData();
	if (!colors || !others?.every((value, i) => value === colors[i])) return null;
	const left = Math.max(...halves.map(({ Frame }) => Frame.x));
	const top = Math.max(...halves.map(({ Frame }) => Frame.y));
	const w = left + Math.max(...halves.map(({ Frame }) => Frame.w - Frame.x));
	const h = top + Math.max(...halves.map(({ Frame }) => Frame.h - Frame.y));
	if (w * h > LARGEST_JOINED) return null;
	const clear = first.format.ColorKey;
	const pixels = new Uint8Array(w * h).fill(clear);
	for (const { Frame, format, pixels: own } of halves) {
		const from = format.RLE ? decodeRLEData(own, Frame.size, format.ColorKey) : own;
		for (let y = 0, i = 0; y < Frame.h; y++)
			for (let x = 0, o = (y + top - Frame.y) * w + left - Frame.x; x < Frame.w; x++, i++, o++)
				if (from[i] !== format.ColorKey) pixels[o] = from[i];
	}
	return new Sprite2D(
		new Region(left, top, w, h),
		pixels,
		PixelFormat.paletted8Bit(palette, true, clear),
	);
}

/**
 * Remember which pictures are icons, and what they were shrunk from. Figures count too, with their armor, weapon, shield and
 * helmet (owner request 2026-12-25): these are laid over one another on a button of any size.
 * @param {object} video the engine's driver
 * @param {Function} Button the engine's class: the picture on a small button is an icon
 */
function watchIcons(video, Button) {
	const icons = new WeakSet();
	const originals = new WeakMap();
	const wholes = new WeakMap(); // the first half of a figure's part → both
	const seconds = new WeakMap(); // the other half → the first
	const { spriteFit } = video;
	video.spriteFit = function (sprite, ...rest) {
		const fitted = spriteFit.call(this, sprite, ...rest);
		if (fitted !== sprite) originals.set(fitted, sprite);
		return fitted;
	};
	const { setPicture, stackPicture } = Button.prototype;
	const small = ({ frame }) => frame.w <= ICON_BUTTON && frame.h <= ICON_BUTTON;
	const note = (picture) => {
		if (!picture) return;
		icons.add(picture);
		const original = originals.get(picture); // the cursor shows it while the item is carried
		if (original) icons.add(original);
	};
	Button.prototype.setPicture = function (picture) {
		setPicture.call(this, picture);
		if (small(this)) note(this.picture);
	};
	Button.prototype.stackPicture = function (picture) {
		const before = this.pictureList?.at(-1);
		stackPicture.call(this, picture);
		note(picture);
		// The body and each thing it wears come as two halves (CharAnimations.cpp:3001-3028). Enlarged one by one, they
		// would leave a line where they meet.
		if (!picture || !before || small(this) || seconds.has(before)) return;
		const whole = joinHalves(before, picture);
		if (!whole) return;
		note(whole);
		wholes.set(before, whole);
		seconds.set(picture, before);
	};
	return {
		has: (sprite) => icons.has(sprite),
		originalOf: (sprite) => originals.get(sprite),
		wholeOf: (sprite) => wholes.get(sprite),
		firstOf: (sprite) => seconds.get(sprite),
		restore() {
			video.spriteFit = spriteFit;
			Object.assign(Button.prototype, { setPicture, stackPicture });
		},
	};
}

/** What to enlarge with, made when a switch first asks for it. */
function makeScale(name, budget, network, limit) {
	const log = (why) => mainLogger.warning("WindowArt", "{} stay as they are: {}", name, why);
	const forgets = (why) =>
		mainLogger.warning("WindowArt", "enlarged {} are not kept in the browser: {}", name, why);
	const double = createDoubler(log, budget, { network });
	const store = createTwinStore(() => openDisk(`grb-twins-${name}`), limit, forgets);
	const scale = remembering(fitting(double), "1", store);
	scale.prepare = double.prepare;
	return scale;
}

/**
 * Draw window art from enlarged twins from now on, as long as the switches say so.
 * @param {object} video the engine's driver
 * @param {{windows: boolean, icons: boolean}} choice bindDetail's, read at every draw, so the switches work at once
 * @param {() => void} arrived windows keep their picture until something in them changes: draw them again
 * @param {{Button: Function, scale?: Function, iconScale?: Function}} parts
 * @returns {() => void} puts the engine's own methods back
 */
export function installWindowArt(video, choice, arrived, parts) {
	const budget = createFrameBudget();
	const icons = watchIcons(video, parts.Button);
	/** One of the two kinds: its twins, and whether its switch is on. */
	const kind = (wanted, keptPixels, make) => {
		let scale = null;
		let prepared = false;
		const twins = createFineFrames(video, {
			scale: (...args) => scale(...args),
			budget,
			keptPixels,
			nameOf: contentName,
			originalOf: icons.originalOf,
			arrived,
		});
		return {
			wanted: () => wanted() && video.density > 1,
			of(sprite) {
				scale ??= make();
				return twins.of(sprite, sprite.getPalette?.());
			},
			/** Once for each drawn picture. */
			turn() {
				if (!this.wanted()) return twins.size ? twins.clear() : undefined;
				scale ??= make();
				prepared ||= scale.prepare?.() ?? true;
				twins.collect();
			},
		};
	};
	const windows = kind(
		() => choice.windows,
		KEPT_PIXELS,
		() => parts.scale ?? makeScale("windows", budget, undefined, WINDOWS_ON_DISK),
	);
	const small = kind(
		() => choice.icons,
		KEPT_ICON_PIXELS,
		() => parts.iconScale ?? makeScale("icons", budget, LARGE_NETWORK, ICONS_ON_DISK),
	);
	const twinOf = (sprite) => {
		if (small.wanted() && icons.has(sprite)) return small.of(sprite);
		const { w, h } = sprite.Frame;
		return windows.wanted() && w * h <= LARGEST ? windows.of(sprite) : null;
	};
	const blit = video.blitSprite;
	const swap = video.swapBuffers;
	let drawnWhole = null;
	video.blitSprite = function (sprite, ...rest) {
		const first = icons.firstOf(sprite);
		const isDrawn = first !== undefined && first === drawnWhole;
		drawnWhole = null;
		if (isDrawn) return undefined; // with its other half, just before
		if (first) return blit.call(this, sprite, ...rest); // the whole is not there yet
		const whole = icons.wholeOf(sprite);
		const twin = twinOf(whole ?? sprite);
		if (whole && twin) drawnWhole = sprite;
		return blit.call(this, twin ?? sprite, ...rest);
	};
	video.swapBuffers = function (...args) {
		windows.turn();
		small.turn();
		return swap.apply(this, args);
	};
	return () => {
		video.blitSprite = blit;
		video.swapBuffers = swap;
		icons.restore();
	};
}
