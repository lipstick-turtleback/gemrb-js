// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Color, Palette, PixelFormat, Region, Sprite2D } from "@gemrb-js/engine";
import { enlarge } from "@gemrb-js/upscalers";
import { createFineFrames } from "../src/drawing/fine-frames.js";
import { createFrameBudget } from "../src/drawing/frame-budget.js";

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
