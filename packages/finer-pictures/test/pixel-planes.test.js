// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync } from "node:zlib";
import { fromPlanes, toPlanes } from "../src/making/pixel-planes.js";

test("every picture comes back as it was, whatever the width", () => {
	let seed = 7;
	const roll = () => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return seed >>> 24;
	};
	for (const [w, h] of [
		[1, 1],
		[1, 9],
		[9, 1],
		[13, 7],
		[0, 0],
	]) {
		const rgba = Uint8Array.from({ length: w * h * 4 }, roll);
		const before = rgba.slice();
		for (const width of [w || 1, 5, 1000])
			assert.deepEqual(fromPlanes(toPlanes(rgba, width), width), before);
		assert.deepEqual(rgba, before, "the original is not touched");
	}
	const odd = Uint8Array.of(9, 8, 7, 6, 5, 4, 3);
	assert.deepEqual(fromPlanes(toPlanes(odd, 1), 1), odd, "even when it is no picture");
});

test("a smooth picture packs a quarter smaller", () => {
	const [w, h] = [128, 96];
	const rgba = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) {
		const [x, y] = [i % w, Math.floor(i / w)];
		const light = 128 + 60 * Math.sin(x / 17 + y / 29) + 40 * Math.cos((x * y) / 900);
		rgba.set([light, light * 0.8, light * 0.5, 255], i * 4);
	}
	const size = (bytes) => deflateRawSync(bytes).length;
	assert.ok(size(toPlanes(rgba, w)) < size(rgba) * 0.75);
});
