/**
 * The training set for the shadow finder (train-shadow-finder.mjs): pictures of items with a painted shadow, each with the right answer
 * for every pixel. Nobody marked the shadows of the game's icons by hand, so the answers cannot come from there. They are made instead:
 *
 *   1. Take the bright icons of the game. On a bright thing the rules of apps/game/icon-shadow.js find the black shadow well.
 *   2. Cut that shadow off. What is left is the thing alone. One that falls into more parts by it lost some of itself and is not used.
 *   3. Change the thing: mirror it, move it, tint it, and most often darken it, some to nearly black, with a black lining or a
 *      black line around it. Such things are what the rules get wrong.
 *   4. Paint a new shadow the way the artists did: the thing's own shape, moved to the right and down by up to 12 pixels, in one dark
 *      color, below the thing. Some get gray pixels on its rim, some an uneven color, and one in five no shadow at all.
 *   5. The pixels painted in step 4 are the answer.
 *
 * One example in eight is a bright icon as it is, with the shadow the rules find, and one in eight a picture of a spell without a
 * shadow or a carved sign on an empty slot: they have dark edges, which look like one.
 *
 * What the rules overlook in step 2 is taught as a part of the thing: that is the weak spot, so look at the pictures.
 *
 *   npm run shadows:examples -- [--count 240] [--first 0] [--out DIR]
 *
 * It writes `00000.png`, the picture, `00000-shadow.png`, the answer in white, and `examples.png` with all of them, as they are and
 * without the shadow. The same number always gives the same example, so the trainer makes them again and needs no files.
 * They are made from the art of the game: keep them out of git.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { findShadow } from "../apps/game/icon-shadow.js";
import { encodePng, openHarness, parseArgs } from "./chu-harness.mjs";
import { GROUND, itemIcons, slotSigns, spellIcons } from "./icon-shadow-sheet.mjs";

/** Where all that is only for training lies; it is not in git. */
export const TRAINING = "_shadow_training_";
/** Pixels of an example on each side; a multiple of 8, which the network needs. */
export const SIDE = 72;

/** All icons of the game's items, with the shadow that the rules find. */
export const readIcons = (engine, icons = itemIcons) =>
	icons(engine).map((icon) => ({ ...icon, mask: findShadow(icon.rgba, icon.w, icon.h) }));

/** Pictures without a shadow: those of spells on which the rules find none (the others are scrolls), and carved signs. */
export const readPlain = (engine) => {
	const stones = readIcons(engine, spellIcons).filter(({ mask }) => mask === null);
	const signs = slotSigns(engine).map((sign) => ({ ...sign, mask: null }));
	// there are few signs, so they are there several times: one in five of these pictures is a sign
	return [
		...stones,
		...Array(Math.ceil(stones.length / 4 / signs.length))
			.fill(signs)
			.flat(),
	];
};

/**
 * The trainer runs this in a page, so it uses nothing from outside of it.
 * @param {{name: string, w: number, h: number, rgba: Uint8Array, mask: Uint8Array|null}[]} icons
 * @param {{w: number, h: number, rgba: Uint8Array}[]} [plain] pictures that have no shadow
 * @returns `known`, the icons to learn from, `kept`, those of one item in eight, for the test, and `example(icons, number, painted)`,
 *   with `painted` only those of the steps 1 to 5
 */
export function createExamples(icons, side, plain = []) {
	const bright = ({ rgba, mask }) => {
		let [sum, dark, count] = [0, 0, 0];
		for (let i = 0; i < rgba.length; i += 4) {
			if (rgba[i + 3] < 128 || mask?.[i / 4]) continue;
			const light = rgba[i] + rgba[i + 1] + rgba[i + 2];
			sum += light;
			if (light < 60) dark++;
			count++;
		}
		return count > 60 && sum / count > 150 && dark / count < 0.2;
	};
	/** Parts of touching pixels, corners included, without single specks. */
	const partsOf = (w, h, there) => {
		const seen = new Uint8Array(w * h);
		let parts = 0;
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
			if (part.length > 4) parts++;
		}
		return parts;
	};
	/** A thing that falls into more parts lost some of itself, as a halberd its black handle. */
	const unbroken = ({ w, h, rgba, mask }) =>
		!mask ||
		partsOf(w, h, (i) => rgba[i * 4 + 3] >= 128 && !mask[i]) <=
			partsOf(w, h, (i) => rgba[i * 4 + 3] >= 128);
	const clean = icons.filter((icon) => bright(icon) && unbroken(icon));
	// all pictures of an item, and those that look the same, are on one side: else the test would ask what was taught
	const groupOf = new Map();
	const looks = new Map();
	for (const { name, rgba } of clean) {
		const item = name.split("#")[0];
		const look = rgba.join();
		const group = groupOf.get(item) ?? looks.get(look) ?? groupOf.size;
		groupOf.set(item, group);
		looks.set(look, group);
	}
	const isKept = ({ name }) => groupOf.get(name.split("#")[0]) % 8 === 0;
	const [known, kept] = [clean.filter((icon) => !isKept(icon)), clean.filter(isKept)];
	/** Every example has a number, and the same number always gives the same one (mulberry32, public domain). */
	let state = 0;
	const random = () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
	const between = (a, b) => a + random() * (b - a);
	const whole = (a, b) => Math.floor(between(a, b + 1));
	/** What is black on things themselves: a lining between two sides, as in an open cloak, and a line around them. */
	const blacken = (rgba) => {
		const there = (x, y) =>
			x >= 0 && y >= 0 && x < side && y < side && rgba[(y * side + x) * 4 + 3] > 0;
		const reach = (x, y, step, most) => {
			let n = 1;
			while (n <= most && !there(x + n * step, y)) n++;
			return n;
		};
		const widest = random() < 0.3 ? whole(3, 16) : 0;
		const line = random() < 0.3;
		const spots = [];
		for (let y = 0; y < side; y++)
			for (let x = 0; x < side; x++) {
				if (there(x, y)) continue;
				const lining = widest && reach(x, y, -1, widest) + reach(x, y, 1, widest) <= widest;
				const beside = there(x + 1, y) || there(x - 1, y) || there(x, y + 1) || there(x, y - 1);
				if (lining || (line && beside)) spots.push((y * side + x) * 4);
			}
		const ink = random() < 0.5 ? 0 : whole(0, 14);
		for (const o of spots) rgba.set([ink, ink, ink, 255], o);
	};
	/** A picture as it is; `mask` is its shadow. */
	const asItIs = ({ w, h, rgba: own, mask }) => {
		const rgba = new Uint8Array(side * side * 4);
		const label = new Uint8Array(side * side);
		const [x0, y0] = [whole(0, Math.max(0, side - w)), whole(0, Math.max(0, side - h))];
		for (let y = 0; y < Math.min(h, side); y++)
			for (let x = 0; x < Math.min(w, side); x++) {
				const [i, o] = [y * w + x, (y + y0) * side + x + x0];
				if (own[i * 4 + 3] < 128) continue;
				rgba.set(own.subarray(i * 4, i * 4 + 4), o * 4);
				label[o] = mask?.[i] ? 1 : 0;
			}
		return { rgba, label };
	};
	/** One example: `{ rgba, label }` on a picture of the full size. */
	const example = (from, number, painted = false) => {
		state = Math.imul(number + 1, 0x9e3779b1);
		if (!painted) {
			const kind = random();
			if (kind < 1 / 8 && plain.length) return asItIs(plain[whole(0, plain.length - 1)]);
			if (kind > 7 / 8) {
				const icon = from[whole(0, from.length - 1)];
				if (icon.mask) return asItIs(icon);
			}
		}
		const icon = from[whole(0, from.length - 1)];
		const rgba = new Uint8Array(side * side * 4);
		const label = new Uint8Array(side * side);
		const [w, h] = [Math.min(icon.w, side), Math.min(icon.h, side)];
		const [x0, y0] = [whole(0, side - w), whole(0, side - h)];
		const flip = random() < 0.5;
		// most things are darkened, many to nearly black: those are what the rules get wrong
		const [dim, gray, base] = [
			random() < 0.3 ? 1 : between(0.04, 1),
			random() < 0.5 ? between(0, 1) : 0,
			random() < 0.5 ? whole(0, 12) : 0,
		];
		// and what is dark on them becomes pure black
		const cut = random() < 0.35 ? between(0, 90) : 0;
		const tint = [between(0.7, 1.2), between(0.7, 1.2), between(0.7, 1.2)];
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const i = y * icon.w + (flip ? w - 1 - x : x);
				if (icon.rgba[i * 4 + 3] < 128 || icon.mask?.[i]) continue;
				const o = ((y + y0) * side + x + x0) * 4;
				const mean = (icon.rgba[i * 4] + icon.rgba[i * 4 + 1] + icon.rgba[i * 4 + 2]) / 3;
				for (let c = 0; c < 3; c++)
					rgba[o + c] = Math.min(
						255,
						base +
							dim * tint[c] * Math.max(0, icon.rgba[i * 4 + c] * (1 - gray) + mean * gray - cut),
					);
				rgba[o + 3] = 255;
			}
		blacken(rgba);
		if (random() < 0.2) return { rgba, label }; // some have none
		const [dx, dy] = [whole(0, 12), whole(1, 12)];
		const ink = random() < 0.7 ? [0, 0, 0] : [whole(0, 40), whole(0, 40), whole(0, 40)];
		const [rim, uneven] = [random() < 0.5 ? between(0, 0.5) : 0, random() < 0.2 ? whole(1, 8) : 0];
		const own = Uint8Array.from({ length: side * side }, (_, i) => (rgba[i * 4 + 3] ? 1 : 0));
		const cast = (x, y) => x >= dx && y >= dy && own[(y - dy) * side + x - dx] === 1;
		for (let y = 0, i = 0; y < side; y++)
			for (let x = 0; x < side; x++, i++) {
				if (own[i] || !cast(x, y)) continue;
				label[i] = 1;
				const edge = !cast(x + 1, y) || !cast(x, y + 1) || !cast(x - 1, y) || !cast(x, y - 1);
				const more = edge && random() < rim ? whole(10, 60) : uneven ? whole(0, uneven) : 0;
				for (let c = 0; c < 3; c++) rgba[i * 4 + c] = ink[c] + more;
				rgba[i * 4 + 3] = 255;
			}
		return { rgba, label };
	};
	return { known, kept, example };
}

/** Rows of pictures, each shown once for every mask, without the pixels it marks. @returns {Buffer} PNG */
export function sheetOf(shown, across) {
	const zoom = 2;
	const columns = shown[0]?.masks.length ?? 1;
	const [tile, wide, high] = [SIDE * zoom, columns * SIDE * zoom + 10, SIDE * zoom + 4];
	const [W, H] = [across * wide, Math.ceil(shown.length / across) * high];
	const sheet = new Uint8Array(W * H * 4).fill(255);
	for (const [n, { rgba, w, h, masks }] of shown.entries())
		for (const [column, taken] of masks.entries())
			for (let y = 0; y < tile; y++)
				for (let x = 0; x < tile; x++) {
					const [u, v] = [Math.floor(x / zoom), Math.floor(y / zoom)];
					const i = v * w + u;
					const there = u < w && v < h && !taken?.[i] && rgba[i * 4 + 3] >= 128;
					const left = (n % across) * wide + column * tile + x;
					const o = ((Math.floor(n / across) * high + y) * W + left) * 4;
					sheet.set(there ? rgba.subarray(i * 4, i * 4 + 3) : GROUND, o);
				}
	return encodePng(sheet, W, H);
}

async function main() {
	const args = parseArgs(process.argv.slice(2), {
		count: "240",
		first: "0",
		out: `${TRAINING}/examples`,
	});
	const { engine } = await openHarness();
	const { known, kept, example } = createExamples(readIcons(engine), SIDE, readPlain(engine));
	await mkdir(args.out, { recursive: true });
	const shown = [];
	const first = Number(args.first);
	for (let number = first; number < first + Number(args.count); number++) {
		const { rgba, label } = example(known, number);
		const file = resolve(args.out, String(number).padStart(5, "0"));
		const answer = Uint8Array.from({ length: rgba.length }, (_, i) =>
			i % 4 === 3 || label[i >> 2] ? 255 : 0,
		);
		await writeFile(`${file}.png`, encodePng(rgba, SIDE, SIDE));
		await writeFile(`${file}-shadow.png`, encodePng(answer, SIDE, SIDE));
		if (shown.length < 600) shown.push({ rgba, w: SIDE, h: SIDE, masks: [null, label] });
	}
	await writeFile(resolve(args.out, "examples.png"), sheetOf(shown, 6));
	console.log(
		`${args.count} examples from ${known.length} icons (${kept.length} more are kept for the test) in ${resolve(args.out)}`,
	);
	process.exit(0);
}
if (import.meta.main) await main();
