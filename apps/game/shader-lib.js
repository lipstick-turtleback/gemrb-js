// Pure helpers for libretro-style GLSL shaders (github.com/libretro/glsl-shaders):
// retarget a desktop `.glsl` source at GLSL ES 3.00 (WebGL2) and parse its
// `#pragma parameter` lines into runtime-adjustable params.
// No DOM / WebGL here — this module is unit-tested under node. Host-side only; the
// engine never sees shaders (they post-process the host's rendered canvas).
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Parse one libretro .glsl source into GLSL ES 3.00 vertex/fragment sources plus the
 * declared parameters.
 *
 * Only GLSL ES 3.00 is targeted (owner decision, 2026-12-19): the chain needs WebGL2,
 * and a source that compiles only as ES 1.00 is not vendored. The source's own
 * `#if __VERSION__ >= 130` branches (300 here) pick in/out/texture().
 *
 * @param {string} source raw .glsl text
 * @param {string} [after] a fragment `main` that calls the source's own as `filterMain`, and may change its `FragColor`
 * @returns {{
 *   vertexSource: string,
 *   fragmentSource: string,
 *   params: Array<{ name: string, label: string, def: number, min: number, max: number, step: number }>,
 * }}
 */
export function parseLibretroShader(source, after = "") {
	if (typeof source !== "string" || !source.trim())
		throw new Error("parseLibretroShader: empty shader source");
	// Replace the desktop `#version` line; `#version 300 es` must be the very first line.
	const stripped = source.replace(/^[ \t]*#version[^\n]*(\n|$)/m, "");
	// PARAMETER_UNIFORM turns the `#pragma parameter` block into real uniforms, set from
	// the parsed defaults (overridable via ?shaderParam= / the registry / console).
	// texture2D is the ES 1.00 name some sources call outside their compat branches.
	const prelude = ["#define PARAMETER_UNIFORM", "#define texture2D texture", ""].join("\n");
	/** @type {Array<{ name: string, label: string, def: number, min: number, max: number, step: number }>} */
	const params = [];
	const pragmaRe =
		/^[ \t]*#pragma[ \t]+parameter[ \t]+([A-Za-z_]\w*)[ \t]+"([^"]*)"[ \t]+(-?[\d.]+(?:[eE][+-]?\d+)?)?[ \t]*(-?[\d.]+(?:[eE][+-]?\d+)?)?[ \t]*(-?[\d.]+(?:[eE][+-]?\d+)?)?[ \t]*(-?[\d.]+(?:[eE][+-]?\d+)?)/gm;
	for (let m = pragmaRe.exec(stripped); m !== null; m = pragmaRe.exec(stripped)) {
		params.push({
			name: m[1],
			label: m[2],
			def: m[3] !== undefined ? Number(m[3]) : 0,
			min: m[4] !== undefined ? Number(m[4]) : 0,
			max: m[5] !== undefined ? Number(m[5]) : 1,
			step: m[6] !== undefined ? Number(m[6]) : 1,
		});
	}
	// ES 3.00 fragment shaders have no default float precision; declare one up front (the
	// shader's own later `precision` statement still wins).
	const fragPrecision = "precision highp float;\nprecision highp int;\n";
	const version = "#version 300 es\n";
	return {
		vertexSource: `${version}#define VERTEX\n${prelude}${stripped}`,
		fragmentSource: `${version}${fragPrecision}#define FRAGMENT\n${after && "#define main filterMain\n"}${prelude}${stripped}${after && `\n#undef main\n${after}`}`,
		params,
	};
}

/**
 * Split a shader spec into individual pass specs. Comma-separated; each item is a
 * registry name ("crt-guest-sm") or an absolute http(s) URL to a raw .glsl file.
 *
 * @param {string} spec
 * @returns {Array<{ kind: "name" | "url", value: string }>}
 */
export function splitShaderSpec(spec) {
	return spec
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean)
		.map((value) =>
			/^https?:\/\//i.test(value)
				? { kind: "url", value }
				: { kind: "name", value: value.replace(/\.glsl$/i, "") },
		);
}

/**
 * Parse `?shaderParam=` entries ("NAME=VALUE", repeatable) into a name→number map.
 *
 * @param {string[]} entries
 * @returns {Record<string, number>}
 */
export function parseShaderParams(entries) {
	/** @type {Record<string, number>} */
	const out = {};
	for (const entry of entries ?? []) {
		const eq = entry.indexOf("=");
		if (eq <= 0) continue;
		const value = Number(entry.slice(eq + 1));
		if (Number.isFinite(value)) out[entry.slice(0, eq).trim()] = value;
	}
	return out;
}
