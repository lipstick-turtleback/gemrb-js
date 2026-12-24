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
import crtAperture from "./crt-aperture.glsl.js";
import { LOTTES_ACROSS, LOTTES_DOWN } from "./crt-lottes.glsl.js";
import fsrEasu from "./fsr-easu.glsl.js";
import fsrRcas from "./fsr-rcas.glsl.js";
import { CENTRED, rework } from "./game-pixels.glsl.js";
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
 *   scale?: "source" | "viewport" | { x: number | "viewport", y: number } }} ShaderPassSpec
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
const linear = (source) => ({ source, filter: /** @type {const} */ ("linear") });

// The set kept after a live comparison on the BG2:EE start menu (2026-12-19, decisions.md):
// every candidate compiled as GLSL ES 3.00 and was compared at device-pixel resolution.
// Dropped: CRT-geom (its curvature bends the picture), Jinc2 (dark halos round text),
// SABR (no visible gain), xBR-lv2/CRT-Hyllian (do not compile as ES 3.00), and
// Pixellate/Scanline (superseded by sharp-bilinear and the flat CRTs). NNEDI3's two
// neural passes are LGPL-3.0-or-later, shipped by owner decision (2026-12-19).
// Dropped later (2026-12-24): CRT-Guest (owner), and adaptive sharpen, which took ten times as long
// as FSR and left the pixels as blocks. FSR sharpens too.

/** NNEDI3 for a moving picture: the network draws the brightness, which carries the edges, and colour
 * comes from the pixels beside. Where hardly anything changes there is no edge to find either. A third
 * of the work and less. Creature frames keep the full one (neural-frames.js). */
const moving = (source, axis) =>
	rework(
		source,
		["float nnedi3(int comp)", "const vec3 LUMA = vec3(0.299, 0.587, 0.114);\nfloat nnedi3()"],
		[
			"COMPAT_TEXTURE(Source, vTexCoord.xy)[comp]",
			"dot(COMPAT_TEXTURE(Source, vTexCoord.xy).rgb, LUMA)",
		],
		["/SourceSize.xy))[comp]", "/SourceSize.xy)).rgb, LUMA)"],
		["#define GET(i, j) COMPAT_TEXTURE", "#define GET(i, j) dot(COMPAT_TEXTURE"],
		[
			"	FragColor = vec4(nnedi3(0), nnedi3(1), nnedi3(2), 1.0);",
			`	vec3 here = COMPAT_TEXTURE(Source, vTexCoord.xy).rgb;
	if (mod(floor(gl_FragCoord.${axis}), 2.0) == 0.0) {
		FragColor = vec4(here, 1.0);
		return;
	}
	vec2 along = ${axis === "x" ? "vec2(SourceSize.z, 0.0)" : "vec2(0.0, SourceSize.w)"};
	vec2 across = SourceSize.zw - along;
	vec3 a = COMPAT_TEXTURE(Source, vTexCoord.xy - 0.5 * along).rgb;
	vec3 b = COMPAT_TEXTURE(Source, vTexCoord.xy + 0.5 * along).rgb;
	float lo = min(dot(a, LUMA), dot(b, LUMA));
	float hi = max(dot(a, LUMA), dot(b, LUMA));
	for (int i = 0; i < 4; i++) {
		vec2 off = (float(i & 1) - 0.5) * along + (float(i & 2) - 1.0) * across;
		float l = dot(COMPAT_TEXTURE(Source, vTexCoord.xy + off).rgb, LUMA);
		lo = min(lo, l);
		hi = max(hi, l);
	}
	vec3 between = 0.5 * (a + b);
	float light = hi - lo < 0.02 ? dot(between, LUMA) : nnedi3();
	FragColor = vec4(between + light - dot(between, LUMA), 1.0);`,
		],
	);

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
		name: "crt-aperture",
		label: "CRT · Aperture grille (flat, glow)",
		url: `${GH}/crt/shaders/crt-aperture.glsl`,
		cost: 2,
		passes: [nearest(crtAperture)],
		gamePixels: "only",
	},
	{
		name: "crt-lottes",
		label: "CRT · Lottes (flat, shadow mask)",
		url: `${GH}/crt/shaders/crt-lottes.glsl`,
		cost: 2,
		// in two passes: across at the width of the display, two rows for each of the game's, then down
		passes: [nearest(LOTTES_ACROSS, { x: "viewport", y: 2 }), nearest(LOTTES_DOWN)],
		gamePixels: "only",
	},
	{
		name: "fsr",
		label: "AMD FSR 1.0 (EASU+RCAS)",
		url: `${GH}/fsr/shaders/fsr-pass0.glsl`,
		cost: 3,
		passes: [linear(fsrEasu), linear(fsrRcas)], // fsr.glslp: pass0 viewport, pass1 source(=viewport)
		gamePixels: "detail",
	},
	{
		name: "5xbrz",
		label: "5xBRZ (smooth pixel edges)",
		url: `${GH}/xbrz/shaders/5xbrz.glsl`,
		cost: 4,
		passes: [nearest(xbrz5)],
		gamePixels: "detail",
	},
	{
		// after nnedi3/nnedi3-nns16-2x-rgb.glslp: two neural edge-directed doubling passes
		// (1×2 then 2×1 of the source), then to the display, with their half pixel put right.
		name: "nnedi3",
		label: "NNEDI3 2× (neural, for fast computers)",
		url: "https://github.com/libretro/glsl-shaders/tree/master/nnedi3",
		cost: 6,
		passes: [
			nearest(moving(nnedi3Pass1, "y"), { x: 1, y: 2 }),
			nearest(moving(nnedi3Pass2, "x"), { x: 2, y: 1 }),
			linear(CENTRED),
		],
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
				name: entry.passes.length > 1 ? `${entry.name}-pass${i}` : entry.name,
				source: pass.source,
				filter: pass.filter,
				scale: pass.scale,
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
