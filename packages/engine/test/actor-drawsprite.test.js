// Synthetic pin for Actor::DrawActorSprite (tint.a 0 -> skip; unlocked palette adds
// COLOR_MOD; per-part blit), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { Actor, CFGCache } from "../src/core/Scriptable/Actor.js";

test("DrawActorSprite: transparent tint skips; parts blit with COLOR_MOD", () => {
	let n = 0;
	let flags = 0;
	const ctx = {
		getAnims: () => ({ lockPalette: false }),
		services: {
			videoDriver: {
				blitGameSpriteWithPalette: (s, pal, p, f) => {
					n++;
					flags = f;
				},
			},
		},
	};
	const parts = [{ first: { currentFrame: () => "F" }, second: null }];
	Actor.prototype.drawActorSprite.call(ctx, { x: 0, y: 0 }, 0, parts, { a: 0 });
	assert.equal(n, 0);
	Actor.prototype.drawActorSprite.call(ctx, { x: 0, y: 0 }, 0, parts, { a: 255 });
	assert.equal(n, 1);
	assert.ok(flags & BlitFlags.COLOR_MOD, "COLOR_MOD when palette unlocked (Actor.cpp:8330–8336)");
	assert.equal(flags & BlitFlags.HALFTRANS, 0, "an opaque tint adds no transparency");
	Actor.prototype.drawActorSprite.call(ctx, { x: 0, y: 0 }, 0, parts, { a: 128 });
	assert.ok(flags & BlitFlags.ALPHA_MOD, "ALPHA_MOD for a translucent tint");
	assert.equal(flags & BlitFlags.HALFTRANS, 0, "ALPHA_MOD is not HALFTRANS");
});

test("SHADOW-1: the option decides how solid a creature's shadow is", () => {
	const saved = CFGCache.translucentShadows;
	const asked = [];
	const ctx = {
		getAnims: () => ({ lockPalette: false }),
		services: { videoDriver: { blitGameSpriteWithPalette() {} } },
	};
	const palette = { translucentShadowColor: (on) => asked.push(on) };
	const parts = [{ first: { currentFrame: () => "F" }, second: palette }];
	try {
		for (const option of [1, 0]) {
			CFGCache.translucentShadows = option;
			Actor.prototype.drawActorSprite.call(ctx, { x: 0, y: 0 }, 0, parts, { a: 255 });
		}
	} finally {
		CFGCache.translucentShadows = saved;
	}
	assert.deepEqual(asked, [1, 0]);
});
