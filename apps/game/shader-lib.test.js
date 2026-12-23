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

	it("NNEDI3 follows nnedi3-nns16-2x-rgb.glslp: 1×2, 2×1, source, then the display", async () => {
		const { resolveShader } = await import("./shaders/index.js");
		const { passes } = await resolveShader("nnedi3");
		assert.deepEqual(
			passes.map((p) => p.scale),
			[{ x: 1, y: 2 }, { x: 2, y: 1 }, "source", "viewport"],
		);
		assert.ok(passes.every((p) => p.filter === "nearest"));
	});

	it("CRT-Lottes ships flat (its warp defaults off)", async () => {
		const { resolveShader } = await import("./shaders/index.js");
		assert.deepEqual((await resolveShader("crt-lottes")).params, { warpX: 0, warpY: 0 });
	});
});
