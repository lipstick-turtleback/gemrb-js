// AMD FidelityFX Super Resolution 1.0: enlarges along edges, then sharpens.
// SPDX-License-Identifier: MIT
import enlarge from "../glsl/fsr-easu.glsl.js";
import sharpen from "../glsl/fsr-rcas.glsl.js";

/** @type {import("../list.js").Filter} */
export default {
	name: "fsr",
	label: "AMD FSR 1.0",
	about: "Follows edges, then sharpens them",
	url: "https://github.com/libretro/glsl-shaders/blob/master/fsr/shaders/fsr-pass0.glsl",
	cost: 4.9,
	passes: [
		{ source: enlarge, filter: "linear" },
		{ source: sharpen, filter: "linear" },
	],
	gamePixels: "detail",
};
