// Synthetic pins for FogRenderer::LoadFogSprites (fogowar edge/corner frame mapping) +
// DrawFogCellBAM (blit with direction flags), FogRenderer.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { FogDirection, FogRenderer } from "../src/core/FogRenderer.js";

test("LoadFogSprites: N/W/NW frames, S/E/SW mirrored", () => {
	const requests = [];
	const ctx = {
		services: {
			getFactoryResource: (...args) => {
				requests.push(args);
				return args[0] === "fogowar" && args[1] === SClassID.IE_BAM_CLASS_ID
					? { getFrame: (c) => `f${c}` }
					: null;
			},
		},
	};
	const s = FogRenderer.prototype.loadFogSprites.call(ctx);
	// GetFactoryResourceAs("fogowar", IE_BAM_CLASS_ID = 0x3E8, silent) (FogRenderer.cpp:19)
	assert.deepEqual(requests, [["fogowar", 0x3e8, true]]);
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
