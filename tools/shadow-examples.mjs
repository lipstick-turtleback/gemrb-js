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
 * One in five is drawn by the script alone and gets its shadow in step 4: cords, chains, legs, bows, harps, black handles, dark frames, coils
 * of rope, small pieces, cut gems, flails, cloaks and twigs, in many colors. Their shadows fall to all sides, and some are gray or colored. The games have few of them, and the network took parts of them for shadows. In one in fifteen of all the shadow falls to the left, as on a few crystals.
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
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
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
 * More games to learn from, painted in the same style, each in a folder of its own. Others need a look first: do the rules find their
 * shadows? One that is not there is left out.
 */
const MORE_GAMES = ["_blobs_/Icewind Dale Enhanced Edition"];
/** Two pictures that differ by less, of 255, are one thing, perhaps in another color: found by looking at pairs of both games. */
const ANOTHER = 8;
const ACROSS = 12;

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
	const fields = new Float32Array(ACROSS * ACROSS * 4);
	const counts = new Uint16Array(ACROSS * ACROSS);
	for (let y = top; y < bottom; y++)
		for (let x = left; x < right; x++) {
			const row = Math.floor(((y - top) * ACROSS) / high);
			const field = row * ACROSS + Math.floor(((x - left) * ACROSS) / wide);
			counts[field]++;
			if (!there(x, y)) continue;
			const from = (y * w + x) * 4;
			for (let c = 0; c < 3; c++) fields[field * 4 + c] += rgba[from + c];
			fields[field * 4 + 3] += 255;
		}
	return { wide, high, fields: fields.map((sum, i) => sum / (counts[i >> 2] || 1)) };
}
const isLike = (a, b) => {
	if (Math.abs(a.wide - b.wide) > 3 || Math.abs(a.high - b.high) > 3) return false;
	let sum = 0;
	for (let i = 0; i < a.fields.length; i++) sum += Math.abs(a.fields[i] - b.fields[i]);
	return sum / a.fields.length < ANOTHER;
};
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
 * The icons of all games that are there, and their pictures without a shadow. Those of the first are as before, so that marks can be
 * compared; what the others add is only learned from (`more`), never tested on.
 */
export async function readGames(log = console.log) {
	const { engine } = await openHarness();
	let [icons, plain] = [readIcons(engine), readPlain(engine)];
	for (const root of MORE_GAMES) {
		if (!existsSync(resolve(root, "chitin.key"))) {
			log(`without the icons of ${basename(root)}: it is not in ${root}`);
			continue;
		}
		const other = (await openHarness({ root })).engine;
		const added = (list) =>
			list.map((icon) => ({ ...icon, name: `${basename(root)}/${icon.name}`, more: true }));
		const things = added(newOnes(readIcons(other), icons));
		const stones = readIcons(other, spellIcons).filter(({ mask }) => mask === null);
		icons = [...icons, ...things];
		plain = [...plain, ...added(newOnes(stones, plain))];
		log(`${things.length} new icons from ${basename(root)}`);
	}
	return { icons, plain };
}

/**
 * The trainer runs this in a page, so it uses nothing from outside of it.
 * @param {{name: string, w: number, h: number, rgba: Uint8Array, mask: Uint8Array|null, more?: boolean}[]} icons `more`: never for the test
 * @param {{w: number, h: number, rgba: Uint8Array}[]} [plain] pictures that have no shadow
 * @param {number} [drawn] the share of things that the script draws
 * @returns `known`, the icons to learn from, `kept`, those of one item in eight, for the test, and `example(icons, number, only)`,
 *   with `only` "painted" those of the steps 1 to 5, "left" the same with the shadow at the left, "drawn" the drawn ones
 */
export function createExamples(icons, side, plain = [], drawn = 0.2) {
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
	const isKept = ({ name, more }) => !more && groupOf.get(name.split("#")[0]) % 8 === 0;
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
	/** A thing drawn by hand of the script, of the kinds that are hard: thin, dark, in pieces, or with a dark rim. */
	const drawThing = (rgba) => {
		const dark = random() < 0.6 ? whole(0, 12) : whole(12, 70);
		const tint = [whole(0, 14), whole(0, 14), whole(0, 14)];
		const shine = random() < 0.5 ? between(0, 0.35) : 0;
		const anyColor = () => {
			const strong = random() < 0.5 ? whole(0, 2) : -1; // half have one strong color, the others are duller
			return [0, 1, 2].map((c) => (c === strong ? whole(150, 250) : whole(20, 220)));
		};
		const hue = anyColor();
		/** One in three has two colors, in stripes or in halves. */
		const second = random() < 1 / 3 ? anyColor() : null;
		const [across, along] = [between(-0.7, 0.7), between(-0.7, 0.7)];
		const hueAt = (px, py) => (second && Math.sin(px * across + py * along) > 0 ? second : hue);
		const [x, y] = [between(24, side - 32), between(24, side - 32)];
		const put = (px, py, color) => {
			const [u, v] = [Math.round(px), Math.round(py)];
			if (u < 0 || v < 0 || u >= side || v >= side) return;
			rgba.set([...color.map((c) => Math.min(255, Math.max(0, c))), 255], (v * side + u) * 4);
		};
		/** Nearly black, with a glint here and there. */
		const black = () => {
			const light = random() < shine ? whole(20, 90) : 0;
			return tint.map((c) => dark + c + light);
		};
		const bright = (px, py) => {
			const light = between(0.5, 1.1);
			return hueAt(px, py).map((c) => c * light);
		};
		/** A line through the points that `at` gives for 0 to 1; `gap` leaves every so many steps out. */
		const line = (at, thick, color = black, gap = 0) => {
			for (let n = 0; n <= 240; n++) {
				if (gap && Math.floor(n / gap) % 2) continue;
				const [px, py] = at(n / 240);
				for (let k = 0; k < thick; k++) put(px + (k % 2), py + (k >> 1), color(px, py));
			}
		};
		const straight = (from, to) => (t) => [0, 1].map((c) => from[c] + t * (to[c] - from[c]));
		/** An oval, lit from the upper left. */
		const ball = (px, py, a, b, color = hue) => {
			const [low, grain] = [between(0.15, 0.7), between(0, 0.3)];
			for (let v = -b; v <= b; v++)
				for (let u = -a; u <= a; u++) {
					const [left, up] = [u / (a + 0.5), v / (b + 0.5)];
					if (left * left + up * up > 1) continue;
					const light = low + (1 - low) * (0.5 - (left + up) / 2.8) + between(-grain, grain);
					put(
						px + u,
						py + v,
						(color === hue ? hueAt(px + u, py + v) : color).map((c) => c * light * 1.3),
					);
				}
		};
		const cord = (gap = 0) => {
			// a loop that sways, whole or open at the top, often with a pendant
			const [a, b] = [between(8, 22), between(8, 22)];
			const [sway, turns, phase] = [between(0, 3), whole(2, 5), between(0, 6)];
			const open = random() < 0.4 ? between(0.05, 0.2) : 0;
			const at = (t) => {
				const turn = (open + t * (1 - 2 * open)) * 2 * Math.PI - Math.PI / 2;
				const far = 1 + (sway / 12) * Math.sin(turns * turn + phase);
				return [x + a * far * Math.cos(turn), y + b * far * Math.sin(turn)];
			};
			line(at, whole(1, 3), random() < 0.8 ? black : bright, gap);
			if (random() < 0.7) ball(x, y + b, whole(2, 5), whole(2, 6));
		};
		const kinds = [
			cord,
			() => cord(whole(3, 6)), // a chain
			() => {
				// something with legs
				const [legs, thick, reach] = [whole(4, 9), whole(1, 2), between(12, 24)];
				for (let leg = 0; leg < legs; leg++) {
					const turn = ((leg + between(-0.3, 0.3)) / legs) * 2 * Math.PI;
					const [bend, long] = [between(-0.9, 0.9), reach * between(0.7, 1.1)];
					line((t) => {
						const now = turn + bend * t;
						return [x + long * t * Math.cos(now), y + long * t * Math.sin(now)];
					}, thick);
				}
				ball(x, y, whole(3, 8), whole(3, 8), random() < 0.3 ? hue : black());
			},
			() => {
				// strings in a frame
				const [w, h, strings] = [whole(16, 34), whole(18, 38), whole(4, 9)];
				const [left, top, lean] = [x - w / 2, y - h / 2, between(-0.4, 0.4)];
				const spot = (u, v) => [left + u * w, top + v * h + lean * u * w];
				const wide = whole(3, 6);
				line((t) => spot(t, 0), wide, bright);
				line((t) => spot(t, 1), wide, bright);
				line((t) => spot(0, t), wide, bright);
				line((t) => spot(1, t), wide, bright);
				for (let n = 1; n < strings; n++) line((t) => spot(n / strings, t), 1);
			},
			() => {
				// a bow: its string is a pixel wide, often brown and broken by black ones
				const [long, turn, deep] = [between(34, 62), between(0.6, 1), between(5, 15)];
				const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
				const spot = (t, out) => {
					const along = long * (t - 0.5);
					return [side / 2 - 4 + along * cos + out * sin, side / 2 - 4 + along * sin - out * cos];
				};
				const wood = random() < 0.8 ? bright : black;
				line((t) => spot(t, deep * Math.sin(Math.PI * t) ** 0.65), whole(2, 5), wood);
				const brown = [whole(50, 170), whole(35, 130), whole(20, 110)];
				const broken = random() < 0.6 ? between(0.1, 0.6) : 0;
				for (let n = 0; n <= 2 * long; n++)
					put(...spot(n / long / 2, 0), random() < broken ? black() : brown);
			},
			() => {
				// a black handle with a head
				const [long, turn] = [between(30, 60), between(0.5, 1.1) * (random() < 0.5 ? -1 : 1)];
				const [a, b] = [-1, 1].map((end) => [
					side / 2 - 4 + (end / 2) * long * Math.cos(turn),
					side / 2 - 4 + (end / 2) * long * Math.sin(turn),
				]);
				line(straight(a, b), whole(2, 6));
				ball(...b, whole(3, 8), whole(3, 8));
				if (random() < 0.5) ball(...a, 2, 2);
			},
			() => {
				// a dark round frame with something bright in it: an eye, a mirror, a ring with a stone
				const [a, b, rim] = [whole(8, 22), whole(8, 22), whole(2, 6)];
				const [metal, inner] = [black().map((c) => c + whole(0, 50)), random()];
				ball(x, y, a, b, metal);
				if (inner < 0.7) ball(x, y, a - rim, b - rim);
				else {
					// or nothing: one sees through it
					for (let v = rim - b; v <= b - rim; v++)
						for (let u = rim - a; u <= a - rim; u++) {
							const [px, py] = [Math.round(x + u), Math.round(y + v)];
							if ((u / (a - rim + 0.5)) ** 2 + (v / (b - rim + 0.5)) ** 2 > 1) continue;
							if (px >= 0 && py >= 0 && px < side && py < side)
								rgba.fill(0, (py * side + px) * 4, (py * side + px) * 4 + 4);
						}
				}
				if (inner < 0.35) ball(x, y, whole(2, 5), whole(2, 5), black());
			},
			() => {
				// a coil of rope
				const [turns, far, flat] = [between(2, 4.5), between(14, 25), between(0.6, 1)];
				const at = (t) => {
					const [turn, out] = [t * turns * 2 * Math.PI, far * (0.3 + 0.7 * t)];
					return [x + out * Math.cos(turn), y + out * flat * Math.sin(turn)];
				};
				for (let n = 0; n <= 900; n++) {
					const [px, py] = at(n / 900);
					put(px, py + 1, black());
					put(px, py, bright(px, py));
				}
			},
			() => {
				// a handful of small pieces
				const [count, most, own] = [whole(3, 14), whole(2, 7), random() < 0.4 ? black() : hue];
				for (let n = 0; n < count; n++)
					ball(
						x + between(-18, 22),
						y + between(-18, 22),
						whole(1, most),
						whole(1, most),
						own.map((c) => c * between(0.6, 1.2)),
					);
			},
			() => {
				// a flail: a handle, chains, and what hangs on them
				const top = [x + between(-6, 6), y - 18];
				const end = [x + between(14, 28), y + between(6, 26)];
				line(straight(top, end), whole(2, 5), random() < 0.5 ? black : bright);
				for (let n = whole(1, 3); n > 0; n--) {
					const low = [top[0] - between(2, 16), top[1] + between(14, 30)];
					line(straight(top, low), 1, random() < 0.5 ? black : bright, whole(4, 9));
					ball(...low, whole(2, 5), whole(3, 7), random() < 0.5 ? hue : black());
				}
			},
			() => {
				// a dark cloak with folds, open at the front or not
				const [w, h, flare] = [whole(16, 28), whole(28, 46), between(1.2, 2)];
				const [folds, phase, gap] = [
					between(2, 6),
					between(0, 6),
					random() < 0.6 ? between(2, 8) : 0,
				];
				const cloth = random() < 0.6 ? black() : hue.map((c) => c * 0.4);
				const glint = whole(10, 60);
				for (let v = 0; v < h; v++) {
					const half = (w / 2) * (1 + ((flare - 1) * v) / h);
					for (let u = -half; u <= half; u++) {
						if (gap && v > h / 4 && Math.abs(u) < (gap * v) / h) continue;
						const fold = Math.max(0, Math.sin((u / half) * folds + phase + v / 30)) ** 6;
						const hem = half - Math.abs(u) < 1 || v < 1 || v > h - 2 ? 0.7 : 0;
						const light = Math.max(fold, hem) * glint + between(0, 6);
						put(
							x + u,
							y - h / 2 + v,
							cloth.map((c) => c + light),
						);
					}
				}
			},
			() => {
				// one to three cut gems: oval, square, or with five to nine corners, each facet of one shade
				for (let n = whole(1, 3); n > 0; n--) {
					const corners = [4, 5, 6, 7, 8, 9, 24][whole(0, 6)];
					const [a, b, turn] = [between(5, 17), between(5, 20), between(0, Math.PI)];
					const [px, py] = [x + between(-8, 8), y + between(-8, 8)];
					const [cos, sin, step] = [Math.cos(turn), Math.sin(turn), (2 * Math.PI) / corners];
					const table = random() < 0.85 ? between(0.35, 0.7) : 0;
					const facets = Array.from({ length: corners + 1 }, () => between(0.25, 1.15));
					const own = random() < 0.5 ? hue : anyColor();
					const reach = Math.ceil(Math.max(a, b));
					for (let v = -reach; v <= reach; v++)
						for (let u = -reach; u <= reach; u++) {
							const [left, up] = [(u * cos + v * sin) / a, (v * cos - u * sin) / b];
							const angle = Math.atan2(up, left) + Math.PI;
							const facet = Math.floor(angle / step) % corners;
							// how far out, 1 at the straight sides
							const far =
								(Math.hypot(left, up) * Math.cos((angle % step) - step / 2)) / Math.cos(step / 2);
							if (far > 1) continue;
							const light = facets[far < table ? corners : facet] + (far > 0.9 ? 0.15 : 0);
							put(
								px + u,
								py + v,
								own.map((c) => c * light),
							);
						}
				}
			},
			() => {
				// a twig that branches
				const color = random() < 0.5 ? black : bright;
				const grow = (from, turn, long, thick) => {
					const to = [from[0] + long * Math.cos(turn), from[1] + long * Math.sin(turn)];
					line(straight(from, to), thick, color);
					if (long < 7) return; // each is at most .75 of the one before, so it ends
					for (let n = whole(1, 2); n > 0; n--)
						grow(to, turn + between(-0.9, 0.9), long * between(0.5, 0.75), Math.max(1, thick - 1));
				};
				grow([x - 16, y + 18], between(-1.3, -0.4), between(14, 22), whole(1, 4));
			},
		];
		kinds[whole(0, kinds.length - 1)]();
	};
	/** An icon without its shadow, somewhere on the picture and in other colors. */
	const change = (icon, rgba) => {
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
	};
	/** How light a picture is, 0 to 255. */
	const lightOf = (rgba) => {
		let [sum, count] = [0, 0];
		for (let i = 0; i < rgba.length; i += 4) {
			if (!rgba[i + 3]) continue;
			sum += (rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3;
			count++;
		}
		return count ? sum / count : 0;
	};
	/** One example: `{ rgba, label }` on a picture of the full size. */
	const example = (from, number, only = "") => {
		state = Math.imul(number + 1, 0x9e3779b1);
		let isDrawn = only === "drawn";
		if (!only) {
			const kind = random();
			isDrawn = kind >= 1 / 8 && kind < 1 / 8 + drawn;
			if (kind < 1 / 8 && plain.length) return asItIs(plain[whole(0, plain.length - 1)]);
			if (kind > 7 / 8) {
				const icon = from[whole(0, from.length - 1)];
				if (icon.mask) return asItIs(icon);
			}
		}
		const rgba = new Uint8Array(side * side * 4);
		const label = new Uint8Array(side * side);
		if (isDrawn) drawThing(rgba);
		else change(from[whole(0, from.length - 1)], rgba);
		// the test pictures ask for no number here, or they would all change
		const isLeft = only === "left" || (!only && random() < 1 / 15);
		if (random() < 0.2) return { rgba, label }; // some have none
		let [dx, dy] = isLeft ? [whole(-14, -2), whole(-2, 8)] : [whole(0, 12), whole(1, 12)];
		let ink = random() < 0.7 ? [0, 0, 0] : [whole(0, 40), whole(0, 40), whole(0, 40)];
		if (isDrawn) {
			const light = lightOf(rgba);
			// nearly all icons have it at the lower right, but what a shadow is should not hang on that alone; of two dark things,
			// though, only the place tells which one is the shadow
			if (light > 50 && random() < 0.5) {
				const [angle, far] = [between(0, 2 * Math.PI), between(2, 15)];
				[dx, dy] = [Math.cos(angle), Math.sin(angle)].map((part) => Math.round(far * part));
			}
			// gems have lighter ones, gray or in a color, but always much darker than the thing
			if (random() < 0.3) {
				const own = between(0.2, 1) * Math.min(110, light * 0.45);
				const tone = random() < 0.4 ? [1, 1, 1] : [1, 2, 3].map(() => between(0.5, 1));
				ink = tone.map((c) => Math.round(c * own));
			}
		}
		const [rim, uneven] = [random() < 0.5 ? between(0, 0.5) : 0, random() < 0.2 ? whole(1, 8) : 0];
		const own = Uint8Array.from({ length: side * side }, (_, i) => (rgba[i * 4 + 3] ? 1 : 0));
		const cast = (x, y) => {
			const [u, v] = [x - dx, y - dy];
			return u >= 0 && v >= 0 && u < side && v < side && own[v * side + u] === 1;
		};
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
	const { icons, plain } = await readGames();
	const { known, kept, example } = createExamples(icons, SIDE, plain);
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
