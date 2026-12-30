// The filters that come with the package, and how one is found by its name or fetched from the web.
// SPDX-License-Identifier: MIT

import xbrz from "./filters/5xbrz.js";
import network from "./filters/cnn-3d.js";
import cathode from "./filters/crt-cathode.js";
import lottes from "./filters/crt-lottes.js";
import fsr from "./filters/fsr.js";
import gsr from "./filters/gsr.js";
import sharpBilinear from "./filters/sharp-bilinear-simple.js";

/**
 * One step: a shader in the libretro layout, and what its preset (.glslp) says about it.
 *
 * @typedef {object} Pass
 * @property {string} source
 * @property {"linear"|"nearest"} [filter] how it reads its input (`filter_linearN`); "nearest" when left out
 * @property {"source"|"viewport"|{ x: number|"viewport", y: number }} [scale] the size of its result (`scale_typeN`): that of its
 *   input, of the display (when left out), or a multiple of the input's for each axis. The last step always fills the display
 * @property {boolean} [float] keeps numbers as they are, below zero and above one too
 * @property {string} [name]
 */

/**
 * @typedef {object} Filter
 * @property {string} [name]
 * @property {string} [label] for people
 * @property {string} [about] what it does to the picture, in a few words
 * @property {string} [url] where it comes from
 * @property {number} [cost] milliseconds for one picture of 2732×1536 on an Apple M4
 * @property {Pass[]} passes
 * @property {Record<string, number>} [params] settings that differ from the shader's own
 * @property {"detail"|"only"} [gamePixels] made for pixel art: it gets one pixel for each of the art's, also where the picture
 *   has more. "detail" then lays letters and fine lines back over it
 */

/** Cheapest first. A new filter is a file in `filters/` and a name here. @type {Filter[]} */
export const filters = [sharpBilinear, gsr, lottes, cathode, fsr, network, xbrz];

/** A good one to begin with. */
export const DEFAULT_FILTER = gsr.name;

/**
 * Finds a filter by its name, or fetches a single `.glsl` file from an address. An address of a page on GitHub works too.
 * @param {string} value
 * @param {Filter[]} [list] to look in; add your own to `filters`
 * @returns {Promise<Filter>}
 */
export async function loadFilter(value, list = filters) {
	const known = list.find(({ name }) => name === value.replace(/\.glsl$/i, ""));
	if (known) {
		const many = known.passes.length > 1;
		const named = (pass, i) => ({ name: many ? `${known.name}-pass${i}` : known.name, ...pass });
		return { ...known, passes: known.passes.map(named) };
	}
	if (!/^https?:\/\//i.test(value)) throw new Error(`there is no filter "${value}"`);
	const raw = value.replace(
		/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//i,
		"https://raw.githubusercontent.com/$1/$2/",
	);
	const answer = await fetch(raw);
	if (!answer.ok) throw new Error(`${raw} could not be fetched: HTTP ${answer.status}`);
	const name = raw.split("/").pop() || raw;
	return { name, passes: [{ name, source: await answer.text() }] };
}
