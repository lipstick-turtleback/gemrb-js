// Even pixels at any size: whole-number enlarging first, then a little blur for the rest.
// SPDX-License-Identifier: MIT
import source from "../glsl/sharp-bilinear-simple.glsl.js";

/** @type {import("../list.js").Filter} */
export default {
	name: "sharp-bilinear-simple",
	label: "Sharp bilinear",
	about: "Even pixels and nothing added. The lightest",
	url: "https://github.com/libretro/glsl-shaders/blob/master/interpolation/shaders/sharp-bilinear-simple.glsl",
	cost: 2.3,
	passes: [{ source, filter: "linear" }],
};
