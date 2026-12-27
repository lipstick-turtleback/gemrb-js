// The network's answer, checked: some of its mistakes can be told.
// SPDX-License-Identifier: MIT

import { ALIKE, BLACK, DARK, groups, isOneColor, isWhole } from "./mask.js";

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
/** What has the shape of the thing, only moved, is its shadow. Then it may be lighter, the thing may be in many pieces, as flames, and
 * the shadow may have several colors, if this share of it is nearly black. */
const [SAME_SHAPE, FARTHEST, STILL_DARKER, NEARLY_BLACK] = [0.6, 14, 0.85, 0.8];

/** A shadow has one color. So this many touching pixels are a part of the thing, the string of a bow or a chain, if they are lighter than the
 * shadow by the second number (red, green and blue together) and more colorful by the third (the largest of the three less the smallest).
 * The gray rim of a shadow is not. */
const [PART, LIGHTER, STRONGER] = [6, 30, 18];

/**
 * How well a mask is the thing itself, moved: of all pixels that are marked or on which the moved thing would throw its shadow, the
 * share that are both. The best of all moves counts; 1 is a perfect shadow.
 */
function likeTheThing(mask, w, h, clear) {
	const thing = [];
	let taken = 0;
	for (let i = 0; i < mask.length; i++) {
		if (mask[i]) taken++;
		else if (!clear(i)) thing.push([i % w, Math.floor(i / w)]);
	}
	let best = 0;
	for (let down = 0; down <= FARTHEST; down++)
		for (let right = -FARTHEST; right <= FARTHEST; right++) {
			let [both, missing] = [0, 0];
			for (const [x, y] of thing) {
				if (x + right < 0 || x + right >= w || y + down >= h) continue;
				const i = (y + down) * w + x + right;
				if (clear(i)) missing++;
				else if (mask[i]) both++;
			}
			best = Math.max(best, both / (taken + missing));
		}
	return best;
}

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
	const isLarge = taken >= (taken + left) * PLAUSIBLE;
	const isDark = (share) => shade <= ANY_THING || shade * left < light * share;
	if (!isLarge || !isDark(STILL_DARKER)) return null;
	const isInOne = most >= taken * ENOUGH_IN_ONE || isOneColor(out, rgba, ALIKE);
	const black = out.reduce((sum, one, i) => sum + (one && lightOf(i) <= BLACK ? 1 : 0), 0);
	if (!isInOne && black < taken * NEARLY_BLACK) return null;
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
	if (isInOne && isDark(DARKER) && isWhole(loose.length <= left * FEW ? swept : out, w, h, clear))
		return swept;
	return likeTheThing(out, w, h, clear) >= SAME_SHAPE ? swept : null;
}
