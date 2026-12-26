// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { anime4k, createUpscaler, isHard, smoothEdge } from "@gemrb-js/upscalers";

/** A picture that is there where `inside(x, y)` says so. */
function shape(w, h, inside) {
	const rgba = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) if (inside(x, y)) rgba.set([200, 100, 50, 255], (y * w + x) * 4);
	return rgba;
}
/** How far the edge of each row is from the straight one, in large pixels: the mean and the most. */
function errors(cover, W, rows, edgeAt) {
	const off = rows.map((y) => {
		let sum = 0;
		for (let x = 0; x < W; x++) sum += cover[y * W + x] / 255;
		return Math.abs(sum - edgeAt(y));
	});
	return Math.max(...off);
}

test("the steps of a slanted edge become a line, at both sizes", () => {
	const [w, h] = [40, 40];
	const line = (y) => 10 + y * 0.45;
	const rgba = shape(w, h, (x, y) => x + 0.5 < line(y + 0.5));
	for (const times of [2, 4]) {
		const rows = Array.from({ length: 24 * times }, (_, i) => i + 8 * times);
		const straight = (y) => times * line((y + 0.5) / times);
		const steps = Uint8Array.from(
			{ length: w * h * times ** 2 },
			(_, i) =>
				rgba[
					(Math.floor(i / w / times / times) * w + Math.floor((i % (w * times)) / times)) * 4 + 3
				],
		);
		const before = errors(steps, w * times, rows, straight) / times;
		const after = errors(smoothEdge(rgba, w, h, times), w * times, rows, straight) / times;
		assert.ok(before > 0.5, `${before} of a pixel`);
		assert.ok(after < 0.25, `${after} of a pixel`);
	}
});

test("a thin line, a thin gap and fingers stay", () => {
	const at = (cover, x, y) => cover[(y * 2 + 1) * 64 + x * 2 + 1];
	const string = smoothEdge(
		shape(32, 32, (x, y) => x === y),
		32,
		32,
		2,
	);
	const gap = smoothEdge(
		shape(32, 32, (x) => x !== 16),
		32,
		32,
		2,
	);
	const fingers = smoothEdge(
		shape(32, 32, (x, y) => y > 20 || (y > 8 && x % 2 === 0)),
		32,
		32,
		2,
	);
	for (let i = 4; i < 28; i++) {
		assert.ok(at(string, i, i) > 150, `the string at ${i}`);
		assert.ok(at(gap, 16, i) < 100, `the gap at ${i}`);
	}
	for (let x = 4; x < 28; x++)
		assert.equal(at(fingers, x, 14) > 127, x % 2 === 0, `the finger or gap at ${x}`);
});

test("what reaches the picture's edge goes on there, and full and empty pictures stay so", () => {
	const half = smoothEdge(
		shape(8, 8, (x) => x < 4),
		8,
		8,
		2,
	);
	for (const y of [0, 15]) assert.deepEqual([half[y * 16], half[y * 16 + 15]], [255, 0]);
	assert.ok(
		smoothEdge(
			shape(5, 3, () => true),
			5,
			3,
			2,
		).every((v) => v === 255),
	);
	assert.ok(
		smoothEdge(
			shape(5, 3, () => false),
			5,
			3,
			4,
		).every((v) => v === 0),
	);
	assert.equal(
		smoothEdge(
			shape(1, 1, () => true),
			1,
			1,
			2,
		).length,
		4,
	);
});

test("only a hard edge is drawn anew, and the network then works once and not twice", () => {
	assert.equal(isHard(Uint8Array.of(0, 0, 0, 0, 1, 1, 1, 255)), true);
	assert.equal(isHard(Uint8Array.of(0, 0, 0, 128)), false);
	const begun = [];
	const create = () => ({
		ready: () => true,
		begin(rgba, w, h) {
			begun.push(rgba);
			return {
				pixels: 1,
				drawn: true,
				step() {},
				result: () => new Uint8Array(w * h * 16).fill(90),
			};
		},
	});
	const { start } = createUpscaler({
		network: { ...anime4k, create },
		clock: { picture: 0 },
		log: assert.fail,
	});
	const art = shape(8, 8, (x, y) => x + y < 8);
	const out = start(art, 8, 8, true)();
	assert.equal(begun.length, 1);
	const cover = smoothEdge(art, 8, 8, 2);
	assert.deepEqual([out[3], out[out.length - 1]], [255, 0]);
	const soft = cover.findIndex((v) => v > 20 && v < 235);
	assert.deepEqual([...out.subarray(soft * 4, soft * 4 + 4)], [90, 90, 90, cover[soft]]);
	start(art, 8, 8)();
	assert.equal(begun.length, 3, "a window's art still goes through it with its opacity");
	art[3] = 100;
	start(art, 8, 8, true)();
	assert.equal(begun.length, 5, "and so does a soft edge");
});
