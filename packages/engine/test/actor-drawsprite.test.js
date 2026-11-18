// Synthetic pin for Actor::DrawActorSprite (tint.a 0 -> skip; unlocked palette adds
// COLOR_MOD; per-part blit), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("DrawActorSprite: transparent tint skips; parts blit with COLOR_MOD", () => {
	let n = 0;
	let flags = 0;
	const ctx = {
		getAnims: () => ({ lockPalette: false }),
		svc: () => ({ translucentShadows: 0 }),
		services: {
			blitGameSpriteWithPalette: (s, pal, p, f) => {
				n++;
				flags = f;
			},
		},
	};
	const parts = [{ first: { currentFrame: () => "F" }, second: null }];
	Actor.prototype.drawActorSprite.call(ctx, { x: 0, y: 0 }, 0, parts, { a: 0 });
	assert.equal(n, 0);
	Actor.prototype.drawActorSprite.call(ctx, { x: 0, y: 0 }, 0, parts, { a: 255 });
	assert.equal(n, 1);
	assert.ok(flags & 1, "COLOR_MOD when palette unlocked");
});
