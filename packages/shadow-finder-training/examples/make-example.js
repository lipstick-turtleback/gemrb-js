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
 * Others are drawn by the script instead of the steps 1 to 3. The games have few of them, and the network got them wrong most: 15 in a
 * hundred are thin or dark, a gem or a cloak (draw-thing.js), as many are small models with light on them (draw-models.js), eight are a
 * necklace, a strap, a bow and the like (draw-threads.js), and six a lyre, a web, a cage, a heap of bones (draw-openwork.js). One in eight
 * is an icon as it is, with the shadow the rules find, and one in eight a picture without a shadow whose dark edges look like one: a stone
 * behind a spell or a carved sign.
 *
 * On a few real icons the network was wrong though their right answer can be told (known-shadows.js). They are taken more often than others.
 *
 * What the rules overlook in step 2 is taught as a part of the thing: that is the weak spot, so look at the pictures.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { castShadow } from "./cast-shadow.js";
import { chooseIcons } from "./choose-icons.js";
import { drawAnyModel } from "./draw-models.js";
import { drawOpenwork } from "./draw-openwork.js";
import { drawThing } from "./draw-thing.js";
import { drawThreads } from "./draw-threads.js";
import { tiltEmoji } from "./emoji.js";
import { createRandom } from "./random.js";
import { recolorIcon } from "./recolor-icon.js";

/** Pixels of an example on each side; a multiple of 8, which the network needs. */
export const SIDE = 72;
/** The share of things that the script draws, of those on threads, of those with openings and of models, which it draws too. */
export const DRAWN = 0.15;
const [THREADS, OPENWORK, MODELS] = [0.08, 0.06, 0.15];
/** The share of pictures as they are, for each of the two kinds, and of shadows to the left: of models more, as of the game's crystals. */
const [AS_IT_IS, TO_THE_LEFT, MODELS_TO_THE_LEFT] = [1 / 8, 1 / 15, 1 / 8];
/** Of the icons, both as they are and recolored, so many are those whose right answer is known. */
const KNOWN_SHARE = 0.15;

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
 * @param {{glyphs?: object[], plain?: {w: number, h: number, rgba: Uint8Array}[], drawn?: number, threads?: number, openwork?: number, models?: number, fineTune?: boolean, side?: number, only?: "real"|"generated"}} [options] `plain` are pictures without a shadow;
 *   `only` leaves the other kind out of what is learned
 */
export function createExamples(
	icons,
	{
		plain = [],
		glyphs = [],
		drawn = DRAWN,
		threads = THREADS,
		fineTune = false,
		openwork = fineTune ? 0.12 : OPENWORK,
		models = MODELS,
		side = SIDE,
		only,
	} = {},
) {
	if (only === "real") [drawn, threads, openwork, models] = [0, 0, 0, 0];
	const { toLearn, toTest } = chooseIcons(icons);
	const known = toLearn.filter((icon) => icon.isKnown);
	const random = createRandom();
	const { chance, next, whole } = random;
	const oneOf = (list) => list[whole(0, list.length - 1)];

	/** Paints a thing and its shadow. */
	const paint = (from, draw, leftShare, isTaught = false) => {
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
				{
					isDrawn: !!draw,
					isLeft,
					isLowerRight: draw === drawThreads || draw === drawOpenwork,
					isTaught,
				},
				random,
			),
		};
	};

	const oftenKnown = (from) => (known.length && chance(KNOWN_SHARE) ? known : from);

	const leftShare = fineTune ? 1 / 8 : TO_THE_LEFT;
	const modelLeftShare = fineTune ? 1 / 5 : MODELS_TO_THE_LEFT;
	// Within each generated kind, use two-thirds of the same uniform draw for emoji. Real and
	// named validation examples keep the exact same seeds and pixels.
	const drawEmoji = (rgba, size, rng) => {
		const glyph = tiltEmoji(oneOf(glyphs), rng.between(-15, 15), rng.between(0.75, 1.25));
		const style = rng.next();
		recolorIcon(
			rgba,
			size,
			glyph,
			rng,
			style < 0.25 ? "dark" : style < 0.5 ? "shifted" : "standard",
		);
	};
	const synthetic = (from, draw, at, share, left) =>
		paint(from, glyphs.length && at < (share * 2) / 3 ? drawEmoji : draw, left, true);
	const generated = (from) => {
		const at = next() * (drawn + threads + openwork + models);
		if (at < drawn) return synthetic(from, drawThing, at, drawn, leftShare);
		if (at < drawn + threads) return synthetic(from, drawThreads, at - drawn, threads, 0);
		if (at < drawn + threads + openwork)
			return synthetic(from, drawOpenwork, at - drawn - threads, openwork, 0);
		return synthetic(from, drawAnyModel, at - drawn - threads - openwork, models, modelLeftShare);
	};

	const kinds = {
		plain: (from) => placeIcon(oneOf(from), side, random),
		/** What the network learns from: some of all. */
		mixed(from) {
			if (only === "generated") return generated(from);
			const kind = next();
			if (kind < AS_IT_IS && plain.length) return placeIcon(oneOf(plain), side, random);
			if (kind > 1 - AS_IT_IS) {
				const icon = oneOf(oftenKnown(from));
				if (icon.mask) return placeIcon(icon, side, random);
				// A missing mask falls back to models. Split this interval separately
				// so its entire share does not fall below the emoji cutoff.
				if (models) return synthetic(from, drawAnyModel, 1 - kind, AS_IT_IS, modelLeftShare);
			}
			if (models && kind > 1 - AS_IT_IS - models)
				return synthetic(from, drawAnyModel, 1 - AS_IT_IS - kind, models, modelLeftShare);
			const made = kind - AS_IT_IS;
			if (made >= drawn && made < drawn + threads)
				return synthetic(from, drawThreads, made - drawn, threads, 0);
			if (made >= drawn + threads && made < drawn + threads + openwork)
				return synthetic(from, drawOpenwork, made - drawn - threads, openwork, 0);
			if (made >= 0 && made < drawn) return synthetic(from, drawThing, made, drawn, leftShare);
			return paint(oftenKnown(from), null, leftShare, true);
		},
		/** For the test, each kind by itself. */
		recolored: (from) => paint(from, null, 0, fineTune),
		emoji: (from) => paint(from, drawEmoji, leftShare, true),
		drawn: (from) => paint(from, drawThing, 0, fineTune),
		threads: (from) => paint(from, drawThreads, 0, fineTune),
		openwork: (from) => paint(from, drawOpenwork, 0, fineTune),
		models: (from) => paint(from, drawAnyModel, 0, fineTune),
		left: (from) => paint(from, null, 1, fineTune),
	};

	/**
	 * The same number always gives the same example, so none has to be stored.
	 * @param {object[]} from `toLearn` or `toTest`
	 * @param {number} number
	 * @param {"plain"|"mixed"|"emoji"|"recolored"|"drawn"|"threads"|"openwork"|"models"|"left"} [kind]
	 * @returns {{rgba: Uint8Array, label: Uint8Array}} a picture of `side` pixels, and 1 for each pixel of its shadow
	 */
	const example = (from, number, kind = "mixed") => {
		random.start(number);
		return kinds[kind](from);
	};
	return { toLearn, toTest, example };
}
