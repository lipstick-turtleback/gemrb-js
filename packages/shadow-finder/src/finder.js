// The network and the rules as one: whichever suits the picture.
// SPDX-License-Identifier: MIT

import { BLACK } from "./mask.js";
import { markShadow, readFinder } from "./network.js";
import { plausible } from "./plausible.js";
import { findShadow } from "./rules.js";

/** The network learned from icons of up to this size; the drawings of item pages are larger and have no shadow but for a few. */
const LEARNED = 72;
/** Whether the shadow is half transparent black, as in the figure of an inventory. */
function isFigure(rgba) {
	for (let o = 0; o < rgba.length; o += 4)
		if (rgba[o + 3] > 0 && rgba[o + 3] < 192 && rgba[o] + rgba[o + 1] + rgba[o + 2] < BLACK)
			return true;
	return false;
}

/** Whether to ask the network about this picture, and not the rules. */
export const suitsNetwork = (rgba, w, h) => w <= LEARNED && h <= LEARNED && !isFigure(rgba);

/** The numbers from the package's own folder, for a program that is not bundled. */
const fetchNumbers = async () => {
	const answer = await fetch(new URL("../networks/shadow-finder.bin", import.meta.url));
	if (!answer.ok) throw new Error(`the numbers of the network: ${answer.status}`);
	return answer.arrayBuffer();
};

/**
 * @param {object} [options]
 * @param {() => Promise<ArrayBuffer>} [options.load] gives the numbers of the network, once
 * @param {(why: string) => void} [options.log] hears why the network cannot run
 */
export function createShadowFinder({ load = fetchNumbers, log = console.error } = {}) {
	let numbers = null;
	const loaded = load()
		.then((file) => {
			numbers = readFinder(file);
		})
		.catch((error) => {
			numbers = undefined;
			log(`the network that finds shadows cannot run, so the rules do it: ${error.message}`);
		});
	return {
		/**
		 * The network alone, for programs that ask again and do not wait: check what it marks with `plausible`.
		 * @returns {() => Uint8Array|null|undefined} null: later; undefined: it cannot run
		 */
		start: (rgba, w, h) => () => numbers && markShadow(numbers, rgba, w, h),
		/**
		 * The shadow of a picture, by the network or by rules.
		 * @param {Uint8Array|Uint8ClampedArray} rgba @param {number} w @param {number} h
		 * @returns {Promise<Uint8Array|null>} 1 for each pixel of the shadow; null when there is none
		 */
		async find(rgba, w, h) {
			if (!suitsNetwork(rgba, w, h)) return findShadow(rgba, w, h);
			await loaded;
			return numbers
				? plausible(markShadow(numbers, rgba, w, h), rgba, w, h)
				: findShadow(rgba, w, h);
		},
	};
}

/**
 * A picture taken apart: the thing without its shadow, and the shadow alone.
 * @param {Uint8Array|Uint8ClampedArray} rgba
 * @param {Uint8Array} mask
 */
export function takeApart(rgba, mask) {
	const [clean, shade] = [Uint8Array.from(rgba), new Uint8Array(rgba.length)];
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		shade[i * 4 + 3] = rgba[i * 4 + 3];
		clean.fill(0, i * 4, i * 4 + 4);
	}
	return { clean, shade };
}
