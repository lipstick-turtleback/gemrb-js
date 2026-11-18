// Synthetic pins for FogRenderer::LoadFogSprites (fogowar edge/corner frame mapping) +
// DrawFogCellBAM (blit with direction flags), FogRenderer.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { FogDirection, FogRenderer } from "../src/core/FogRenderer.js";

test("LoadFogSprites: N/W/NW frames, S/E/SW mirrored", () => {
	const ctx = { services: { getFactoryResource: () => ({ getFrame: (c) => `f${c}` }) } };
	const s = FogRenderer.prototype.loadFogSprites.call(ctx);
	assert.equal(s[FogDirection.N], "f0");
	assert.equal(s[FogDirection.W], "f1");
	assert.equal(s[FogDirection.NW], "f2");
	assert.equal(s[FogDirection.S], s[FogDirection.N]);
	assert.equal(s[FogDirection.E], s[FogDirection.W]);
});

test("DrawFogCellBAM: blits direction sprite with BAM flags", () => {
	let blit = null;
	const ctx = {
		fogSprites: { [FogDirection.N]: "spr" },
		services: {
			blitGameSprite: (s, p, f) => {
				blit = { s, f };
			},
		},
	};
	FogRenderer.prototype.drawFogCellBAM.call(ctx, { x: 0, y: 0 }, FogDirection.N, 0);
	assert.equal(blit.s, "spr");
	assert.equal(blit.f, 0 | 0, "N edge has no mirror flags");
});
