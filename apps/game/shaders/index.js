// Registry of vendored post-processing shaders for the host's GLSL post chain
// (shader-post.js). The toolbar dropdown is built from this list, ordered by `cost`
// (estimated GPU cost, cheapest first — light shaders are the useful defaults).
// `?shader=<name>` (or a raw http(s) URL, comma-separated for a manual chain) also
// works without the dropdown. Multi-pass shaders (e.g. AMD FSR = EASU + RCAS) list
// several sources in `sources`; they run as chained passes over ping-pong FBOs.
// Every entry was compile-tested in a real browser via harness/shader.html before
// vendoring.
// SPDX-License-Identifier: GPL-2.0-or-later

import xbrz5 from "./5xbrz.glsl.js";
import * as cnn3d from "./cnn-3d.glsl.js";
import crtAperture from "./crt-aperture.glsl.js";
import { LOTTES_ACROSS, LOTTES_DOWN } from "./crt-lottes.glsl.js";
import fsrEasu from "./fsr-easu.glsl.js";
import fsrRcas from "./fsr-rcas.glsl.js";
import { DOUBLE, SHOWN } from "./game-pixels.glsl.js";
import { GSR } from "./gsr.glsl.js";
import jinc2CshiftRgb from "./jinc2-cshift-rgb.glsl.js";
import nnedi3Pass1 from "./nnedi3-nns16-pass1-rgb.glsl.js";
import nnedi3Pass2 from "./nnedi3-nns16-pass2-rgb.glsl.js";
import sharpBilinearSimple from "./sharp-bilinear-simple.glsl.js";

const GH = "https://github.com/libretro/glsl-shaders/blob/master";

/**
 * One dropdown entry. `passes` follow the libretro preset (.glslp) of the shader:
 * `filter` is its `filter_linearN` (how the pass samples its input), `params` are
 * this project's defaults over the shader's own `#pragma parameter` values (applied
 * under any `?shaderParam=` override).
 *
 * `scale` is its `scale_typeN` ("source" keeps the input size; default viewport).
 *
 * @typedef {{ source: string, filter: "linear" | "nearest",
 *   scale?: "source" | "viewport" | { x: number | "viewport", y: number },
 *   float?: boolean }} ShaderPassSpec
 * `float` keeps a pass's numbers as they are, below zero and above one too.
 * `gamePixels` marks a filter made for pixel art: it gets one pixel for each of the game's, also
 * where the picture is drawn with more. "detail" then lays letters and fine lines back over it.
 *
 * @typedef {{ name: string, label: string, url: string, cost: number,
 *   passes: ShaderPassSpec[], params?: Record<string, number>,
 *   gamePixels?: "detail" | "only" }} ShaderEntry
 */

const nearest = (source, scale = "viewport") => ({
	source,
	filter: /** @type {const} */ ("nearest"),
	scale: /** @type {ShaderPassSpec["scale"]} */ (scale),
});
const linear = (source, scale = "viewport") => ({
	source,
	filter: /** @type {const} */ ("linear"),
	scale: /** @type {ShaderPassSpec["scale"]} */ (scale),
});

// The set kept after a live comparison on the BG2:EE start menu (2026-12-19, decisions.md):
// every candidate compiled as GLSL ES 3.00 and was compared at device-pixel resolution.
// Dropped: CRT-geom (its curvature bends the picture), Jinc2 (dark halos round text),
// SABR (no visible gain), xBR-lv2/CRT-Hyllian (do not compile as ES 3.00), and
// Pixellate/Scanline (superseded by sharp-bilinear and the flat CRTs). NNEDI3's two
// neural passes are LGPL-3.0-or-later, shipped by owner decision (2026-12-19); they enlarge creature
// frames now, and the moving picture has a network that is faster and closer to the truth.
// Dropped later (2026-12-24): CRT-Guest (owner), and adaptive sharpen, which took ten times as long
// as FSR and left the pixels as blocks. FSR sharpens too.

/** A small network that doubles the picture: its steps keep the size of the game's picture. */
const network = ({ CONV_1, CONV_2, CONV_3 }) => [
	// "linear" for DOUBLE's sake, which reads the first step's picture again: a texture has one filter
	...[CONV_1, CONV_2, CONV_3].map((source) => ({ ...linear(source, "source"), float: true })),
	linear(DOUBLE, { x: 2, y: 2 }),
	linear(SHOWN),
];

/** @type {ShaderEntry[]} — kept sorted by cost ascending (dropdown order). */
export const shaderRegistry = [
	{
		name: "sharp-bilinear-simple",
		label: "Sharp bilinear",
		url: `${GH}/interpolation/shaders/sharp-bilinear-simple.glsl`,
		cost: 1,
		passes: [linear(sharpBilinearSimple)],
	},
	{
		name: "gsr",
		label: "Snapdragon GSR",
		url: "https://github.com/SnapdragonStudios/snapdragon-gsr",
		cost: 2,
		passes: [linear(GSR)],
		gamePixels: "detail",
	},
	{
		name: "crt-aperture",
		label: "CRT · Aperture grille",
		url: `${GH}/crt/shaders/crt-aperture.glsl`,
		cost: 2,
		passes: [nearest(crtAperture)],
		gamePixels: "only",
	},
	{
		name: "crt-lottes",
		label: "CRT · Lottes",
		url: `${GH}/crt/shaders/crt-lottes.glsl`,
		cost: 2,
		// in two passes: across at the width of the display, two rows for each of the game's, then down
		passes: [nearest(LOTTES_ACROSS, { x: "viewport", y: 2 }), nearest(LOTTES_DOWN)],
		gamePixels: "only",
	},
	{
		name: "fsr",
		label: "AMD FSR 1.0",
		url: `${GH}/fsr/shaders/fsr-pass0.glsl`,
		cost: 3,
		passes: [linear(fsrEasu), linear(fsrRcas)], // fsr.glslp: pass0 viewport, pass1 source(=viewport)
		gamePixels: "detail",
	},
	{
		// closest to the true picture of all that were measured (rendering.md § Host post-processing)
		name: "cnn-3d",
		label: "Neural 2× (3D art)",
		url: "https://github.com/bloc97/Anime4K",
		cost: 3,
		passes: network(cnn3d),
		gamePixels: "detail",
	},
	{
		name: "5xbrz",
		label: "5xBRZ",
		url: `${GH}/xbrz/shaders/5xbrz.glsl`,
		cost: 4,
		passes: [nearest(xbrz5)],
		gamePixels: "detail",
	},
];

/** The whole network for one still picture at a time, with the pass that puts its half pixel right. */
export const STILL_NNEDI3 = [
	nearest(nnedi3Pass1, { x: 1, y: 2 }),
	nearest(nnedi3Pass2, { x: 2, y: 1 }),
	nearest(jinc2CshiftRgb, "source"),
];

/**
 * Resolve a dropdown/`?shader=` value to one or more shader passes.
 *
 * @param {string} value registry name or http(s) URL (github blob URLs are rewritten
 *   to raw.githubusercontent.com)
 * @returns {Promise<{ name: string, params: Record<string, number>,
 *   gamePixels?: "detail" | "only",
 *   passes: Array<{ name: string, source: string, filter: "linear" | "nearest" }> }>}
 */
export async function resolveShader(value) {
	const name = value.replace(/\.glsl$/i, "");
	const entry = shaderRegistry.find((s) => s.name === name);
	if (entry)
		return {
			name: entry.name,
			passes: entry.passes.map((pass, i) => ({
				...pass,
				name: entry.passes.length > 1 ? `${entry.name}-pass${i}` : entry.name,
			})),
			params: { ...entry.params },
			gamePixels: entry.gamePixels,
		};
	if (!/^https?:\/\//i.test(value)) throw new Error(`unknown shader "${value}" (not in registry)`);
	const raw = value.replace(
		/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//i,
		"https://raw.githubusercontent.com/$1/$2/",
	);
	const res = await fetch(raw);
	if (!res.ok) throw new Error(`fetch ${raw}: HTTP ${res.status}`);
	const passName = raw.split("/").pop() ?? raw;
	return {
		name: passName,
		passes: [{ name: passName, source: await res.text(), filter: "nearest" }],
		params: {},
	};
}
