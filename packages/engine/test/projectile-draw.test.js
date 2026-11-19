// Synthetic pins for Projectile::Draw (8bpp palette + COLOR_MOD->ALPHA_MOD + BLENDED) +
// DrawChildren (delegate to child.drawTravel), Projectile.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Projectile } from "../src/core/Projectile.js";
import { BlitFlags } from "../src/core/Sprite2D.js";

test("Draw: 8bpp uses palette; COLOR_MOD adds ALPHA_MOD; always BLENDED", () => {
	let blit = null;
	const ctx = {
		palette: "PAL",
		services: {
			videoDriver: {
				blitGameSpriteWithPalette: (s, pal, p, f) => {
					blit = { pal, f };
				},
			},
		},
	};
	Projectile.prototype.draw.call(
		ctx,
		{ format: { Bpp: 1 } }, // spr->Format().Bpp
		{ x: 0, y: 0 },
		BlitFlags.COLOR_MOD,
	);
	assert.equal(blit.pal, "PAL");
	assert.ok(blit.f & BlitFlags.ALPHA_MOD);
	assert.ok(blit.f & BlitFlags.BLENDED);
});

test("DrawChildren: each child drawTravel", () => {
	let n = 0;
	const ctx = { children: [{ drawTravel: () => n++ }, { drawTravel: () => n++ }] };
	Projectile.prototype.drawChildren.call(ctx, {}, 0);
	assert.equal(n, 2);
});
