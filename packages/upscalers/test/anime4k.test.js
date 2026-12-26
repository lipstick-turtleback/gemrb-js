// The numbers of Anime4K, and the shaders written from them.
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { layerSource } from "../src/anime4k.js";
import { LAYERS } from "../src/anime4k-numbers.js";

test("the network has all its numbers, and its shaders are written from them", () => {
	assert.deepEqual(
		LAYERS.map((layer) => layer.map((numbers) => numbers.length)),
		[[112, 112, 112], ...Array(6).fill([868, 868, 868]), [484, 484, 484]],
	);
	assert.ok(LAYERS.flat(2).every(Number.isInteger));
	const first = layerSource(LAYERS[0], 3);
	assert.equal(first.match(/mat3x4\(/g).length, 27);
	assert.match(
		first,
		/i0 = at\(T0, -1, -1\);[\s\S]*i0 = at\(T0, -1, 0\);[\s\S]*i0 = at\(T0, 1, 1\);/,
	);
	assert.match(first, /o2 = s2;/);
	const last = layerSource(LAYERS[7], 3);
	assert.equal(last.match(/uniform sampler2D T\d+;/g).length, 15, "it looks back at five layers");
	assert.equal(last.match(/mat4\(/g).length, 90);
	assert.deepEqual(
		new Set(last.match(/= at\(T\d+, .*\);/g).map((at) => at.slice(-7))),
		new Set([" 0, 0);"]),
	);
});
