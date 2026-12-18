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
import adaptiveSharpen from "./adaptive-sharpen.glsl.js";
import crtAperture from "./crt-aperture.glsl.js";
import crtGuestSm from "./crt-guest-sm.glsl.js";
import crtLottes from "./crt-lottes.glsl.js";
import fsrEasu from "./fsr-easu.glsl.js";
import fsrRcas from "./fsr-rcas.glsl.js";
import jinc2 from "./jinc2.glsl.js";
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
 *   scale?: "source" | "viewport" | { x: number, y: number } }} ShaderPassSpec
 * @typedef {{ name: string, label: string, url: string, cost: number,
 *   passes: ShaderPassSpec[], params?: Record<string, number> }} ShaderEntry
 */

const nearest = (source, scale = "viewport") => ({
	source,
	filter: /** @type {const} */ ("nearest"),
	scale: /** @type {ShaderPassSpec["scale"]} */ (scale),
});
const linear = (source) => ({ source, filter: /** @type {const} */ ("linear") });

// The set kept after a live comparison on the BG2:EE start menu (2026-12-19, decisions.md):
// every candidate compiled as GLSL ES 3.00 and was compared at device-pixel resolution.
// Dropped: CRT-geom (its curvature bends the picture), Jinc2 (dark halos round text),
// SABR (no visible gain), xBR-lv2/CRT-Hyllian (do not compile as ES 3.00), and
// Pixellate/Scanline (superseded by sharp-bilinear and the flat CRTs). NNEDI3's two
// neural passes are LGPL-3.0-or-later, shipped by owner decision (2026-12-19).
/** @type {ShaderEntry[]} — kept sorted by cost ascending (dropdown order). */
export const shaderRegistry = [
	{
		name: "sharp-bilinear-simple",
		label: "Sharp bilinear (even pixels)",
		url: `${GH}/interpolation/shaders/sharp-bilinear-simple.glsl`,
		cost: 1,
		passes: [linear(sharpBilinearSimple)],
	},
	{
		name: "crt-guest-sm",
		label: "CRT · Guest (flat, scanlines)",
		url: `${GH}/crt/shaders/guest/crt-guest-sm.glsl`,
		cost: 2,
		passes: [nearest(crtGuestSm)],
	},
	{
		name: "crt-aperture",
		label: "CRT · Aperture grille (flat, glow)",
		url: `${GH}/crt/shaders/crt-aperture.glsl`,
		cost: 2,
		passes: [nearest(crtAperture)],
	},
	{
		name: "crt-lottes",
		label: "CRT · Lottes (flat, shadow mask)",
		url: `${GH}/crt/shaders/crt-lottes.glsl`,
		cost: 2,
		passes: [nearest(crtLottes)],
		params: { warpX: 0, warpY: 0 }, // flat: its default barrel warp is the distortion we avoid
	},
	{
		name: "5xbrz",
		label: "5xBRZ (smooth pixel edges)",
		url: `${GH}/xbrz/shaders/5xbrz.glsl`,
		cost: 3,
		passes: [nearest(xbrz5)],
	},
	{
		// sharpen/adaptive-sharpen.glslp runs at source scale; sharp-bilinear then does
		// the even-pixel upscale to the display.
		name: "adaptive-sharpen",
		label: "Adaptive sharpen + sharp bilinear",
		url: `${GH}/sharpen/shaders/adaptive-sharpen.glsl`,
		cost: 3,
		passes: [nearest(adaptiveSharpen, "source"), linear(sharpBilinearSimple)],
	},
	{
		name: "fsr",
		label: "AMD FSR 1.0 (EASU+RCAS)",
		url: `${GH}/fsr/shaders/fsr-pass0.glsl`,
		cost: 4,
		passes: [linear(fsrEasu), linear(fsrRcas)], // fsr.glslp: pass0 viewport, pass1 source(=viewport)
	},
	{
		// nnedi3/nnedi3-nns16-2x-rgb.glslp: two neural edge-directed doubling passes
		// (1×2 then 2×1 of the source), the chroma-shift fix, then Jinc2 to the display.
		name: "nnedi3",
		label: "NNEDI3 2× (neural edge upscale, high-end)",
		url: "https://github.com/libretro/glsl-shaders/tree/master/nnedi3",
		cost: 6,
		passes: [
			nearest(nnedi3Pass1, { x: 1, y: 2 }),
			nearest(nnedi3Pass2, { x: 2, y: 1 }),
			nearest(jinc2CshiftRgb, "source"),
			nearest(jinc2),
		],
	},
];

/**
 * Resolve a dropdown/`?shader=` value to one or more shader passes.
 *
 * @param {string} value registry name or http(s) URL (github blob URLs are rewritten
 *   to raw.githubusercontent.com)
 * @returns {Promise<{ name: string, params: Record<string, number>,
 *   passes: Array<{ name: string, source: string, filter: "linear" | "nearest" }> }>}
 */
export async function resolveShader(value) {
	const name = value.replace(/\.glsl$/i, "");
	const entry = shaderRegistry.find((s) => s.name === name);
	if (entry)
		return {
			name: entry.name,
			passes: entry.passes.map((pass, i) => ({
				name: entry.passes.length > 1 ? `${entry.name}-pass${i}` : entry.name,
				source: pass.source,
				filter: pass.filter,
				scale: pass.scale,
			})),
			params: { ...entry.params },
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
