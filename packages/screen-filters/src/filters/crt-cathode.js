// SPDX-License-Identifier: MIT
import { GLASS, SLOTS } from "../glsl/crt-cathode.glsl.js";

/** @type {import("../list.js").Filter} */
export default {
	name: "crt-cathode",
	label: "CRT · Cathode",
	about: "A slot-mask TV with wider scanlines in bright areas",
	url: "https://github.com/jeff-strutb/nativeshvc#cathode",
	cost: 4.3,
	passes: [
		{ source: GLASS, filter: "linear", scale: "source" },
		{ source: SLOTS, filter: "linear" },
	],
	gamePixels: "only",
};
