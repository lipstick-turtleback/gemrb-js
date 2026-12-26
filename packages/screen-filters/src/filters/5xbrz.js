// Smooth edges for pixel art.
// SPDX-License-Identifier: MIT
import source from "../glsl/5xbrz.glsl.js";

/** @type {import("../list.js").Filter} */
export default {
	name: "5xbrz",
	label: "5xBRZ",
	about: "Rounds the steps of pixel art. The heaviest",
	url: "https://github.com/libretro/glsl-shaders/blob/master/xbrz/shaders/5xbrz.glsl",
	cost: 6,
	passes: [{ source, filter: "nearest" }],
	gamePixels: "detail",
};
