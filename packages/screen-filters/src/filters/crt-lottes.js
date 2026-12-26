// A flat tube screen with a glow.
// SPDX-License-Identifier: MIT
import { LOTTES_ACROSS, LOTTES_DOWN } from "../glsl/crt-lottes.glsl.js";

/** @type {import("../list.js").Filter} */
export default {
	name: "crt-lottes",
	label: "CRT · Lottes",
	about: "An old tube screen with a soft glow",
	url: "https://github.com/libretro/glsl-shaders/blob/master/crt/shaders/crt-lottes.glsl",
	cost: 4.3,
	passes: [
		// across at the width of the display, two rows for each of the art's, then down
		{ source: LOTTES_ACROSS, filter: "nearest", scale: { x: "viewport", y: 2 } },
		{ source: LOTTES_DOWN, filter: "nearest" },
	],
	gamePixels: "only",
};
