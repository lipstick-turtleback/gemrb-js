/** All kinds of things that the scripts can draw, and one of them with its shadow, as the training gets it. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { castShadow } from "./cast-shadow.js";
import { drawAnyModel, MODELS } from "./draw-models.js";
import { drawOpenwork, OPENWORK } from "./draw-openwork.js";
import { drawThing, THINGS } from "./draw-thing.js";
import { drawThreads, THREADS } from "./draw-threads.js";
import { SIDE } from "./make-example.js";
import { createRandom } from "./random.js";

/** Each script with the names of what it draws; `isLowerRight` as the training has it. */
export const SCRIPTS = [
	{
		title: "Small models with light on them",
		draw: drawAnyModel,
		kinds: MODELS,
		isLowerRight: false,
	},
	{
		title: "Thin, dark, in pieces, or cut like a gem",
		draw: drawThing,
		kinds: THINGS,
		isLowerRight: false,
	},
	{
		title: "On a thread, or a thread itself",
		draw: drawThreads,
		kinds: THREADS,
		isLowerRight: true,
	},
	{
		title: "With openings and many edges",
		draw: drawOpenwork,
		kinds: OPENWORK,
		isLowerRight: true,
	},
];

/** The name of a kind as people write it: `bagOnCords` is a bag on cords. */
export const inWords = (name) => name.replace(/[A-Z]/g, (one) => ` ${one.toLowerCase()}`);

/** One example in five gets no shadow. So many tries are enough to get one, if it has to be there. */
const TRIES = 50;

/**
 * @param {typeof SCRIPTS[number]} script
 * @param {string} kind one of its `kinds`
 * @param {number} number the same one always gives the same picture
 * @param {boolean} [needsShadow]
 * @returns {{rgba: Uint8Array, label: Uint8Array, w: number, h: number}} `label` has 1 for each pixel of the shadow
 */
export function drawKind({ draw, isLowerRight }, kind, number, needsShadow = false) {
	const random = createRandom();
	const rgba = new Uint8Array(SIDE * SIDE * 4);
	random.start(number);
	draw(rgba, SIDE, random, kind);
	const cast = () =>
		castShadow(rgba, SIDE, { isDrawn: true, isLeft: false, isLowerRight, isTaught: true }, random);
	let label = cast();
	for (let n = 1; needsShadow && n < TRIES && !label.includes(1); n++) label = cast();
	return { rgba, label, w: SIDE, h: SIDE };
}
