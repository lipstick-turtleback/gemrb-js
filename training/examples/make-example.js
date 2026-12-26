/**
 * The examples that the shadow finder learns from: pictures of items with a painted shadow, each with the right answer for every pixel.
 * Nobody marked the shadows of the games' icons by hand, so the answers are made:
 *
 *   1. Take a bright icon of the game. On a bright thing the rules of packages/shadow-finder find the black shadow well.
 *   2. Cut that shadow off. What is left is the thing alone. One that falls into more parts lost some of itself and is not used
 *      (choose-icons.js).
 *   3. Move the thing, mirror it, give it other colors and most often darken it, some to nearly black (recolor-icon.js).
 *   4. Paint a new shadow the way the artists did (cast-shadow.js). The pixels painted here are the answer.
 *
 * Others are drawn by the script instead of the steps 1 to 3. The games have few of them, and the network got them wrong most: one in five
 * is thin or dark, a gem or a cloak (draw-thing.js), one in twelve a necklace, a strap, a bow and the like (draw-threads.js), one in 16 a
 * lyre, a web, a cage, a heap of bones (draw-openwork.js). One in eight is a bright icon as it is, with the shadow the rules find, and one
 * in eight a picture without a shadow whose dark edges look like one: a stone behind a spell or a carved sign.
 *
 * What the rules overlook in step 2 is taught as a part of the thing: that is the weak spot, so look at the pictures.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { castShadow } from "./cast-shadow.js";
import { chooseIcons } from "./choose-icons.js";
import { drawOpenwork } from "./draw-openwork.js";
import { drawThing } from "./draw-thing.js";
import { drawThreads } from "./draw-threads.js";
import { createRandom } from "./random.js";
import { recolorIcon } from "./recolor-icon.js";

/** Pixels of an example on each side; a multiple of 8, which the network needs. */
export const SIDE = 72;
/** The share of things that the script draws, of those on threads and of those with openings, which it draws too. */
export const DRAWN = 0.2;
const [THREADS, OPENWORK] = [0.08, 0.06];
/** The share of pictures as they are, for each of the two kinds, and of shadows to the left. */
const [AS_IT_IS, TO_THE_LEFT] = [1 / 8, 1 / 15];

/** A picture as it is, somewhere on the example; `mask` is its shadow. */
function placeIcon({ w, h, rgba: own, mask }, side, { whole }) {
	const rgba = new Uint8Array(side * side * 4);
	const label = new Uint8Array(side * side);
	const [left, top] = [whole(0, Math.max(0, side - w)), whole(0, Math.max(0, side - h))];
	for (let y = 0; y < Math.min(h, side); y++)
		for (let x = 0; x < Math.min(w, side); x++) {
			const [i, o] = [y * w + x, (y + top) * side + x + left];
			if (own[i * 4 + 3] < 128) continue;
			rgba.set(own.subarray(i * 4, i * 4 + 4), o * 4);
			label[o] = mask?.[i] ? 1 : 0;
		}
	return { rgba, label };
}

/**
 * @param {object[]} icons see `chooseIcons`
 * @param {{plain?: {w: number, h: number, rgba: Uint8Array}[], drawn?: number, threads?: number, openwork?: number, side?: number}} [options] `plain` are pictures without a shadow
 */
export function createExamples(
	icons,
	{ plain = [], drawn = DRAWN, threads = THREADS, openwork = OPENWORK, side = SIDE } = {},
) {
	const { toLearn, toTest } = chooseIcons(icons);
	const random = createRandom();
	const { chance, next, whole } = random;
	const oneOf = (list) => list[whole(0, list.length - 1)];

	/** Paints a thing and its shadow. */
	const paint = (from, draw, leftShare) => {
		const rgba = new Uint8Array(side * side * 4);
		if (draw) draw(rgba, side, random);
		else recolorIcon(rgba, side, oneOf(from), random);
		// only what is learned from asks for a number here: another one would change all pictures of the test
		const isLeft = leftShare === 1 || (leftShare > 0 && chance(leftShare));
		return {
			rgba,
			label: castShadow(
				rgba,
				side,
				{ isDrawn: !!draw, isLeft, isLowerRight: draw === drawThreads || draw === drawOpenwork },
				random,
			),
		};
	};

	const kinds = {
		/** What the network learns from: some of all. */
		mixed(from) {
			const kind = next();
			if (kind < AS_IT_IS && plain.length) return placeIcon(oneOf(plain), side, random);
			if (kind > 1 - AS_IT_IS) {
				const icon = oneOf(from);
				if (icon.mask) return placeIcon(icon, side, random);
			}
			const made = kind - AS_IT_IS;
			if (made >= drawn && made < drawn + threads) return paint(from, drawThreads, 0);
			if (made >= drawn + threads && made < drawn + threads + openwork)
				return paint(from, drawOpenwork, 0);
			return paint(from, made >= 0 && made < drawn ? drawThing : null, TO_THE_LEFT);
		},
		/** For the test, each kind by itself. */
		recolored: (from) => paint(from, null, 0),
		drawn: (from) => paint(from, drawThing, 0),
		threads: (from) => paint(from, drawThreads, 0),
		openwork: (from) => paint(from, drawOpenwork, 0),
		left: (from) => paint(from, null, 1),
	};

	/**
	 * The same number always gives the same example, so none has to be stored.
	 * @param {object[]} from `toLearn` or `toTest`
	 * @param {number} number
	 * @param {"mixed"|"recolored"|"drawn"|"threads"|"openwork"|"left"} [kind]
	 * @returns {{rgba: Uint8Array, label: Uint8Array}} a picture of `side` pixels, and 1 for each pixel of its shadow
	 */
	const example = (from, number, kind = "mixed") => {
		random.start(number);
		return kinds[kind](from);
	};
	return { toLearn, toTest, example };
}
