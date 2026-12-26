// A small network, trained on 3D game graphics, doubles the picture. The closest to the truth of all that
// were measured (docs/how-it-works.md).
// SPDX-License-Identifier: MIT
import { CONV_1, CONV_2, CONV_3 } from "../glsl/cnn-3d.glsl.js";
import { DOUBLE, SHOWN } from "../glsl/steps.glsl.js";

/** @type {import("../list.js").Filter} */
export default {
	name: "cnn-3d",
	label: "Neural 2× (3D art)",
	about: "A small neural network. The closest to the original art",
	url: "https://github.com/bloc97/Anime4K",
	cost: 5.6,
	passes: [
		// "linear" for the sake of DOUBLE, which reads the first step's picture again: a texture has one filter
		...[CONV_1, CONV_2, CONV_3].map((source) => ({
			source,
			filter: /** @type {const} */ ("linear"),
			scale: /** @type {const} */ ("source"),
			float: true,
		})),
		{ source: DOUBLE, filter: "linear", scale: { x: 2, y: 2 } },
		{ source: SHOWN, filter: "linear" },
	],
	gamePixels: "detail",
};
