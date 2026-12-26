// Synthetic pins for Video::BlitGameSpriteWithPalette (palette swap+restore) +
// DrawRect (host delegation) + SpriteScaleDown (averaged downscale), Video.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { Video } from "../src/core/Video/Video.js";

test("BlitGameSpriteWithPalette: draws with that palette, not with a copy, and gives the own one back (PALBORROW-1)", () => {
	const own = new Palette();
	const other = new Palette();
	for (const [start, wanted] of [
		[own, other],
		[own, own],
		[null, other],
	]) {
		const spr = new Sprite2D(
			new Region(0, 0, 1, 1),
			new Uint8Array(1),
			PixelFormat.paletted8Bit(start),
		);
		let seen = null;
		const ctx = {
			blitGameSprite: () => {
				seen = spr.getPalette();
			},
		};
		const blit = () =>
			Video.prototype.blitGameSpriteWithPalette.call(ctx, spr, wanted, { x: 0, y: 0 }, 0);
		blit();
		assert.equal(seen, wanted);
		if (start) assert.equal(spr.getPalette(), start);
		ctx.blitGameSprite = () => {
			throw new Error("no texture");
		};
		assert.throws(blit, /no texture/);
		if (start) assert.equal(spr.getPalette(), start, "also after a failure");
	}
});

test("DrawRect: delegates to host drawRectImp", () => {
	let call = null;
	const video = new Video({
		drawRectImp: (r, c, fill, f) => {
			call = { c, fill };
		},
	});
	video.drawRect({ x: 0, y: 0, w: 1, h: 1 }, 0xff0000, true, 0);
	assert.equal(call.fill, true);
});

test("SpriteScaleDown scales the frame and creates an RGBA sprite with averaged pixels", () => {
	const createSprite = (frame, pixels, format) => new Sprite2D(frame, pixels, format, frame.w * 4);
	const video = new Video({ createSprite });
	const pixels = Uint8Array.of(7, 20, 30, 255, 9, 40, 50, 255, 11, 60, 70, 255, 13, 80, 90, 255);
	const sprite = createSprite(new Region(5, -3, 2, 2), pixels, PixelFormat.rgba32Bit());
	const scaled = video.spriteScaleDown(sprite, 2);
	// Video.cpp:237–238 — `Frame.x` is `int` and `ratio` `unsigned int`, so the
	// division is UNSIGNED: -3 folds to 4294967293 and /2 gives 2147483646. The
	// port reproduced the signed value until r2087 (found-issues UI-INT-11).
	assert.deepEqual(scaled.Frame, new Region(2, 2147483646, 1, 1));
	// Averaging is gamma-correct (Video.cpp:243–265): each channel goes through
	// Gamma22toGamma10, averages, then Gamma10toGamma22 back — not a naive mean.
	const { r, g, b, a } = scaled.getPixel({ x: 0, y: 0 });
	assert.deepEqual([r, g, b, a], [0, 56, 64, 255]);
});

test("SpriteScaleDown quantizes even a uniform color through both gamma tables", () => {
	const createSprite = (frame, pixels, format) => new Sprite2D(frame, pixels, format, frame.w * 4);
	const video = new Video({ createSprite });
	const pixels = new Uint8Array(5 * 5 * 4);
	for (let i = 0; i < pixels.length; i += 4) pixels.set([123, 45, 67, 255], i);
	const sprite = createSprite(new Region(0, 0, 5, 5), pixels, PixelFormat.rgba32Bit());
	const pixel = video.spriteScaleDown(sprite, 5).getPixel({ x: 0, y: 0 });
	assert.deepEqual([pixel.r, pixel.g, pixel.b, pixel.a], [123, 46, 66, 255]);
});
