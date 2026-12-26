// Pictures taken apart, joined again and made smaller.
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { isOpaque, join, opacity, shrink, spread } from "@gemrb-js/upscalers";

test("a picture is taken apart into colors and opacity, and joined again", () => {
	const rgba = new Uint8Array(12);
	rgba.set([200, 100, 0, 255], 4);
	assert.equal(isOpaque(rgba), false);
	assert.equal(isOpaque(rgba.subarray(4, 8)), true);
	assert.deepEqual([...opacity(rgba)], [0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
	const joined = join(
		new Uint8Array(12).fill(50),
		Uint8Array.of(3, 3, 3, 1, 99, 0, 0, 1, 251, 0, 0, 1),
	);
	assert.deepEqual([...joined], [0, 0, 0, 0, 50, 50, 50, 99, 50, 50, 50, 255]);
});

test("the ground around a figure has the figure's colors, not black", () => {
	const at = (rgba, w, h, x, y) => [
		...spread(rgba, w, h, 9)
			.subarray((y * w + x) * 4)
			.subarray(0, 4),
	];
	const RED = [200, 40, 30, 255];
	const dot = new Uint8Array(40 * 40 * 4);
	dot.set(RED, (20 * 40 + 20) * 4);
	for (const [x, y] of [
		[20, 20],
		[19, 20],
		[12, 20],
		[24, 24],
	])
		assert.deepEqual(at(dot, 40, 40, x, y), RED);
	assert.deepEqual(
		at(dot, 40, 40, 0, 20),
		[0, 0, 0, 255],
		"as far as the network looks, no further",
	);
	const two = new Uint8Array(12);
	two.set([200, 0, 0, 255], 0);
	two.set([0, 0, 100, 255], 8);
	assert.deepEqual(at(two, 3, 1, 1, 0), [100, 0, 50, 255], "two colors meet halfway");
});

test("shrinking mixes light, and clear pixels have no colour", () => {
	const two = Uint8Array.of(255, 255, 255, 255, 0, 0, 0, 255);
	assert.deepEqual([...shrink(two, 2, 1, 1, 1)], [186, 186, 186, 255]);
	const half = Uint8Array.of(200, 100, 0, 255, 0, 0, 0, 0);
	assert.deepEqual([...shrink(half, 2, 1, 1, 1)], [200, 100, 0, 128]);
	assert.equal(shrink(two, 2, 1, 2, 1), two);
});
