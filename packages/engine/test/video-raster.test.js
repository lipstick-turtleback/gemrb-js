// Synthetic pins for Video::BlitGameSpriteWithPalette (palette swap+restore) +
// DrawRect (host delegation) + SpriteScaleDown (averaged downscale), Video.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "../src/core/Region.js";
import { Sprite2D } from "../src/core/Sprite2D.js";
import { PixelFormat } from "../src/core/Video/Pixels.js";
import { Video } from "../src/core/Video/Video.js";

test("BlitGameSpriteWithPalette: swaps palette then restores", () => {
	let current = "OLD";
	const spr = {
		getPalette: () => current,
		setPalette: (p) => {
			current = p;
		},
	};
	let blitted = null;
	const ctx = {
		blitGameSprite: (s, p, f) => {
			blitted = current;
		},
	};
	Video.prototype.blitGameSpriteWithPalette.call(ctx, spr, "NEW", { x: 0, y: 0 }, 0);
	assert.equal(blitted, "NEW");
	assert.equal(current, "OLD");
});

test("DrawRect: delegates to host drawRectImp", () => {
	let call = null;
	const ctx = {
		services: {
			drawRectImp: (r, c, fill, f) => {
				call = { c, fill };
			},
		},
	};
	Video.prototype.drawRect.call(ctx, { x: 0, y: 0, w: 1, h: 1 }, 0xff0000, true, 0);
	assert.equal(call.fill, true);
});

test("SpriteScaleDown scales the frame and creates an RGBA sprite with averaged pixels", () => {
	const createSprite = (frame, pixels, format) => new Sprite2D(frame, pixels, format, frame.w * 4);
	const video = new Video({ createSprite });
	const pixels = Uint8Array.of(7, 20, 30, 255, 9, 40, 50, 255, 11, 60, 70, 255, 13, 80, 90, 255);
	const sprite = createSprite(new Region(5, -3, 2, 2), pixels, PixelFormat.rgba32Bit());
	const scaled = video.spriteScaleDown(sprite, 2);
	assert.deepEqual(scaled.Frame, new Region(2, -1, 1, 1));
	const { r, g, b, a } = scaled.getPixel({ x: 0, y: 0 });
	assert.deepEqual([r, g, b, a], [10, 50, 60, 255]);
});
