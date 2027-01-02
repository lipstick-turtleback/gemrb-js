// Window art at twice its size (owner requests 2026-12-24 and 2026-12-25; packages/finer-pictures/docs/how-it-works.md §
// Window art): backgrounds, buttons, icons, portraits and the cursor. The ported engine stays
// as it is: this wraps the one call that draws them (Video::BlitSprite, Video.cpp:178-202). The original
// shows until its enlarged twin is there. Letters, creatures and the world are drawn by other calls.
// SPDX-License-Identifier: GPL-2.0-or-later
import { decodeRLEData, mainLogger, PixelFormat, Region, Sprite2D } from "@gemrb-js/engine";
import { createWorkerScale } from "../making/scale-client.js";
import { createFineFrames } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";
import { blitInk, ICON_BUTTON, iconLine } from "./icon-line.js";
import { createIconShadows } from "./icon-shadow.js";

/** Larger pictures, such as the map of the world, stay as they are. */
export const LARGEST = 1_200_000;
/** Pixels of the largest part of a figure; those of the game have about 20,000. */
export const LARGEST_JOINED = 200_000;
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
 * @param {object} shadows createIconShadows'
 */
function watchIcons(video, Button, shadows) {
	const icons = new WeakSet();
	const singles = new WeakSet(); // those in a slot, and not a part of a figure
	const wholes = new WeakMap(); // the first half of a figure's part → both
	const seconds = new WeakMap(); // the other half → the first
	const { spriteFit } = video;
	video.spriteFit = function (sprite, ...rest) {
		const fitted = spriteFit.call(this, sprite, ...rest);
		if (fitted !== sprite) shadows.note(fitted, sprite);
		return fitted;
	};
	const { setPicture, stackPicture } = Button.prototype;
	const small = ({ frame }) => frame.w <= ICON_BUTTON && frame.h <= ICON_BUTTON;
	const note = (picture) => {
		if (!picture) return;
		icons.add(picture);
		const original = shadows.originalOf(picture); // the cursor shows it while the item is carried
		if (original) icons.add(original);
	};
	Button.prototype.setPicture = function (picture) {
		setPicture.call(this, picture);
		if (!small(this) || !this.picture) return;
		note(this.picture);
		singles.add(this.picture);
		singles.add(shadows.originalOf(this.picture) ?? this.picture);
	};
	Button.prototype.stackPicture = function (picture) {
		const before = this.pictureList?.at(-1);
		stackPicture.call(this, picture);
		note(picture);
		// The body and each thing it wears come as two halves (CharAnimations.cpp:3110-3137). Enlarged one by one, they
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
		isSingle: (sprite) => singles.has(sprite),
		/** A part of the panel has its own edges; a dark line around it looks cut out (owner request, ICONRULE-1). */
		isPlain: (sprite) => Boolean((shadows.originalOf(sprite) ?? sprite).plain),
		wholeOf: (sprite) => wholes.get(sprite),
		firstOf: (sprite) => seconds.get(sprite),
		restore() {
			video.spriteFit = spriteFit;
			Object.assign(Button.prototype, { setPicture, stackPicture });
		},
	};
}

/**
 * Draw window art from enlarged twins from now on, as long as the switch says so.
 * @param {object} video the engine's driver
 * @param {{art: boolean}} choice bindDetail's, read at every draw, so the switch works at once
 * @param {() => void} arrived windows keep their picture until something in them changes: draw them again
 * @param {{Button: Function, line?: ((sprite: object, p: object, flags: number) => void) | null, scale?: Function, iconScale?: Function, caches?: object, pool?: object,
 *   shadows?: object, WindowManager?: Function}} parts the engine's classes, what is shared with other parts,
 *   and `line` for icons without a twin (createIconLines); null for no lines at all
 * @returns {() => void} puts the engine's own methods back
 */
export function installWindowArt(video, choice, arrived, parts) {
	const budget = createFrameBudget();
	const log = (why) => mainLogger.warning("WindowArt", "{}", why);
	const shadows = parts.shadows ?? createIconShadows(video, contentName, parts.pool, budget);
	const icons = watchIcons(video, parts.Button, shadows);
	const wanted = () => choice.art && video.density > 1;
	/** The twins of one of the two kinds. */
	const kind = (make, lineOf) => {
		let scale = null;
		let prepared = false;
		const twins = createFineFrames(video, {
			scale: (...args) => scale(...args),
			budget,
			pool: parts.pool,
			nameOf: contentName,
			originalOf: shadows.originalOf,
			lineOf,
			arrived,
		});
		return {
			stats: twins.stats,
			of(sprite) {
				scale ??= make();
				return twins.of(sprite, sprite.getPalette?.());
			},
			/** Once for each drawn picture. */
			turn() {
				if (!wanted()) return twins.size ? twins.clear() : undefined;
				scale ??= make();
				prepared ||= scale.prepare?.() ?? true;
				twins.collect();
			},
		};
	};
	const windows = kind(() => parts.scale ?? createWorkerScale("windows", log));
	const small = kind(
		() => parts.iconScale ?? createWorkerScale("icons", log),
		(sprite, dense) => iconLine(video, sprite, dense),
	);
	if (parts.caches)
		Object.assign(parts.caches, {
			windows: windows.stats,
			icons: small.stats,
			shadows: shadows.stats,
		});
	const twinOf = (sprite, isIcon = icons.has(sprite)) => {
		if (isIcon) return wanted() ? small.of(sprite) : null;
		const { w, h } = sprite.Frame;
		return wanted() && w * h <= LARGEST ? windows.of(sprite) : null;
	};
	/** The dark line of an icon lies under it: over it, it would take width from thin shafts and hilts. */
	const lineUnder = (icon, twin, p, _clip, flags = 0) => {
		if (twin?.line) blitInk(video, twin.line, p, flags, [0, 0, 0], 255);
		else parts.line?.(icon, p, flags);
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
		const shown = whole ?? sprite;
		const single = icons.isSingle(sprite);
		const parted = single || (icons.has(shown) && wanted()) ? shadows.of(shown) : null;
		if (parted === undefined) return blit.call(this, sprite, ...rest); // no time left in this picture
		const twin = twinOf(parted?.clean ?? shown, icons.has(shown));
		// At its own size a cut edge is hard, so the original stays until the twin is there, whose edge is soft.
		if (parted && twin) blit.call(this, parted.soft, ...rest);
		if (single && parts.line !== null && !icons.isPlain(sprite))
			lineUnder(parted?.clean ?? shown, twin, ...rest);
		if (whole && twin) drawnWhole = sprite;
		return blit.call(this, twin ?? sprite, ...rest);
	};
	// A cursor that is gray over a disabled button goes past the call above (WindowManager.cpp:522-524).
	const manager = parts.WindowManager?.prototype;
	const { drawCursor } = manager ?? {};
	const { blitGameSprite } = video;
	if (manager)
		manager.drawCursor = function (...args) {
			video.blitGameSprite = function (sprite, ...rest) {
				return blitGameSprite.call(this, twinOf(sprite) ?? sprite, ...rest);
			};
			try {
				return drawCursor.apply(this, args);
			} finally {
				video.blitGameSprite = blitGameSprite;
			}
		};
	video.swapBuffers = function (...args) {
		windows.turn();
		small.turn();
		if (shadows.turn()) arrived();
		return swap.apply(this, args);
	};
	return () => {
		video.blitSprite = blit;
		video.swapBuffers = swap;
		if (manager) manager.drawCursor = drawCursor;
		icons.restore();
	};
}
