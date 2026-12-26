// Video::SpriteScaleDown / SpriteGetPixelSum — Video.cpp:217–241, 243–268.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { pixelsOf, Video } from "../src/core/Video/Video.js";

function makeVideo() {
	const fmt = PixelFormat.rgba32Bit();
	return new Video({
		createSprite: (rgn, pixels) => new Sprite2D(rgn, pixels, fmt, rgn.w * 4),
	});
}

function makeSprite(w, h, fill) {
	const fmt = PixelFormat.rgba32Bit();
	const pixels = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) {
		pixels[i * 4] = fill.r;
		pixels[i * 4 + 1] = fill.g;
		pixels[i * 4 + 2] = fill.b;
		pixels[i * 4 + 3] = fill.a;
	}
	return new Sprite2D(new Region(40, 30, w, h), pixels, fmt, w * 4);
}

test("SpriteGetPixelSum averages the ratio×ratio block in gamma-10 (:243–268)", () => {
	const video = makeVideo();
	// Uniform block: gamma-22 → gamma-10 → gamma-22 round trip through the tables
	const fill = { r: 120, g: 60, b: 200, a: 255 };
	const spr = makeSprite(4, 4, fill);
	const sum = video.spriteGetPixelSum(spr, 0, 0, 2);
	for (const [v, g22, g10] of [
		[sum.r, video.Gamma22toGamma10[fill.r], video.Gamma10toGamma22],
		[sum.g, video.Gamma22toGamma10[fill.g], video.Gamma10toGamma22],
		[sum.b, video.Gamma22toGamma10[fill.b], video.Gamma10toGamma22],
		[sum.a, video.Gamma22toGamma10[fill.a], video.Gamma10toGamma22],
	]) {
		assert.equal(v, g10[g22]);
	}
});

test("UI-INT-11: a negative frame offset divides UNSIGNED (:236–237, rule 11)", () => {
	// `small->Frame.x = sprite->Frame.x / ratio;` is an `int / unsigned int`
	// division, so C++ folds a negative origin to a huge positive and the scaled
	// picture is drawn off-screen. Unreachable on shipped data (portrait and icon
	// frame origins are 0), reproduced faithfully rather than "fixed".
	const video = makeVideo();
	const spr = makeSprite(4, 4, { r: 1, g: 2, b: 3, a: 255 });
	spr.Frame.x = -3;
	spr.Frame.y = -3;
	const small = video.spriteScaleDown(spr, 2);
	assert.ok(small);
	assert.equal(small.Frame.x, Math.trunc((-3 >>> 0) / 2) | 0, "(-3 >>> 0) / 2 folded");
	assert.equal(small.Frame.y, small.Frame.x);
	assert.ok(small.Frame.x > 0, "the fold makes it positive, as upstream does");
});

test("SpriteScaleDown halves the frame and re-anchors it (:219–240)", () => {
	const video = makeVideo();
	const spr = makeSprite(4, 4, { r: 120, g: 60, b: 200, a: 255 });
	const small = video.spriteScaleDown(spr, 2);
	assert.ok(small);
	assert.equal(small.Frame.w, 2, "w / ratio (:221)");
	assert.equal(small.Frame.h, 2, "h / ratio (:222)");
	assert.equal(small.Frame.x, 20, "frame x / ratio (:237)");
	assert.equal(small.Frame.y, 15, "frame y / ratio (:238)");
	// little-endian packing: R in the low byte (:230, fmt :234)
	const px = small.getPixel(new Point(0, 0));
	assert.equal(px.r, video.Gamma10toGamma22[video.Gamma22toGamma10[120]]);
	assert.equal(px.g, video.Gamma10toGamma22[video.Gamma22toGamma10[60]]);
});

test("Invalid ratio is refused with a logged error, never divided (:246 assert)", () => {
	const video = makeVideo();
	const spr = makeSprite(4, 4, { r: 1, g: 2, b: 3, a: 4 });
	assert.equal(video.spriteScaleDown(spr, 0), null);
	assert.equal(video.spriteScaleDown(spr, 1.5), null);
});

test("SpriteScaleDown excludes the palette key from edge colors (ICON-SCALE-1)", () => {
	const video = makeVideo();
	const palette = {
		getColorAt: (i) => (i === 0 ? { r: 0, g: 255, b: 0, a: 255 } : { r: 255, g: 0, b: 0, a: 255 }),
	};
	const sprite = new Sprite2D(
		new Region(0, 0, 4, 2),
		Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0),
		PixelFormat.paletted8Bit(palette, true, 0),
		4,
	);
	const small = video.spriteScaleDown(sprite, 2);
	assert.deepEqual([...small.pixels], [255, 0, 0, 135, 0, 0, 0, 0]);
});

test("SpriteScaleDown weights linear RGB by partial coverage and preserves GemRB alpha", () => {
	const video = makeVideo();
	const sprite = makeSprite(2, 2, { r: 255, g: 0, b: 0, a: 255 });
	sprite.pixels.set([0, 0, 255, 85, 0, 0, 255, 85], 8);
	const { r, g, b, a } = video.spriteGetPixelSum(sprite, 0, 0, 2);
	const gamma = video.Gamma10toGamma22;
	assert.deepEqual(
		[r, g, b, a],
		[gamma[191], 0, gamma[63], gamma[Math.floor((255 + video.Gamma22toGamma10[85]) / 2)]],
	);
});

// ---- SpriteFit: the port's smooth scaler (ICONHALF-1) ------------------------------------

test("SpriteFit shrinks by any ratio, both sides inside the room, proportions kept (ICONHALF-1)", () => {
	const video = makeVideo();
	const fist = makeSprite(58, 51, { r: 120, g: 60, b: 200, a: 255 });
	const small = video.spriteFit(fist, 49, 49);
	assert.deepEqual([small.Frame.w, small.Frame.h], [49, 43], "not the 29x25 of a whole ratio");
	const { r, g, b, a } = small.getPixel(new Point(24, 20));
	const same = (v) => video.Gamma10toGamma22[video.Gamma22toGamma10[v]];
	assert.deepEqual([r, g, b, a], [same(120), same(60), same(200), 255], "one colour stays one");

	const tall = video.spriteFit(makeSprite(20, 60, { r: 1, g: 2, b: 3, a: 255 }), 47, 47);
	assert.deepEqual([tall.Frame.w, tall.Frame.h], [16, 47], "the height decides here");
});

test("SpriteFit leaves a sprite that fits alone and repeats no work (ICONHALF-1)", () => {
	const video = makeVideo();
	const potion = makeSprite(32, 32, { r: 9, g: 9, b: 9, a: 255 });
	assert.equal(video.spriteFit(potion, 49, 49), potion);
	assert.equal(video.spriteFit(potion, 0, 49), potion, "no room: refused with a log line");
	const wide = makeSprite(60, 10, { r: 9, g: 9, b: 9, a: 255 });
	assert.equal(video.spriteFit(wide, 49), video.spriteFit(wide, 49), "kept with the sprite");
	assert.equal(video.spriteFit(wide, 30).Frame.w, 30, "another size is made anew");
});

test("SpriteFit weights colour by opacity and halves an edge that is half covered", () => {
	const video = makeVideo();
	// 3 pixels into 2: each new one is one old pixel and half of the middle one.
	const sprite = makeSprite(3, 2, { r: 255, g: 0, b: 0, a: 255 });
	for (const row of [0, 1]) sprite.pixels.set([0, 255, 0, 0], (row * 3 + 1) * 4);
	const small = video.spriteFit(sprite, 2);
	assert.deepEqual([small.Frame.w, small.Frame.h], [2, 1]);
	for (const x of [0, 1]) {
		const { r, g, b, a } = small.getPixel(new Point(x, 0));
		assert.deepEqual([r, g, b, a], [255, 0, 0, 170], "clear green adds no colour, only air");
	}
});

test("a picture read as a whole is what getPixel gives one by one, turned over or not", () => {
	const palette = new Palette();
	for (let i = 0; i < 256; i++) palette.rgba.set([i, 255 - i, i ^ 90, i % 7 ? 255 : 40], i * 4);
	const [w, h] = [7, 5];
	const indexed = () =>
		new Sprite2D(
			new Region(3, 2, w, h),
			Uint8Array.from({ length: w * h }, (_, i) => (i * 37) & 255),
			PixelFormat.paletted8Bit(palette, true, 0),
			w,
		);
	const wide = makeSprite(w, h, { r: 9, g: 8, b: 7, a: 200 });
	wide.pixels.forEach((_, i) => {
		wide.pixels[i] = (i * 13) & 255;
	});
	for (const flags of [
		0,
		BlitFlags.MIRRORX,
		BlitFlags.MIRRORY,
		BlitFlags.MIRRORX | BlitFlags.MIRRORY,
	])
		for (const sprite of [indexed(), wide]) {
			sprite.renderFlags = flags;
			const one = [];
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					const c = sprite.getPixel(new Point(x, y));
					one.push(c.r, c.g, c.b, c.a);
				}
			assert.deepEqual([...pixelsOf(sprite)], one, String(flags));
		}
	assert.equal(new Set(pixelsOf(indexed())).size > 20, true, "the picture is not empty");
});
