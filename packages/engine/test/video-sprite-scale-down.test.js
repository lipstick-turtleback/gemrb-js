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
