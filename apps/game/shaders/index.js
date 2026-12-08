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
import crtGeom from "./crt-geom.glsl.js";
import fsrEasu from "./fsr-easu.glsl.js";
import fsrRcas from "./fsr-rcas.glsl.js";
import pixellate from "./pixellate.glsl.js";
import sabrV3 from "./sabr-v3.0.glsl.js";
import scanline from "./scanline.glsl.js";
import sharpBilinearSimple from "./sharp-bilinear-simple.glsl.js";
import xbrLv2 from "./xbr-lv2.glsl.js";

const GH = "https://github.com/libretro/glsl-shaders/blob/master";

/**
 * @typedef {{ name: string, label: string, url: string, cost: number,
 *   sources: string[] }} ShaderEntry
 */

/** @type {ShaderEntry[]} — kept sorted by cost ascending (dropdown order). */
export const shaderRegistry = [
	{
		name: "pixellate",
		label: "Pixellate",
		url: `${GH}/interpolation/shaders/pixellate.glsl`,
		cost: 1,
		sources: [pixellate],
	},
	{
		name: "scanline",
		label: "Scanlines",
		url: `${GH}/scanlines/shaders/scanline.glsl`,
		cost: 1,
		sources: [scanline],
	},
	{
		name: "sharp-bilinear-simple",
		label: "Sharp bilinear (simple)",
		url: `${GH}/interpolation/shaders/sharp-bilinear-simple.glsl`,
		cost: 1,
		sources: [sharpBilinearSimple],
	},
	{
		name: "5xbrz",
		label: "5xBRz (xBR freescale)",
		url: `${GH}/xbrz/shaders/5xbrz.glsl`,
		cost: 3,
		sources: [xbrz5],
	},
	{
		name: "crt-geom",
		label: "CRT-geom (curved CRT)",
		url: `${GH}/crt/shaders/crt-geom.glsl`,
		cost: 3,
		sources: [crtGeom],
	},
	{
		name: "xbr-lv2",
		label: "xBR-lv2 (edge upscale)",
		url: `${GH}/xbr/shaders/xbr-lv2.glsl`,
		cost: 4,
		sources: [xbrLv2],
	},
	{
		name: "sabr-v3.0",
		label: "SABR v3.0 (edge AA upscale)",
		url: `${GH}/sabr/shaders/sabr-v3.0.glsl`,
		cost: 4,
		sources: [sabrV3],
	},
	{
		name: "fsr",
		label: "AMD FSR 1.0 (EASU+RCAS, 2-pass)",
		url: `${GH}/fsr/shaders/fsr-pass0.glsl`,
		cost: 5,
		sources: [fsrEasu, fsrRcas], // pass0 = EASU upscale, pass1 = RCAS sharpen
	},
];

/**
 * Resolve a dropdown/`?shader=` value to one or more shader passes.
 *
 * @param {string} value registry name or http(s) URL (github blob URLs are rewritten
 *   to raw.githubusercontent.com)
 * @returns {Promise<{ name: string, passes: Array<{ name: string, source: string }> }>}
 */
export async function resolveShader(value) {
	const name = value.replace(/\.glsl$/i, "");
	const entry = shaderRegistry.find((s) => s.name === name);
	if (entry)
		return {
			name: entry.name,
			passes: entry.sources.map((source, i) => ({
				name: entry.sources.length > 1 ? `${entry.name}-pass${i}` : entry.name,
				source,
			})),
		};
	if (!/^https?:\/\//i.test(value)) throw new Error(`unknown shader "${value}" (not in registry)`);
	const raw = value.replace(
		/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//i,
		"https://raw.githubusercontent.com/$1/$2/",
	);
	const res = await fetch(raw);
	if (!res.ok) throw new Error(`fetch ${raw}: HTTP ${res.status}`);
	const passName = raw.split("/").pop() ?? raw;
	return { name: passName, passes: [{ name: passName, source: await res.text() }] };
}
