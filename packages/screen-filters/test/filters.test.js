// The reader of libretro shaders, and the filters of the list.
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { describe, it } from "node:test";
import {
	DEFAULT_FILTER,
	filters,
	loadFilter,
	parseLibretroShader,
	parseParams,
} from "@gemrb-js/screen-filters";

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

describe("parseParams", () => {
	it("parses NAME=VALUE pairs and ignores junk", () => {
		assert.deepEqual(parseParams(["XBR_Y_WEIGHT=60", "bad", "x=abc", "n=1.5"]), {
			XBR_Y_WEIGHT: 60,
			n: 1.5,
		});
		assert.deepEqual(parseParams(undefined), {});
	});
});

describe("the list of filters", () => {
	it("goes from the cheapest to the dearest, and each has what a menu shows", () => {
		const costs = filters.map(({ cost }) => cost);
		assert.deepEqual(
			costs,
			[...costs].sort((a, b) => a - b),
		);
		for (const { name, label, about, url } of filters)
			assert.ok(name && label && about && url.startsWith("https://"), name);
		assert.equal(new Set(filters.map(({ name }) => name)).size, filters.length);
		assert.ok(filters.some(({ name }) => name === DEFAULT_FILTER));
	});

	it("has one file for each filter, which can be used alone", async () => {
		const files = readdirSync(new URL("../src/filters/", import.meta.url));
		assert.deepEqual(files.sort(), filters.map(({ name }) => `${name}.js`).sort());
		const { default: gsr } = await import("@gemrb-js/screen-filters/filters/gsr");
		assert.ok(filters.includes(gsr));
	});

	it("gives each step with everything its filter says, and a name", async () => {
		for (const filter of filters) {
			const { passes, gamePixels } = await loadFilter(filter.name);
			assert.equal(gamePixels, filter.gamePixels);
			for (const [i, { name, ...pass }] of passes.entries()) {
				assert.ok(name.startsWith(filter.name));
				assert.deepEqual(pass, filter.passes[i], name);
				assert.ok(parseLibretroShader(pass.source).fragmentSource.startsWith("#version 300 es\n"));
			}
		}
	});

	it("keeps numbers below zero in the network, which reads the art's own pixels", async () => {
		const { passes, gamePixels } = await loadFilter("cnn-3d");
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

	it("takes more filters from the caller, and says when there is none", async () => {
		const mine = { name: "mine", passes: [{ source: SAMPLE }] };
		assert.equal((await loadFilter("mine", [...filters, mine])).passes[0].name, "mine");
		await assert.rejects(loadFilter("mine"), /there is no filter "mine"/);
	});

	it("fetches a file from an address, and from its page on GitHub", async (t) => {
		const asked = [];
		t.mock.method(globalThis, "fetch", async (url) => {
			asked.push(url);
			return url.includes("missing") ? new Response("", { status: 404 }) : new Response(SAMPLE);
		});
		const { name, passes } = await loadFilter("https://github.com/a/b/blob/master/c/d.glsl");
		assert.deepEqual(asked, ["https://raw.githubusercontent.com/a/b/master/c/d.glsl"]);
		assert.deepEqual([name, passes], ["d.glsl", [{ name: "d.glsl", source: SAMPLE }]]);
		await assert.rejects(loadFilter("https://example.com/missing.glsl"), /HTTP 404/);
	});
});
