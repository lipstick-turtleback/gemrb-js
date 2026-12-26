// Snapdragon Game Super Resolution: enlarges and sharpens in one step.
// SPDX-License-Identifier: MIT
import { GSR } from "../glsl/gsr.glsl.js";

/** @type {import("../list.js").Filter} */
export default {
	name: "gsr",
	label: "Snapdragon GSR",
	about: "Clearer edges in one light step",
	url: "https://github.com/SnapdragonStudios/snapdragon-gsr",
	cost: 3.5,
	passes: [{ source: GSR, filter: "linear" }],
	gamePixels: "detail",
};
