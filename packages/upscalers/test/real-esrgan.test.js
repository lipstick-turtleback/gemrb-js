// The larger network: its numbers, its shader, and many pictures drawn as one.
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createUpscaler, realEsrgan } from "@gemrb-js/upscalers";
import { fromHalf } from "@gemrb-js/upscalers/half-float";
import { layerSource, layersOf } from "../src/real-esrgan.js";
import { createSheet, gatherOnSheets } from "../src/sheets.js";
import { readOnnx } from "../tools/pack-network.mjs";

const FILE = new URL("../networks/real-esrgan-general-x4v3.bin", import.meta.url);

test("half floats are read by hand", () => {
	const half = Uint16Array.of(0x3c00, 0xc000, 0x3555, 1, 0x0400, 0, 0x7bff);
	const values = Array.from(half, fromHalf);
	assert.deepEqual(values, [1, -2, 0.333251953125, 2 ** -24, 2 ** -14, 0, 65504]);
});

test("each number of the network's file has its place in the shader", () => {
	const bytes = readFileSync(FILE);
	const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
	const layers = layersOf(file);
	assert.equal(layers.length, 34);
	assert.deepEqual([layers[0].length, layers[1].length, layers[33].length], [16, 16, 12]);
	assert.deepEqual([layers[0][0].length, layers[1][0].length], [8 + 9 * 16, 8 + 9 * 16 * 16]);
	const raw = Array.from(new Uint16Array(file), fromHalf);
	const at = (index) => Math.fround(raw[index]);
	// of the first layer: out 6, in 2, pixel 7, then the bias and the slope of out 6
	assert.equal(layers[0][1][8 + (7 * 4 + 2) * 4 + 2], at((6 * 3 + 2) * 9 + 7));
	assert.equal(layers[0][1][2], at(64 * 3 * 9 + 6));
	assert.equal(layers[0][1][4 + 2], at(64 * 3 * 9 + 64 + 6));
	// of the second: out 5, in 63, pixel 8
	const second = 64 * 3 * 9 + 128;
	assert.equal(
		layers[1][1][8 + ((8 * 16 + 15) * 4 + 3) * 4 + 1],
		at(second + (5 * 64 + 63) * 9 + 8),
	);
	assert.deepEqual([...layers[33][0].subarray(4, 8)], [1, 1, 1, 1], "the last layer has no slope");
	assert.throws(() => layersOf(file.slice(2)), /numbers, not/);
});

test("the shader looks no further than its own picture", () => {
	for (const first of [true, false]) {
		assert.match(layerSource(first), /clamp\(.*bounds\.xy, bounds\.zw\)/);
		assert.match(layerSource(first), new RegExp(`mat4 m\\[${first ? 9 : 144}\\]`));
	}
});

test("pictures lie side by side on a sheet and never over each other", () => {
	const sheet = createSheet(100, 6000);
	const sizes = [
		[40, 30],
		[40, 50],
		[40, 20],
		[90, 10],
		[10, 10],
	];
	const places = sizes.map(([w, h]) => sheet.add(w, h));
	assert.ok(places.every(Boolean));
	for (const [i, a] of places.entries())
		for (const b of places.slice(i + 1))
			assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
	assert.deepEqual([sheet.w, sheet.h], [100, 80]);
	assert.equal(sheet.add(101, 1), null, "too wide for this one");
	assert.equal(sheet.add(60, 40), null, "too many pixels");
	const alone = createSheet(100, 6000);
	assert.ok(alone.add(300, 300), "a large picture gets a sheet of its own");
	assert.equal(alone.add(1, 1), null);
});

/** A runner that takes two steps and gives each pixel of a sheet its red, sixteen times. */
function runner() {
	const begun = [];
	return {
		begun,
		begin(pictures, w, h) {
			begun.push(pictures.length);
			const sheet = new Uint8Array(w * h * 64);
			for (const { rgba, x, y, w: wide, h: high } of pictures)
				for (let row = 0; row < high * 4; row++)
					for (let i = 0; i < wide * 4; i++)
						sheet[((y * 4 + row) * w * 4 + x * 4 + i) * 4] =
							rgba[((row >> 2) * wide + (i >> 2)) * 4];
			let left = 2;
			return {
				get drawn() {
					return left === 0;
				},
				step: () => left--,
				result: () => sheet,
			};
		},
	};
}

test("small pictures wait a moment and are drawn as one, and each gets its own part", async () => {
	const made = runner();
	let clock = 0;
	const sheets = gatherOnSheets(
		async () => made,
		4,
		() => clock,
	);
	assert.equal(sheets.ready(), false, "its numbers are on their way");
	await new Promise((done) => setTimeout(done));
	assert.equal(sheets.ready(), true);
	const red = (w, h, from) =>
		Uint8Array.from({ length: w * h * 4 }, (_, i) => (i % 4 ? 0 : from + (i >> 2)));
	const jobs = [sheets.begin(red(3, 2, 10), 3, 2), sheets.begin(red(2, 4, 50), 2, 4)];
	assert.equal(jobs[0].waiting, true);
	clock = 9;
	assert.equal(jobs[0].waiting, false);
	jobs[0].step();
	const later = sheets.begin(red(1, 1, 90), 1, 1);
	clock = 99;
	assert.equal(later.waiting, true, "one sheet at a time");
	jobs[1].step();
	assert.deepEqual(
		jobs.map(({ drawn }) => drawn),
		[true, true],
		"steps are shared",
	);
	const [a, b] = jobs.map((job) => job.result());
	assert.deepEqual([a.length, b.length], [3 * 2 * 64, 2 * 4 * 64]);
	const pixel = (out, w, x, y) => out[(y * w * 4 + x) * 4];
	assert.deepEqual([pixel(a, 3, 0, 0), pixel(a, 3, 11, 7)], [10, 15]);
	assert.deepEqual([pixel(b, 2, 4, 3), pixel(b, 2, 7, 15)], [51, 57]);
	assert.equal(later.waiting, false);
	assert.deepEqual(made.begun, [2]);
});

test("numbers that do not come are said, not waited for", async () => {
	const sheets = realEsrgan({ load: () => Promise.reject(new Error("404")) }).create();
	await new Promise((done) => setTimeout(done));
	assert.throws(() => sheets.ready(), /404/);
});

test("the packing tool reads the numbers and the steps of an ONNX file", () => {
	const field = (number, value) =>
		typeof value === "number" ? [number * 8, value] : [number * 8 + 2, value.length, ...value];
	const name = (text) => [...new TextEncoder().encode(text)];
	const data = [...new Uint8Array(Float32Array.of(1.5, -2).buffer)];
	const tensor = [
		...field(1, 2),
		...field(1, 1),
		...field(2, 1),
		...field(8, name("w")),
		...field(9, data),
	];
	const node = [...field(1, name("x")), ...field(1, name("w")), ...field(4, name("Conv"))];
	const file = Uint8Array.from([
		...field(1, 8),
		...field(7, [...field(1, node), ...field(5, tensor)]),
	]);
	const { tensors, nodes } = readOnnx(file);
	assert.deepEqual(nodes, [{ inputs: ["x", "w"], type: "Conv" }]);
	const { dims, type, data: read } = tensors.get("w");
	assert.deepEqual([dims, type, [...read]], [[2, 1], 1, data]);
	assert.throws(() => readOnnx(Uint8Array.of(0xff)), /middle of a number/);
});

test("a picture with its colors on one sheet and its opacity on the next is finished", async () => {
	const made = runner();
	const sheets = gatherOnSheets(async () => made, 4);
	await new Promise((done) => setTimeout(done));
	const clock = { picture: 0 };
	const { start } = createUpscaler({
		network: { create: () => sheets, reach: 1, times: 4, pixels: 1e6 },
		clock,
		log: assert.fail,
	});
	const [w, h] = [400, 300]; // more than a sheet takes
	const art = new Uint8Array(w * h * 4).fill(100);
	const finish = start(art, w, h);
	let out = null;
	for (; clock.picture < 200 && !out; clock.picture++) {
		out = finish();
		await new Promise((done) => setTimeout(done, 1));
	}
	assert.equal(out?.length, w * h * 64);
	assert.deepEqual(made.begun, [1, 1]);
});
