/** Reads the icons that the network learns from out of the games, with the engine. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import { findShadow } from "../../apps/game/icon-shadow.js";
import { openHarness } from "../../tools/chu-harness.mjs";
import { itemIcons, slotSigns, spellIcons } from "../../tools/icon-shadow-sheet.mjs";
import { FIRST_GAME, MORE_GAMES } from "../settings.js";

/** The engine with the files of a game. */
export const openGame = async (root = FIRST_GAME) => (await openHarness({ root })).engine;

/** Each with the shadow that the rules find. */
const withShadow = (icons) =>
	icons.map((icon) => ({ ...icon, mask: findShadow(icon.rgba, icon.w, icon.h) }));
export const readItems = (engine) => withShadow(itemIcons(engine));
export const readSpellsAndSigns = (engine) =>
	withShadow([...slotSigns(engine), ...spellIcons(engine)]);

/** Pictures of spells without a shadow; those on which the rules find one are scrolls. */
const readStones = (engine) => withShadow(spellIcons(engine)).filter(({ mask }) => mask === null);

/** There are few signs, so they are there several times: one in five of the pictures without a shadow is a sign. */
function readSigns(engine, stones) {
	const signs = slotSigns(engine).map((sign) => ({ ...sign, mask: null }));
	const times = Math.ceil(stones.length / 4 / signs.length);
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
 * @returns {Promise<{icons: object[], plain: object[]}>} the icons of items, and pictures without a shadow
 */
export async function collectIcons(log = console.log) {
	const first = await openGame();
	const stones = readStones(first);
	let [icons, plain] = [readItems(first), [...stones, ...readSigns(first, stones)]];
	for (const root of MORE_GAMES) {
		const game = basename(root);
		if (!existsSync(resolve(root, "chitin.key"))) {
			log(`without the icons of ${game}: it is not in ${root}`);
			continue;
		}
		const engine = await openGame(root);
		const onlyToLearn = (list) =>
			list.map((icon) => ({ ...icon, name: `${game}/${icon.name}`, onlyToLearn: true }));
		const items = onlyToLearn(newOnes(readItems(engine), icons));
		plain = [...plain, ...onlyToLearn(newOnes(readStones(engine), plain))];
		icons = [...icons, ...items];
		log(`${items.length} new icons from ${game}`);
	}
	return { icons, plain };
}
