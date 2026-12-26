// The shadow finder of apps/game/shadow-network.js (rendering.md § Soft shadows).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createFinder, markShadow, readFinder, seen } from "./shadow-network.js";

const NUMBERS = 51_953;
const halves = (values) => new Uint16Array(globalThis.Float16Array.from(values).buffer).buffer;

test("the file says how wide the network is, and a cut one is refused", () => {
	assert.deepEqual(readFinder(new ArrayBuffer(NUMBERS * 2)).widths, [12, 16, 24, 32]);
	assert.throws(() => readFinder(new ArrayBuffer(NUMBERS * 2 - 2)), /cannot have 51952 numbers/);
	const twice = readFinder(new ArrayBuffer(205_857 * 2));
	assert.deepEqual(twice.widths, [24, 32, 48, 64]);
});

test("it sees what is there, dark colors spread out, the light, and how many pixels around are the same", () => {
	const [ink, red] = [
		[0, 0, 0, 255],
		[255, 0, 0, 255],
	];
	const out = seen(Uint8Array.from([...ink, ...ink, ...red, 9, 9, 9, 0]), 4, 1);
	const at = (x) => [...out.subarray(x * 6, x * 6 + 6)].map((v) => Math.round(v * 1000) / 1000);
	assert.deepEqual(at(0), [1, 0, 0, 0, 0, 0.222]);
	assert.deepEqual(at(2), [1, 1, 0, 0, 0.333, 0.111]);
	assert.deepEqual(at(3), [0, 0, 0, 0, 0, 0], "nothing there");
});

test("an answer over a half marks a pixel, and never one that is not there, for any size", () => {
	const numbers = new Float32Array(NUMBERS);
	const rgba = new Uint8Array(13 * 5 * 4).fill(255);
	rgba[7 * 4 + 3] = 0;
	const count = (bias) => {
		numbers[NUMBERS - 1] = bias; // the last number alone decides
		return markShadow(readFinder(halves(numbers)), rgba, 13, 5).reduce((a, b) => a + b);
	};
	assert.equal(count(1), 64);
	assert.equal(count(-1), 0);
});

test("the worker answers once it has the numbers, and says so when it cannot get them", async () => {
	const rgba = new Uint8Array(8 * 8 * 4).fill(255);
	const lines = [];
	const find = createFinder(
		async () => new ArrayBuffer(NUMBERS * 2),
		(line) => lines.push(line),
	);
	const finish = find(rgba, 8, 8);
	assert.equal(finish(), null);
	await new Promise(setImmediate);
	assert.equal(finish().length, 64);
	const broken = createFinder(
		() => Promise.reject(new Error("404")),
		(line) => lines.push(line),
	)(rgba, 8, 8);
	await new Promise(setImmediate);
	assert.equal(broken(), undefined);
	assert.equal(lines.length, 1);
	assert.match(lines[0], /finds shadows cannot run.*404/);
});
