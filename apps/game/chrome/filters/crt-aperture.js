// A flat tube screen with the stripes of an aperture grille. Its shader is under the GPL, so it is here and
// not in @gemrb-js/screen-filters.
// SPDX-License-Identifier: GPL-2.0-or-later
import source from "./crt-aperture.glsl.js";

/** @type {import("@gemrb-js/screen-filters").Filter} */
export default {
	name: "crt-aperture",
	label: "CRT · Aperture grille",
	about: "An old tube screen with fine vertical stripes",
	url: "https://github.com/libretro/glsl-shaders/blob/master/crt/shaders/crt-aperture.glsl",
	cost: 4,
	passes: [{ source, filter: "nearest" }],
	gamePixels: "only",
};
