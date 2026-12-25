// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createDoubler, REACH, spread } from "./doubler.js";
import { enlarge } from "./enlarge.js";
import { createNeuralScale, recolour } from "./neural-frames.js";

const RED = [200, 40, 30, 255];
/** The enlarged width of 3 pixels with their ground. */
const WIDE = 2 * (3 + 2 * REACH);
/** One red pixel in the middle of 3 by 3. */
const dot = () => {
	const rgba = new Uint8Array(36);
	rgba.set(RED, 16);
	return rgba;
};

test("the ground around a figure has the figure's colours, not black", () => {
	const { pixels, w, h } = spread(dot(), 3, 3);
	assert.deepEqual([w, h], [3 + 2 * REACH, 3 + 2 * REACH]);
	const at = (x, y) => [...pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
	const dotAt = REACH + 1;
	for (const [x, y] of [
		[dotAt, dotAt],
		[dotAt - 1, dotAt],
		[1, dotAt],
		[dotAt + 4, dotAt + 4],
		[dotAt, 1],
	])
		assert.deepEqual(at(x, y), RED);
	assert.deepEqual(at(0, dotAt), [0, 0, 0, 255], "as far as the shader looks, and no further");
});

test("two colours meet halfway instead of one running over the other", () => {
	const rgba = new Uint8Array(3 * 4);
	rgba.set([200, 0, 0, 255], 0);
	rgba.set([0, 0, 100, 255], 8);
	const { pixels, w } = spread(rgba, 3, 1);
	assert.deepEqual(
		[...pixels.subarray((REACH * w + REACH + 1) * 4, (REACH * w + REACH + 1) * 4 + 4)],
		[100, 0, 50, 255],
	);
});

test("colours come from the shader, the outline stays", () => {
	const fine = enlarge(dot(), 3, 3);
	const outline = [...fine].filter((_, i) => i % 4 === 3);
	const colours = new Uint8Array(WIDE * WIDE * 4);
	for (let i = 0; i < colours.length; i += 4)
		colours.set([(i / 4) % WIDE, Math.floor(i / 4 / WIDE), 7, 255], i);
	recolour(fine, 3, 3, colours);
	assert.deepEqual(
		[...fine].filter((_, i) => i % 4 === 3),
		outline,
	);
	assert.deepEqual(
		[...fine.subarray((2 * 6 + 2) * 4, (2 * 6 + 2) * 4 + 3)],
		[2 * REACH + 2, 2 * REACH + 2, 7],
		"its own place",
	);
	assert.deepEqual([...fine.subarray(0, 4)], [0, 0, 0, 0], "clear pixels stay clear");
});

const clock = { picture: 0 };
/** Nothing from an earlier visit; what is made now is counted. */
let written = 0;
const empty = () => ({
	list: async () => [],
	read: async () => undefined,
	change: async () => {
		written++;
	},
});
/** Ask until there is an answer; the list of kept frames is read first. */
const wait = async (finish) => {
	let out = finish();
	// bound: the list is there after a few turns
	for (let i = 0; i < 100 && out === null; i++) {
		await new Promise((done) => setTimeout(done, 1));
		out = finish();
	}
	return out;
};
/** A runner that is done with every step at once and gives `result()`. */
const runner = (result) => () => ({
	ready: () => true,
	begin: () => ({ pixels: 1, drawn: true, step() {}, result }),
});

test("without a working network the frames are still enlarged, and it is said once", async () => {
	const said = [];
	let tries = 0;
	const lost = runner(() => {
		throw new Error("the context was lost");
	});
	const create = () => {
		tries++;
		return lost();
	};
	const double = createDoubler((message) => said.push(message), clock, { create });
	const scale = createNeuralScale(assert.fail, double, empty);
	const plain = enlarge(dot(), 3, 3);
	assert.deepEqual(await wait(scale(dot(), 3, 3)), plain, "lost while it was at work");
	assert.deepEqual(await wait(scale(dot(), 3, 3)), plain);
	assert.equal(written, 0, "the plain ones are not kept: the network may run next time");
	assert.equal(tries, 1);
	assert.deepEqual(said, ["the context was lost"]);
});

test("a frame is asked for again until the network has it, and then kept", async () => {
	let ready = null;
	const double = createDoubler(assert.fail, clock, { create: runner(() => ready) });
	const scale = createNeuralScale(assert.fail, double, empty);
	const finish = scale(dot(), 3, 3);
	assert.equal(await wait(finish), null);
	ready = new Uint8Array(WIDE * WIDE * 4).fill(9);
	assert.deepEqual([...finish().subarray((2 * 6 + 2) * 4, (2 * 6 + 2) * 4 + 3)], [9, 9, 9]);
	// bound: written after a few turns
	for (let i = 0; i < 100 && !written; i++) await new Promise((done) => setTimeout(done, 1));
	assert.equal(written, 1);
});
