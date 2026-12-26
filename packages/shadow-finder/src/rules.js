// Finds a painted shadow by rules, without the network: for pictures of any size, and where the network cannot run.
// SPDX-License-Identifier: MIT

import { ALIKE, BLACK, DARK, groups, isOneColor, isWhole } from "./mask.js";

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

/** The farthest a shadow is thrown to the right and down. */
const FARTHEST = 14;
/** A shadow is no lighter than this, and its rim than that. */
const DARKEST = 170;
const RIM = 230;
/** One of a single flat color may be lighter if it is nearly gray, as under some gems and a book. */
const [LIGHTEST, FLAT, NEARLY_GRAY] = [330, 0.75, 40];
/** Shares of the pixels that the thing's own shape, moved, leaves uncovered: dark ones, those in the color of the
 * shadow, and in exactly that color. Stones behind spells are dark as well, but in twenty colors. */
const [ALL_DARK, IN_COLOR, IN_ONE] = [0.9, 0.6, 0.3];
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
