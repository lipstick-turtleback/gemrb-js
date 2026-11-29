// Unit tests for the libretro shader parser (host-side post-processing helpers).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseLibretroShader, parseShaderParams, splitShaderSpec } from "./shader-lib.js";

const SAMPLE = `#version 130
#pragma parameter XBR_Y_WEIGHT "Y Weight" 48.0 0.0 100.0 1.0
//#pragma parameter XBR_SCALE "xBR Scale" 3.0 1.0 5.0 1.0

#if defined(VERTEX)
IN vec4 VertexCoord;
uniform mat4 MVPMatrix;
void main() { gl_Position = MVPMatrix * VertexCoord; }
#elif defined(FRAGMENT)
uniform sampler2D decal;
IN vec2 texCoord;
void main() { FragColor = texture2D(decal, texCoord); }
#endif
`;

describe("parseLibretroShader", () => {
	it("strips the #version line and defines VERTEX/FRAGMENT per stage", () => {
		const parsed = parseLibretroShader(SAMPLE);
		assert.ok(parsed.vertexSource.startsWith("#define VERTEX\n"));
		// Fragment gets a leading precision block (ES 1.00 has no default float precision).
		assert.ok(
			parsed.fragmentSource.indexOf("precision ") <
				parsed.fragmentSource.indexOf("#define FRAGMENT"),
		);
		assert.ok(!/^#version/m.test(parsed.vertexSource));
		// GLSL ES compatibility: texture() mapped to texture2D, params become uniforms.
		for (const src of [parsed.vertexSource, parsed.fragmentSource]) {
			assert.match(src, /#define texture\(t, uv\) texture2D\(t, uv\)/);
			assert.match(src, /#define PARAMETER_UNIFORM/);
		}
	});

	it("rewrites mul(mat4x3(...), v) calls to the ES 1.00 helper", () => {
		const parsed = parseLibretroShader(
			"#version 130\n#define mul(a,b) (b*a)\nvec4 x = mul( mat4x3(I4, C1, A0, G5), y_weight * Y );",
		);
		assert.match(
			parsed.fragmentSource,
			/grb_mat4x3_mul\(\s*y_weight \* Y\s*,\s*I4, C1, A0, G5\s*\)/,
		);
		assert.match(parsed.fragmentSource, /vec4 grb_mat4x3_mul\(vec3 v/);
		assert.ok(!/mat4x3\(/.test(parsed.fragmentSource.replace(/grb_mat4x3_mul/g, "")));
	});

	it("leaves version-less (ES 1.00) sources without a #version line", () => {
		const parsed = parseLibretroShader("void main() { gl_FragColor = vec4(1.0); }");
		assert.ok(!/^#version/m.test(parsed.fragmentSource));
		assert.match(parsed.fragmentSource, /#define FRAGMENT\n/);
	});

	it("parses #pragma parameter lines (commented-out ones are ignored)", () => {
		const parsed = parseLibretroShader(SAMPLE);
		assert.deepEqual(parsed.params, [
			{ name: "XBR_Y_WEIGHT", label: "Y Weight", def: 48, min: 0, max: 100, step: 1 },
		]);
	});

	it("keeps the shader body intact after the prelude", () => {
		const parsed = parseLibretroShader(SAMPLE);
		assert.match(parsed.fragmentSource, /uniform sampler2D decal;/);
		assert.match(parsed.vertexSource, /uniform mat4 MVPMatrix;/);
	});

	it("rejects empty source", () => {
		assert.throws(() => parseLibretroShader("   "), /empty shader source/);
	});
});

describe("splitShaderSpec", () => {
	it("splits comma-separated names and URLs", () => {
		assert.deepEqual(splitShaderSpec("xbr-lv2, https://example.com/a.glsl ,scanlines"), [
			{ kind: "name", value: "xbr-lv2" },
			{ kind: "url", value: "https://example.com/a.glsl" },
			{ kind: "name", value: "scanlines" },
		]);
	});
});

describe("parseShaderParams", () => {
	it("parses NAME=VALUE pairs and ignores junk", () => {
		assert.deepEqual(parseShaderParams(["XBR_Y_WEIGHT=60", "bad", "x=abc", "n=1.5"]), {
			XBR_Y_WEIGHT: 60,
			n: 1.5,
		});
		assert.deepEqual(parseShaderParams(undefined), {});
	});
});
