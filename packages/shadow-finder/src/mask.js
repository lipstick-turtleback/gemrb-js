// What the rules and the check of the network share: groups of pixels, and what a shadow and the thing without it look like.
// SPDX-License-Identifier: MIT

/** Red, green and blue together: the shadow is black, or nearly. */
export const BLACK = 30;
/** The rim of an item's shadow has single dark gray pixels. */
export const DARK = 200;
/** Colors this near to each other, all three together, are one color. */
export const ALIKE = 24;
/** What is taken in the end is in one color, or nearly: else it is the dark side of a stone, an egg or a potion. */
const [MOST_IN_ONE, MOST_NEAR, NEAR] = [0.42, 0.7, 9];
/** A thin dark thing may fall apart without what was taken: so many crumbs, each this share of it at most, are too many. */
const [CRUMBS, CRUMB] = [3, 0.04];
/** A shadow and the dark line around the thing are together at most this many times the thing. */
const LARGEST = 2;

/** Groups of touching pixels that `wanted` accepts. @returns {number[][]} */
export function groups(w, h, wanted) {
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

/** Whether what is left is still the thing: not a splinter of it, and in one piece or in a few whole ones. */
export function isWhole(mask, w, h, clear) {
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
export function isOneColor(mask, rgba, alike = NEAR) {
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
