// Synthetic pin for Projectile::CreateCompositeAnimation (cycle+seq, frame 0 unless
// random, gameAnimation flag), Projectile.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Projectile } from "../src/core/Projectile.js";

test("CreateCompositeAnimation: cycles from seq, frame 0, gameAnimation", () => {
	const mk = () => ({
		frame: null,
		gameAnimation: false,
		setFrame(f) {
			this.frame = f;
		},
	});
	const cycles = [mk(), mk(), mk()];
	const af = { getCycle: (c) => cycles[c] };
	const ctx = { Aim: 2, ExtFlags: 0 };
	const anims = Projectile.prototype.createCompositeAnimation.call(ctx, af, 1);
	assert.equal(anims[0], cycles[1]);
	assert.equal(anims[0].frame, 0);
	assert.equal(anims[0].gameAnimation, true);
	assert.equal(anims[1], cycles[2]);
});
