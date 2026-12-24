// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { spread } from "./doubler.js";
import { enlarge } from "./fine-frames.js";
import { createNeuralScale, recolour } from "./neural-frames.js";

const RED = [200, 40, 30, 255];
/** One red pixel in the middle of 3 by 3. */
const dot = () => {
	const rgba = new Uint8Array(36);
	rgba.set(RED, 16);
	return rgba;
};

test("the ground around a figure has the figure's colours, not black", () => {
	const { pixels, w, h } = spread(dot(), 3, 3);
	assert.deepEqual([w, h], [13, 13]);
	const at = (x, y) => [...pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
	for (const [x, y] of [
		[5, 5],
		[4, 5],
		[1, 5],
		[9, 9],
		[5, 1],
	])
		assert.deepEqual(at(x, y), RED);
	assert.deepEqual(at(0, 5), [0, 0, 0, 255], "as far as the shader looks, and no further");
});

test("two colours meet halfway instead of one running over the other", () => {
	const rgba = new Uint8Array(3 * 4);
	rgba.set([200, 0, 0, 255], 0);
	rgba.set([0, 0, 100, 255], 8);
	const { pixels, w } = spread(rgba, 3, 1);
	assert.deepEqual([...pixels.subarray((5 * w + 6) * 4, (5 * w + 6) * 4 + 4)], [100, 0, 50, 255]);
});

test("colours come from the shader, the outline stays", () => {
	const fine = enlarge(dot(), 3, 3);
	const outline = [...fine].filter((_, i) => i % 4 === 3);
	const colours = new Uint8Array(26 * 26 * 4);
	for (let i = 0; i < colours.length; i += 4)
		colours.set([(i / 4) % 26, Math.floor(i / 104), 7, 255], i);
	recolour(fine, 3, 3, colours);
	assert.deepEqual(
		[...fine].filter((_, i) => i % 4 === 3),
		outline,
	);
	assert.deepEqual(
		[...fine.subarray((2 * 6 + 2) * 4, (2 * 6 + 2) * 4 + 3)],
		[12, 12, 7],
		"its own place",
	);
	assert.deepEqual([...fine.subarray(0, 4)], [0, 0, 0, 0], "clear pixels stay clear");
});

const clock = { picture: 0 };
/** A runner that is done with every step at once and gives `result()`. */
const runner = (result) => () => ({ begin: () => ({ pixels: 1, drawn: true, step() {}, result }) });

test("without a working network the frames are still enlarged, and it is said once", () => {
	const said = [];
	let tries = 0;
	const lost = runner(() => {
		throw new Error("the context was lost");
	});
	const scale = createNeuralScale(
		(message) => said.push(message),
		clock,
		() => {
			tries++;
			return lost();
		},
	);
	const plain = enlarge(dot(), 3, 3);
	assert.deepEqual(scale(dot(), 3, 3)(), plain, "lost while it was at work");
	assert.deepEqual(scale(dot(), 3, 3)(), plain);
	assert.equal(tries, 1);
	assert.deepEqual(said, [
		"creature frames are enlarged without the network: the context was lost",
	]);
});

test("a frame is asked for again until the network has it", () => {
	let ready = null;
	const scale = createNeuralScale(
		assert.fail,
		clock,
		runner(() => ready),
	);
	const finish = scale(dot(), 3, 3);
	assert.equal(finish(), null);
	ready = new Uint8Array(26 * 26 * 4).fill(9);
	assert.deepEqual([...finish().subarray((2 * 6 + 2) * 4, (2 * 6 + 2) * 4 + 3)], [9, 9, 9]);
});
