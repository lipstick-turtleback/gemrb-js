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
	it("lets more follow a filter's own last step, in the same program", () => {
		const { vertexSource, fragmentSource } = parseLibretroShader(
			SAMPLE,
			"void main() { filterMain(); }",
		);
		const at = (text) => fragmentSource.indexOf(text);
		assert.ok(at("#define main filterMain") > 0, "the filter's main gets another name");
		assert.ok(at("#define main filterMain") < at("#undef main"));
		assert.ok(at("#undef main") < at("void main() { filterMain(); }"), "and ours is the program's");
		assert.equal(vertexSource, parseLibretroShader(SAMPLE).vertexSource, "the corners stay");
		assert.ok(!parseLibretroShader(SAMPLE).fragmentSource.includes("filterMain"));
	});

	it("retargets the source at GLSL ES 3.00 and defines VERTEX/FRAGMENT per stage", () => {
		const parsed = parseLibretroShader(SAMPLE);
		// `#version 300 es` must be the very first line of both stages; the desktop
		// `#version 130` is gone.
		assert.ok(parsed.vertexSource.startsWith("#version 300 es\n#define VERTEX\n"));
		assert.ok(parsed.fragmentSource.startsWith("#version 300 es\n"));
		for (const src of [parsed.vertexSource, parsed.fragmentSource]) {
			assert.equal(src.match(/^#version/gm)?.length, 1);
			assert.ok(!src.includes("#version 130"));
			assert.match(src, /#define PARAMETER_UNIFORM/);
			assert.match(src, /#define texture2D texture/);
		}
		// ES 3.00 fragment shaders have no default float precision: declared before FRAGMENT.
		assert.ok(
			parsed.fragmentSource.indexOf("precision highp float;") <
				parsed.fragmentSource.indexOf("#define FRAGMENT"),
		);
		assert.ok(!parsed.vertexSource.includes("precision highp float;"));
	});

	it("adds the ES 3.00 header to version-less sources too", () => {
		const parsed = parseLibretroShader("void main() { FragColor = vec4(1.0); }");
		assert.ok(parsed.fragmentSource.startsWith("#version 300 es\n"));
		assert.match(parsed.fragmentSource, /#define FRAGMENT\n/);
	});

	it("leaves mat4x3 alone (native in ES 3.00; the ES 1.00 rewrite is retired)", () => {
		const parsed = parseLibretroShader("#version 130\nvec4 x = mul( mat4x3(I4, C1, A0, G5), Y );");
		assert.match(parsed.fragmentSource, /mul\( mat4x3\(I4, C1, A0, G5\), Y \)/);
		assert.ok(!parsed.fragmentSource.includes("grb_mat4x3_mul"));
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

describe("shader registry", () => {
	it("resolves every entry with its preset's filter/scale, cheapest first", async () => {
		const { shaderRegistry, resolveShader } = await import("./shaders/index.js");
		const costs = shaderRegistry.map((s) => s.cost);
		assert.deepEqual(
			costs,
			[...costs].sort((a, b) => a - b),
			"dropdown order is cost order",
		);
		for (const entry of shaderRegistry) {
			const { passes } = await resolveShader(entry.name);
			assert.ok(passes.length > 0, entry.name);
			for (const p of passes) {
				assert.ok(p.filter === "linear" || p.filter === "nearest", `${entry.name} filter`);
				// every source compiles as GLSL ES 3.00 (the parser accepts it)
				assert.ok(parseLibretroShader(p.source).fragmentSource.startsWith("#version 300 es\n"));
			}
		}
	});

	it("a pass arrives with everything its entry says", async () => {
		const { resolveShader, shaderRegistry } = await import("./shaders/index.js");
		for (const entry of shaderRegistry) {
			const { passes } = await resolveShader(entry.name);
			for (const [i, { name, ...pass }] of passes.entries())
				assert.deepEqual(pass, entry.passes[i], name);
		}
	});

	it("the network's steps keep numbers below zero, and read the game's own pixels", async () => {
		const { resolveShader } = await import("./shaders/index.js");
		const { passes, gamePixels } = await resolveShader("cnn-3d");
		assert.equal(gamePixels, "detail");
		assert.deepEqual(
			passes.map((p) => Boolean(p.float)),
			[true, true, true, false, false],
		);
		// 9 pixels of the picture; then both signs of 9; then 9 again
		assert.deepEqual(
			passes.slice(0, 3).map((p) => p.source.match(/mat4\(/g).length),
			[9, 18, 9],
		);
		// the first step and DOUBLE read one texture, which has one filter
		assert.equal(passes[0].filter, "linear");
	});

	it("both tube screens get the game's own pixels: their lines are its rows", async () => {
		const { resolveShader } = await import("./shaders/index.js");
		for (const name of ["crt-aperture", "crt-lottes"])
			assert.equal((await resolveShader(name)).gamePixels, "only");
	});
});
