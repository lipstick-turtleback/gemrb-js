/** Which icons can be used for examples, and which of them are only for the test. */
// SPDX-License-Identifier: GPL-2.0-or-later

/** One item in so many is kept for the test. */
const TESTED = 8;

/** A bright thing, on which the rules find a black shadow well. */
function isBright({ rgba, mask }) {
	let [sum, dark, count] = [0, 0, 0];
	for (let i = 0; i < rgba.length; i += 4) {
		if (rgba[i + 3] < 128 || mask?.[i / 4]) continue;
		const light = rgba[i] + rgba[i + 1] + rgba[i + 2];
		sum += light;
		if (light < 60) dark++;
		count++;
	}
	return count > 60 && sum / count > 150 && dark / count < 0.2;
}

/** The parts of touching pixels, corners included. */
export function partsOf(w, h, there) {
	const seen = new Uint8Array(w * h);
	const parts = [];
	for (let start = 0; start < w * h; start++) {
		if (seen[start] || !there(start)) continue;
		const part = [start];
		seen[start] = 1;
		// bound: each pixel gets in once
		for (let n = 0; n < part.length; n++) {
			const [x, y] = [part[n] % w, Math.floor(part[n] / w)];
			for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
				for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
					const i = v * w + u;
					if (seen[i] || !there(i)) continue;
					seen[i] = 1;
					part.push(i);
				}
		}
		parts.push(part);
	}
	return parts;
}

/** How many there are, without single specks. */
export const countParts = (w, h, there) =>
	partsOf(w, h, there).filter(({ length }) => length > 4).length;

/** Without its shadow it is still in one piece. One that falls into more parts lost some of itself, as a halberd its black handle. */
function isWhole({ w, h, rgba, mask }) {
	const there = (i) => rgba[i * 4 + 3] >= 128;
	return !mask || countParts(w, h, (i) => there(i) && !mask[i]) <= countParts(w, h, there);
}

/**
 * @param {{name: string, w: number, h: number, rgba: Uint8Array, mask: Uint8Array|null, onlyToLearn?: boolean, isWrong?: boolean, known?: Uint8Array}[]} icons `mask` is the
 *   shadow that the rules find, `known` the right one (known-shadows.js); one that `isWrong` is not learned from
 * @returns {{toLearn: object[], toTest: object[]}} All pictures of an item, and those that look the same, are in one of the two: else the
 *   test would ask what was taught.
 */
export function chooseIcons(icons) {
	const good = icons.filter((icon) => isBright(icon) && isWhole(icon));
	const itemOf = ({ name }) => name.split("#")[0];
	const [groupOfItem, groupOfLook] = [new Map(), new Map()];
	for (const icon of good) {
		const [item, look] = [itemOf(icon), icon.rgba.join()];
		const group = groupOfItem.get(item) ?? groupOfLook.get(look) ?? groupOfItem.size;
		groupOfItem.set(item, group);
		groupOfLook.set(look, group);
	}
	const isTested = (icon) => !icon.onlyToLearn && groupOfItem.get(itemOf(icon)) % TESTED === 0;
	const toTest = good.filter(isTested);
	const [items, looks] = [
		new Set(toTest.map(itemOf)),
		new Set(toTest.map(({ rgba }) => rgba.join())),
	];
	/** Those with a known answer are learned from also when they are dark. */
	const known = icons
		.filter((icon) => icon.known && !items.has(itemOf(icon)) && !looks.has(icon.rgba.join()))
		.map((icon) => ({ ...icon, mask: icon.known, isKnown: true }));
	return {
		toLearn: [...good.filter((icon) => !isTested(icon) && !icon.known && !icon.isWrong), ...known],
		toTest,
	};
}
