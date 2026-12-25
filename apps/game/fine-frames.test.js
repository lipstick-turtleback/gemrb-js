// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Color, Palette, PixelFormat, Region, Sprite2D } from "@grb/engine";
import { enlarge } from "./enlarge.js";
import { createFineFrames } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";

const INK = { ".": [0, 0, 0, 0], "#": [200, 40, 30, 255], o: [30, 60, 200, 255] };
const paint = (rows) => Uint8Array.from([...rows.join("")].flatMap((c) => INK[c]));
const pixel = (rgba, w, x, y) => [...rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
/** A square picture of `n`, a quarter turn to the right. */
function turn(rgba, n) {
	const out = new Uint8Array(rgba.length);
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) out.set(pixel(rgba, n, x, y), (x * n + n - 1 - y) * 4);
	return out;
}

test("straight edges and even areas stay exactly as they are", () => {
	const rows = ["......", ".####.", ".####.", ".####.", ".####.", "......"];
	const fine = enlarge(paint(rows), 6, 6);
	for (let y = 0; y < 12; y++)
		for (let x = 0; x < 12; x++) {
			if ((x === 2 || x === 9) && (y === 2 || y === 9)) continue; // its corners are rounded
			assert.deepEqual(pixel(fine, 12, x, y), INK[rows[y >> 1][x >> 1]], `${x},${y}`);
		}
});

test("a staircase becomes a slope, in the figure's colour alone", () => {
	const rows = Array.from({ length: 8 }, (_, y) => "#".repeat(y + 1).padEnd(8, "."));
	const fine = enlarge(paint(rows), 8, 8);
	const partly = [];
	for (let i = 0; i < fine.length; i += 4) {
		const [r, g, b, a] = fine.subarray(i, i + 4);
		if (a) assert.deepEqual([r, g, b], INK["#"].slice(0, 3), "no black from the clear pixels");
		if (a > 0 && a < 255) partly.push(i);
	}
	assert.ok(partly.length >= 6, "the steps are half covered now");
});

test("two pieces of a large creature meet without a gap", () => {
	const rows = ["....", "..##", "####", "####", "####", ".###"];
	const fine = enlarge(paint(rows), 4, 6, true);
	for (let y = 2; y < 12; y++)
		assert.deepEqual(pixel(fine, 8, 7, y), INK["#"], `the right border is whole at ${y}`);
	for (let x = 3; x < 8; x++) assert.equal(pixel(fine, 8, x, 11)[3], 255, `and the lower at ${x}`);
	assert.ok(
		pixel(enlarge(paint(rows), 4, 6), 8, 7, 2)[3] < 255,
		"a whole figure ends at its border",
	);
});

test("shading flows without bands, and stops at an edge", () => {
	const ramp = new Uint8Array(6 * 3 * 4);
	for (let i = 0; i < 18; i++)
		ramp.set(i % 6 < 4 ? [100 + (i % 6) * 8, 100, 100, 255] : INK.o, i * 4);
	const reds = Array.from({ length: 12 }, (_, x) => pixel(enlarge(ramp, 6, 3), 12, x, 3)[0]);
	assert.deepEqual(reds.slice(8), [30, 30, 30, 30], "the other side of the edge is untouched");
	for (let x = 2; x < 7; x++) {
		assert.ok(reds[x] > reds[x - 1], "each pixel goes on from the last");
		assert.ok(reds[x] - reds[x - 1] < 8, "in smaller steps than the original's");
	}
	assert.ok(reds[7] >= 120, "and nothing of the edge's far side gets in");
});

test("every direction follows the same rule", () => {
	const rows = [
		".....oo.",
		"..##ooo.",
		".###oo..",
		".######.",
		"..#oo###",
		"...oo##.",
		"..o.##..",
		"........",
	];
	const picture = paint(rows);
	assert.deepEqual(enlarge(turn(picture, 8), 8, 8), turn(enlarge(picture, 8, 8), 16));
});

test("a small picture after a large one is not disturbed by it", () => {
	const small = paint(["#o", "o#"]);
	const before = enlarge(small, 2, 2);
	enlarge(paint(Array(20).fill("o#".repeat(10))), 20, 20);
	assert.deepEqual(enlarge(small, 2, 2), before);
});

/** While `card.busy`, the graphics card has nothing ready. Each frame takes `clock.step` ms. */
function stage(keptPixels) {
	const palette = new Palette();
	palette.setColor(1, new Color(200, 40, 30, 255));
	const log = [];
	const video = {
		setDensePixels: (pixels, density, dense) => log.push([density, dense.length / pixels.length]),
		createSprite: (frame, pixels, format) =>
			Object.assign(new Sprite2D(frame, pixels, format), { dispose: () => log.push("gone") }),
	};
	const clock = { time: 0, step: 0 };
	const card = { busy: false, begun: 0 };
	const scale = (rgba, w, h) => {
		card.begun++;
		clock.time += clock.step;
		return () => (card.busy ? null : enlarge(rgba, w, h));
	};
	const budget = createFrameBudget(() => clock.time);
	const sprite = () => {
		const format = PixelFormat.paletted8Bit(palette, true, 0);
		return new Sprite2D(new Region(3, 4, 10, 10), new Uint8Array(100).fill(1), format);
	};
	const fine = createFineFrames(video, { keptPixels, scale, budget });
	return { palette, log, clock, card, sprite, fine };
}

test("a frame is enlarged once for each set of colours, in its own place", () => {
	const { palette, log, sprite, fine } = stage(1000);
	const frame = sprite();
	const twin = fine.of(frame, palette);
	assert.deepEqual(log, [[2, 4]]);
	assert.deepEqual({ ...twin.Frame }, { ...frame.Frame });
	assert.deepEqual([...twin.pixels.subarray(0, 4)], [200, 40, 30, 255]);
	assert.equal(fine.of(frame, palette), twin);
	palette.setColor(1, new Color(1, 2, 3, 255));
	const other = fine.of(frame, palette);
	assert.notEqual(other, twin, "a spell or armour changed the colours");
	assert.deepEqual([...other.pixels.subarray(0, 4)], [1, 2, 3, 255]);
});

test("only so many frames are kept, and the one not used for longest goes", () => {
	const { palette, log, sprite, fine } = stage(200);
	const [a, b, c] = [sprite(), sprite(), sprite()];
	const first = fine.of(a, palette);
	fine.of(b, palette);
	fine.of(a, palette);
	fine.of(c, palette);
	assert.equal(fine.size, 200);
	assert.equal(log.at(-1), "gone");
	assert.equal(fine.of(a, palette), first);
});

test("a crowd does not hold up the picture: the rest waits for the next one", () => {
	const { palette, clock, sprite, fine } = stage(1000);
	clock.step = 3;
	clock.time = 100;
	const crowd = [sprite(), sprite(), sprite(), sprite()];
	const made = crowd.filter((frame) => fine.of(frame, palette)).length;
	assert.ok(made > 0 && made < crowd.length, `${made} made at once`);
	clock.step = 0;
	clock.time += 50;
	assert.ok(crowd.every((frame) => fine.of(frame, palette)));
});

test("the game never waits for the graphics card: a frame is drawn as it is until its twin is there", () => {
	const { palette, clock, card, sprite, fine } = stage(1000);
	const frame = sprite();
	card.busy = true;
	for (let i = 0; i < 3; i++, clock.time += 17) assert.equal(fine.of(frame, palette), null);
	assert.equal(card.begun, 1, "asked for once");
	card.busy = false;
	assert.ok(fine.of(frame, palette));
});

test("a coming frame is there when its turn comes, and only spare time is spent on it", () => {
	const { palette, clock, card, sprite, fine } = stage(1000);
	const [next, later, now] = [sprite(), sprite(), sprite()];
	card.busy = true;
	assert.equal(fine.prepare(next, palette), true);
	card.busy = false;
	clock.time += 17;
	assert.ok(fine.of(next, palette));
	assert.equal(card.begun, 1);
	clock.time += 17;
	clock.step = 3;
	assert.equal(fine.prepare(later, palette), true);
	assert.equal(fine.prepare(now, palette), false, "ask again later");
	assert.ok(fine.of(now, palette), "what is shown now goes first");
});
