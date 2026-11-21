// Synthetic pins for Projectile::GetPaletteCopy (pal passthrough / first-frame palette)
// + GetSmokeAnim (avatar subtype-mask match), Projectile.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Projectile } from "../src/core/Projectile.js";

test("GetPaletteCopy: passthrough / first frame / null", () => {
	assert.equal(Projectile.prototype.getPaletteCopy.call({}, [], "PAL"), "PAL");
	// :169 MakeHolder<Palette>(*spr->GetPalette()) — a copy, not the frame's own palette
	const own = { copy: () => "P0 copy" };
	const anims = [{ getFrame: () => ({ getPalette: () => own }) }];
	assert.equal(Projectile.prototype.getPaletteCopy.call({}, anims, null), "P0 copy");
	assert.equal(Projectile.prototype.getPaletteCopy.call({}, [], null), null);
});

test("GetSmokeAnim: masks subtype, matches avatar prefix", () => {
	const ctx = {
		SmokeAnimID: 0x1234,
		services: {
			getAvatarsCount: () => 2,
			getAvatarStruct: (i) => (i === 1 ? { AnimID: 0x1230, Prefixes: ["SMK"] } : { AnimID: 0 }),
		},
	};
	Projectile.prototype.getSmokeAnim.call(ctx);
	assert.equal(ctx.smokebam, "SMK");
});
