/** Puts together what the network learns from: the icons of all games (icon-file.js), without those that are there twice. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { findShadow } from "@gemrb-js/shadow-finder";
import { withKnownShadow } from "./known-shadows.js";

/**
 * Icons with a shadow that the rules do not find; it would be taught as a part of the thing. The first is pink. The others are those of
 * 1,255 without a shadow by the rules on which the network of 2026-12-27 found one and was right.
 */
const WRONG = new Set([
	"Baldur's Gate Enhanced Edition/IBRAC26#0",
	"Icewind Dale Enhanced Edition/IXAIN#0",
	"IBELT13#0",
	"IBOW22#0",
]);
/** They stay in the list: those of the first game or the test would get other icons, the others or a copy from the next game would come in. */
const markWrong = (icon) => (WRONG.has(icon.name) ? { ...icon, isWrong: true } : icon);

/** Each with the shadow that the rules find. */
export const withShadow = (icons) =>
	icons.map((icon) => ({ ...icon, mask: findShadow(icon.rgba, icon.w, icon.h) }));

/** The share of its pixels that are there; a picture on a whole square of paper has nearly all. */
const fullness = ({ rgba, w, h }) =>
	rgba.reduce((sum, v, i) => sum + (i % 4 === 3 && v >= 128 ? 1 : 0), 0) / (w * h);

/** A scroll that shows the picture of its spell, and not a thing. A rolled one is a thing. */
const isSpell = (icon) =>
	/^SP(WI|PR)/.test(icon.name) || (/^ISCR/.test(icon.name) && fullness(icon) > 0.85);

/** Pictures of spells without a shadow; those on which the rules find one are scrolls. */
const stonesOf = ({ spells }) => withShadow(spells).filter(({ mask }) => mask === null);

/** There are few signs, so they are there several times: about one in ten of the pictures without a shadow is a sign. */
function repeatSigns(signs, stones) {
	if (!signs.length) return [];
	const times = Math.ceil(stones.length / 9 / signs.length);
	return Array(times).fill(signs).flat();
}

/** Two pictures that differ by less, of 255, are one thing, perhaps in another color: found by looking at pairs of both games. */
const ANOTHER = 8;
const FIELDS = 12;

/** A picture made small: the mean colors of 12 x 12 fields, and its size, both without the empty border. */
function sketch({ rgba, w, h }) {
	let [left, top, right, bottom] = [w, h, 0, 0];
	const there = (x, y) => rgba[(y * w + x) * 4 + 3] >= 128;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++)
			if (there(x, y)) {
				[left, right] = [Math.min(left, x), Math.max(right, x + 1)];
				[top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
			}
	const [wide, high] = [right - left, bottom - top];
	const sums = new Float32Array(FIELDS * FIELDS * 4);
	const counts = new Uint16Array(FIELDS * FIELDS);
	for (let y = top; y < bottom; y++)
		for (let x = left; x < right; x++) {
			const row = Math.floor(((y - top) * FIELDS) / high);
			const field = row * FIELDS + Math.floor(((x - left) * FIELDS) / wide);
			counts[field]++;
			if (!there(x, y)) continue;
			const from = (y * w + x) * 4;
			for (let c = 0; c < 3; c++) sums[field * 4 + c] += rgba[from + c];
			sums[field * 4 + 3] += 255;
		}
	return { wide, high, fields: sums.map((sum, i) => sum / (counts[i >> 2] || 1)) };
}

function isLike(a, b) {
	if (Math.abs(a.wide - b.wide) > 3 || Math.abs(a.high - b.high) > 3) return false;
	let sum = 0;
	for (let i = 0; i < a.fields.length; i++) sum += Math.abs(a.fields[i] - b.fields[i]);
	return sum / a.fields.length < ANOTHER;
}

/** Those of `more` that show a thing neither `icons` nor one before it shows: the scrolls of spells, for one, are all alike. */
export function newOnes(more, icons) {
	const known = icons.map(sketch);
	return more.filter((icon) => {
		const own = sketch(icon);
		if (known.some((other) => isLike(own, other))) return false;
		known.push(own);
		return true;
	});
}

/**
 * All that the network learns from. What the games after the first add is only learned from, never tested on: so the test stays the same,
 * and marks can be compared.
 * @param {import("./icon-file.js").GameIcons[]} games
 * @returns {{icons: object[], plain: object[]}} the icons of items, and pictures without a shadow
 */
export function collectIcons([first, ...more], log = console.log) {
	const bare = (signs) => signs.map((sign) => ({ ...sign, mask: null }));
	let [icons, stones, signs] = [
		withShadow(first.items).map(withKnownShadow).map(markWrong),
		stonesOf(first),
		bare(first.signs),
	];
	for (const game of more) {
		const onlyToLearn = (list) =>
			list.map((icon) => ({ ...icon, name: `${game.name}/${icon.name}`, onlyToLearn: true }));
		const things = game.items.filter((icon) => !isSpell(icon));
		const spells = [...game.spells, ...game.items.filter(isSpell)];
		const items = onlyToLearn(newOnes(withShadow(things), icons)).map(markWrong);
		stones = [...stones, ...onlyToLearn(newOnes(stonesOf({ spells }), stones))];
		signs = [...signs, ...onlyToLearn(newOnes(bare(game.signs), signs))];
		icons = [...icons, ...items];
		log(`${items.filter((icon) => !icon.isWrong).length} new icons from ${game.name}`);
	}
	return { icons, plain: [...stones, ...repeatSigns(signs, stones)] };
}
