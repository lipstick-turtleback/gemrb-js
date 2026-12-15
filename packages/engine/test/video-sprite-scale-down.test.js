// Video::SpriteScaleDown / SpriteGetPixelSum — Video.cpp:217–241, 243–268.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "../src/core/Region.js";
import { Sprite2D } from "../src/core/Sprite2D.js";
import { PixelFormat } from "../src/core/Video/Pixels.js";
import { Video } from "../src/core/Video/Video.js";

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
