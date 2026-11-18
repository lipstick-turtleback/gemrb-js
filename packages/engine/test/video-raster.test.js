// Synthetic pins for Video::BlitGameSpriteWithPalette (palette swap+restore) +
// DrawRect (host delegation) + SpriteScaleDown (nearest-neighbor downscale), Video.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "../src/core/Region.js";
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

test("SpriteScaleDown: halves dimensions", () => {
	const sprite = {
		Frame: new Region(0, 0, 4, 4),
		pixels: new Uint32Array(16).fill(7),
	};
	const out = Video.prototype.spriteScaleDown.call(
		{
			services: { createSprite: (fr, px) => ({ Frame: fr, pixels: px }) },
			spriteGetPixelSum: () => ({ r: 7, g: 0, b: 0, a: 255 }),
		},
		sprite,
		2,
	);
	assert.equal(out.Frame.w, 2);
	assert.equal(out.Frame.h, 2);
});
