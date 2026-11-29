// Pure helpers for libretro-style GLSL shaders (github.com/libretro/glsl-shaders):
// strip the desktop `#version` line (WebGL1 is GLSL ES 1.00, __VERSION__ 100, so the
// shaders' own `#if __VERSION__ >= 130` branches take the ES path) and parse
// `#pragma parameter` lines into runtime-adjustable params.
// No DOM / WebGL here — this module is unit-tested under node. Host-side only; the
// engine never sees shaders (they post-process the host's rendered canvas).
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Parse one libretro .glsl source into WebGL1-ready vertex/fragment sources plus the
 * declared parameters.
 *
 * @param {string} source raw .glsl text
 * @returns {{
 *   vertexSource: string,
 *   fragmentSource: string,
 *   params: Array<{ name: string, label: string, def: number, min: number, max: number, step: number }>,
 * }}
 */
export function parseLibretroShader(source) {
	if (typeof source !== "string" || !source.trim())
		throw new Error("parseLibretroShader: empty shader source");
	// WebGL compiles these as GLSL ES 1.00: drop the desktop `#version` line so
	// __VERSION__ is 100 and the shader's own compatibility branches select the ES path
	// (attribute/varying/texture2D). ES 3.00 was tried and rejected: it forbids the
	// non-constant global initializers these shaders use (e.g. `vec4 delta_u = delta_l.yxwz`).
	let stripped = source.replace(/^[ \t]*#version[^\n]*(\n|$)/m, "");
	// ES 1.00 has no mat4x3; the xBR family only uses it as `mul(mat4x3(a,b,c,d), v)`
	// (mul(x,y) = y*x, i.e. vec3 * mat4x3 -> vec4). Rewrite those calls to a helper.
	stripped = stripped.replace(/mul\(\s*mat4x3\(([^)]*)\)\s*,([^)]*)\)/g, "grb_mat4x3_mul($2, $1)");
	// Compatibility prelude: GLSL ES 1.00 has no `texture()`; map it to `texture2D`,
	// plus the mat4x3 helper above. PARAMETER_UNIFORM turns the `#pragma parameter`
	// block into real uniforms that we set from the parsed defaults (overridable via
	// ?shaderParam= / console).
	const prelude = [
		"#if __VERSION__ < 130",
		"#define texture(t, uv) texture2D(t, uv)",
		"vec4 grb_mat4x3_mul(vec3 v, vec3 c0, vec3 c1, vec3 c2, vec3 c3) {",
		"return vec4(dot(v, c0), dot(v, c1), dot(v, c2), dot(v, c3)); }",
		"#endif",
		"#define PARAMETER_UNIFORM",
		"",
	].join("\n");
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
	// ES 1.00 fragment shaders have no default float precision and our prelude helper
	// uses float, so declare it up front (the shader's own later `precision` still wins).
	const fragPrecision = [
		"#ifdef GL_FRAGMENT_PRECISION_HIGH",
		"precision highp float;",
		"#else",
		"precision mediump float;",
		"#endif",
		"",
	].join("\n");
	return {
		vertexSource: `#define VERTEX\n${prelude}${stripped}`,
		fragmentSource: `${fragPrecision}#define FRAGMENT\n${prelude}${stripped}`,
		params,
	};
}

/**
 * Split a shader spec into individual pass specs. Comma-separated; each item is a
 * registry name ("xbr-lv2") or an absolute http(s) URL to a raw .glsl file.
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
