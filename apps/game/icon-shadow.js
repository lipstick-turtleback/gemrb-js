// The shadows of items and of the figure in the inventory (owner request 2026-12-25; docs/engine/mechanics/presentation/
// rendering.md § Soft shadows). They are a part of the pictures: black, solid or half transparent, with stepped edges.
// SPDX-License-Identifier: GPL-2.0-or-later
import { PixelFormat, Region } from "@gemrb-js/engine";
import { shrink } from "@gemrb-js/upscalers";
import { toRGBA } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";
import { createPicturePool } from "./picture-cache.js";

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

/** The farthest a shadow is thrown to the right and down. */
const FARTHEST = 14;
/** Colors this near to each other, all three together, are one color. */
const ALIKE = 24;
/** A shadow is no lighter than this, and its rim than that. */
const DARKEST = 170;
const RIM = 230;
/** One of a single flat color may be lighter if it is nearly gray, as under some gems and a book. */
const [LIGHTEST, FLAT, NEARLY_GRAY] = [330, 0.75, 40];
/** Shares of the pixels that the thing's own shape, moved, leaves uncovered: dark ones, those in the color of the
 * shadow, and in exactly that color. Stones behind spells are dark as well, but in twenty colors. */
const [ALL_DARK, IN_COLOR, IN_ONE] = [0.9, 0.6, 0.3];
/** What is taken in the end is in one color, or nearly: else it is the dark side of a stone, an egg or a potion. */
const [MOST_IN_ONE, MOST_NEAR, NEAR] = [0.42, 0.7, 9];
/** A thin dark thing may fall apart without what was taken: so many crumbs, each this share of it at most, are too many. */
const [CRUMBS, CRUMB] = [3, 0.04];
/** A shadow and the dark line around the thing are together at most this many times the thing. */
const LARGEST = 2;
/** The moved thing and the shadow found agree on at least this share of their pixels. */
const FITS = 0.5;
/** Dark pixels that lie alone in the shadow, up to so many together, are not of the thing. */
const ODD = 3;
const BESIDE = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
];

/**
 * A shadow is most often the thing itself, moved to the right and down and filled with one dark color. So whatever has
 * nothing behind it at that distance is shadow, and in one color.
 * @returns {Uint8Array | null} 1 for each pixel of the shadow
 */
function thrownShadow(rgba, w, h, light) {
	const size = w * h;
	const solid = new Uint8Array(size);
	const inks = []; // the different colors
	const ink = new Uint16Array(size);
	const known = new Map();
	const words = new Uint32Array(rgba.slice(0, size * 4).buffer);
	for (let i = 0; i < size; i++) {
		if (rgba[i * 4 + 3] < 192) continue;
		solid[i] = 1;
		if (!known.has(words[i])) {
			known.set(words[i], inks.length);
			inks.push([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]);
		}
		ink[i] = known.get(words[i]);
	}
	if (inks.length < 2) return null; // one color is a thing without a shadow
	const alike = (a, b) =>
		Math.abs(inks[a][0] - inks[b][0]) +
			Math.abs(inks[a][1] - inks[b][1]) +
			Math.abs(inks[a][2] - inks[b][2]) <=
		ALIKE;
	const counts = new Uint16Array(inks.length);
	const likely = [];
	for (let dy = 0; dy <= FARTHEST; dy++)
		for (let dx = 0; dx <= FARTHEST; dx++) {
			if (dx + dy < 2) continue;
			counts.fill(0);
			let [out, dark] = [0, 0];
			for (let y = 0, i = 0; y < h; y++)
				for (let x = 0; x < w; x++, i++) {
					if (!solid[i] || (x + dx < w && y + dy < h && solid[i + dy * w + dx])) continue;
					out++;
					counts[ink[i]]++;
					if (light(i) < RIM) dark++;
				}
			let color = 0;
			for (let c = 1; c < counts.length; c++) if (counts[c] > counts[color]) color = c;
			const [r, g, b] = inks[color];
			const flat =
				r + g + b <= LIGHTEST &&
				Math.max(r, g, b) - Math.min(r, g, b) <= NEARLY_GRAY &&
				counts[color] >= out * FLAT;
			if (!flat && (r + g + b > DARKEST || dark < out * ALL_DARK || counts[color] < out * IN_ONE))
				continue;
			let own = 0;
			for (let c = 0; c < counts.length; c++) if (counts[c] && alike(c, color)) own += counts[c];
			if (own < SMALLEST || own < out * IN_COLOR) continue;
			likely.push({ dx, dy, color, score: own * (own / out) ** 2 });
		}
	likely.sort((a, b) => b.score - a.score);
	const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
	const at = (x, y) => inside(x, y) && solid[y * w + x] === 1;
	const cut = ({ dx, dy, color }) => {
		const mask = new Uint8Array(size);
		const far = Math.max(dx, dy);
		const shade = (i) => solid[i] === 1 && alike(ink[i], color);
		/** Away from the light there is only shadow, until it ends. */
		const ends = (x, y, sx, sy) => {
			for (let k = 1; k <= far + 1; k++) {
				const [X, Y] = [Math.round(x + sx * k), Math.round(y + sy * k)];
				if (!at(X, Y)) return true;
				const i = Y * w + X;
				if (!shade(i))
					return light(i) < RIM && !at(Math.round(x + sx * (k + 1)), Math.round(y + sy * (k + 1)));
			}
			return false;
		};
		for (let y = 0, i = 0; y < h; y++)
			for (let x = 0; x < w; x++, i++)
				if (shade(i) && (ends(x, y, dx / far, dy / far) || ends(x, y, 1, 0) || ends(x, y, 0, 1)))
					mask[i] = 1;
		// shadow that ends at another part of the thing, as inside a ring: beside nothing, and thrown by what is up there
		for (const patch of groups(w, h, (i) => shade(i) && !mask[i])) {
			const cast = patch.every((i) => at((i % w) - dx, ((i / w) | 0) - dy));
			const open = patch.some((i) => {
				const [x, y] = [i % w, (i / w) | 0];
				return BESIDE.some(([a, b]) => inside(x + a, y + b) && !at(x + a, y + b));
			});
			if (open && cast) for (const i of patch) mask[i] = 1;
		}
		for (let pass = 0; pass < far; pass++) {
			const more = [];
			for (let y = 0, i = 0; y < h; y++)
				for (let x = 0; x < w; x++, i++) {
					if (mask[i] || !shade(i)) continue;
					const near = BESIDE.filter(([a, b]) => at(x + a, y + b) && mask[i + b * w + a]);
					if (near.length >= 2) more.push(i);
				}
			if (!more.length) break;
			for (const i of more) mask[i] = 1;
		}
		let [both, either] = [0, 0];
		for (let y = 0, i = 0; y < h; y++)
			for (let x = 0; x < w; x++, i++) {
				const from = i - dy * w - dx;
				const thrown = at(x - dx, y - dy) && !mask[from] && !(solid[i] && !mask[i]);
				if (thrown && mask[i]) both++;
				if (thrown || mask[i]) either++;
			}
		return { mask, fit: both / (either || 1) };
	};
	let best = null;
	for (const one of likely.slice(0, 6)) {
		const made = cut(one);
		if (made.fit >= FITS && made.fit > (best?.fit ?? 0)) best = made;
	}
	return best?.mask ?? null;
}

/**
 * Take what is left of the rim of a shadow: dark pixels between it and nothing that touch nothing bright, and at last
 * the odd pixels that nothing holds any more.
 */
function peelRim(mask, w, h, clear, light) {
	const around = (x, y, wanted) => {
		for (let Y = y - 1; Y <= y + 1; Y++)
			for (let X = x - 1; X <= x + 1; X++)
				if (wanted(X, Y, X >= 0 && Y >= 0 && X < w && Y < h ? Y * w + X : -1)) return true;
		return false;
	};
	for (let pass = 0; pass < 3; pass++) {
		const more = [];
		for (let y = 0, i = 0; y < h; y++)
			for (let x = 0; x < w; x++, i++)
				if (
					!clear(i) &&
					!mask[i] &&
					light(i) < RIM &&
					around(x, y, (_x, _y, o) => o >= 0 && mask[o] === 1) &&
					around(x, y, (_x, _y, o) => o < 0 || clear(o)) &&
					!around(x, y, (_x, _y, o) => o >= 0 && !clear(o) && !mask[o] && light(o) >= RIM)
				)
					more.push(i);
		if (!more.length) break;
		for (const i of more) mask[i] = 1;
	}
	for (const group of groups(w, h, (i) => !clear(i) && !mask[i]))
		if (
			group.length <= ODD &&
			group.every((i) => light(i) < RIM) &&
			group.some((i) => around(i % w, (i / w) | 0, (_x, _y, o) => o >= 0 && mask[o] === 1))
		)
			for (const i of group) mask[i] = 1;
}

/** Whether what is left is still the thing: not a splinter of it, and in one piece or in a few whole ones. */
function isWhole(mask, w, h, clear) {
	let [taken, left] = [0, 0];
	for (let i = 0; i < mask.length; i++) {
		if (mask[i]) taken++;
		else if (!clear(i)) left++;
	}
	if (taken > left * LARGEST) return false;
	const crumbs = (wanted) =>
		groups(w, h, wanted).filter(({ length }) => length <= left * CRUMB).length;
	return crumbs((i) => !clear(i) && !mask[i]) - crumbs((i) => !clear(i)) < CRUMBS;
}

/** Whether the marked pixels have one color, as a shadow does. */
function isOneColor(mask, rgba, alike = NEAR) {
	const counts = new Map();
	let all = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		const color = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
		counts.set(color, (counts.get(color) ?? 0) + 1);
		all++;
	}
	let [most, color] = [0, 0];
	for (const [c, n] of counts) if (n > most) [most, color] = [n, c];
	if (most >= all * MOST_IN_ONE) return true;
	const apart = (c, shift) => Math.abs(((c >> shift) & 255) - ((color >> shift) & 255));
	let near = 0;
	for (const [c, n] of counts) if (apart(c, 16) + apart(c, 8) + apart(c, 0) <= alike) near += n;
	return near >= all * MOST_NEAR;
}

/** What the network marks is a shadow only from this share of the picture on: it nibbles at the dark edges of stones. */
const PLAUSIBLE = 0.04;
/** This share of it has exactly one color; less than for the rules, which mark more that is none. */
const ENOUGH_IN_ONE = 0.28;
/** Dark pixels apart from the thing, up to so many together, go with its shadow. */
const LOOSE = 6;
/** Such pixels are at most this share of what is left; more are crumbs of a dark thing, as the legs of a spider. */
const FEW = 0.03;
/** A color lighter than this, red, green and blue together, may have at most that share of the light of the thing: gems have gray
 * shadows, but signs are of one color themselves. */
const [ANY_THING, DARKER] = [100, 0.6];

/** A shadow has one color. So this many touching pixels are a part of the thing, the string of a bow or a chain, if they are lighter than the
 * shadow by the second number (red, green and blue together) and more colorful by the third (the largest of the three less the smallest).
 * The gray rim of a shadow is not. */
const [PART, LIGHTER, STRONGER] = [6, 30, 18];

/**
 * The network's answer without its mistakes that can be told: a part inside the thing that is not of the shadow's color is a
 * hole in it, one with a color of its own that touches the thing belongs to it, and what is small, of many colors or not darker than the thing is no shadow at all.
 * @param {Uint8Array} mask
 * @returns {Uint8Array | null}
 */
export function plausible(mask, rgba, w, h) {
	const colorOf = (i) => (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
	const lightOf = (i) => rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2];
	const clear = (i) => rgba[i * 4 + 3] === 0;
	const counts = new Map();
	for (let i = 0; i < mask.length; i++)
		if (mask[i]) counts.set(colorOf(i), (counts.get(colorOf(i)) ?? 0) + 1);
	let [color, most] = [0, 0];
	for (const [c, n] of counts) if (n > most) [color, most] = [c, n];
	const inside = (i) => {
		const x = i % w;
		return (
			x > 0 &&
			x < w - 1 &&
			i >= w &&
			i < w * (h - 1) &&
			![i - 1, i + 1, i - w, i + w].some((n) => clear(n))
		);
	};
	const out = mask.slice();
	for (const group of groups(w, h, (i) => mask[i] === 1))
		if (group.every(inside) && group.filter((i) => colorOf(i) === color).length < group.length / 2)
			for (const i of group) out[i] = 0;
	const shade = (color >> 16) + ((color >> 8) & 255) + (color & 255);
	const strength = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);
	const strong = strength(color >> 16, (color >> 8) & 255, color & 255) + STRONGER;
	const ofItsOwn = (i) =>
		out[i] === 1 &&
		lightOf(i) > shade + LIGHTER &&
		strength(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) > strong;
	const kept = (i) => !clear(i) && !mask[i];
	const touches = (i) => {
		const x = i % w;
		const y = (i - x) / w;
		for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
			for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++)
				if (kept(v * w + u)) return true;
		return false;
	};
	for (const group of groups(w, h, ofItsOwn))
		if (group.length >= PART && group.some(touches)) for (const i of group) out[i] = 0;
	let [taken, left, light] = [0, 0, 0];
	for (let i = 0; i < out.length; i++) {
		if (out[i]) taken++;
		else if (!clear(i)) {
			left++;
			light += lightOf(i);
		}
	}
	const isShadow =
		taken >= (taken + left) * PLAUSIBLE &&
		(shade <= ANY_THING || shade * left < light * DARKER) &&
		(most >= taken * ENOUGH_IN_ONE || isOneColor(out, rgba, ALIKE));
	if (!isShadow) return null;
	// a few dark pixels that hang on nothing but the shadow
	const loose = groups(w, h, (i) => !clear(i) && !out[i])
		.filter(
			(group) =>
				group.length <= LOOSE && group.length < left / 10 && group.every((i) => lightOf(i) < DARK),
		)
		.flat();
	const swept = out.slice();
	for (const i of loose) swept[i] = 1;
	// they are not what the thing falls into, unless they are many
	return isWhole(loose.length <= left * FEW ? swept : out, w, h, clear) ? swept : null;
}

/** Whether it is a part of a figure: its shadow is half transparent black, which nothing else in these pictures is. */
function isFigure(rgba) {
	for (let o = 0; o < rgba.length; o += 4)
		if (rgba[o + 3] > 0 && rgba[o + 3] < 192 && rgba[o] + rgba[o + 1] + rgba[o + 2] < BLACK)
			return true;
	return false;
}

/**
 * Which pixels of a picture are its shadow: the half transparent ones of a figure, the moved copy of an item, or else what
 * is black and ends outside of it; and what is on their rim.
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
	const figure = any;
	const thrown = figure ? null : thrownShadow(rgba, w, h, light);
	if (thrown) {
		peelRim(thrown, w, h, clear, light);
		if (isOneColor(thrown, rgba) && isWhole(thrown, w, h, clear)) return thrown;
	}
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
	if (figure) return mask;
	peelRim(mask, w, h, clear, light);
	return isOneColor(mask, rgba) && isWhole(mask, w, h, clear) ? mask : null;
}

/** The network learned from icons of up to this size; the drawings of item pages are larger and have no shadow but for a few. */
const LEARNED = 72;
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
		if (!find || W > LEARNED || H > LEARNED || isFigure(rgba)) return findShadow(rgba, W, H);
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
