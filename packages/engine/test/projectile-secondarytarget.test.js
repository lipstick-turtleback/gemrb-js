// Synthetic pin for Projectile::SecondaryTarget (Projectile.cpp): default affected-target
// count is 1 when no DiceCount; radius = ExplosionRadius/16.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Projectile } from "../src/core/Projectile.js";

test("SecondaryTarget: default target count 1, no actors -> no crash", () => {
	const ctx = {
		Extension: {
			APFlags: 0,
			AFlags: 0,
			DiceCount: 0,
			DiceSize: 0,
			ExplosionRadius: 48,
			TriggerRadius: 0,
		},
		ExtFlags: 0,
		Pos: { x: 0, y: 0 },
		Caster: 0,
		Orientation: 0,
		area: { getScriptableByGlobalID: () => null, getAllActorsInRadius: () => [] },
		services: { getGame: () => ({ gameTime: 0 }) },
		calculateTargetFlag: () => 0,
	};
	Projectile.prototype.secondaryTarget.call(ctx);
	assert.equal(ctx.extensionTargetCount, 1);
});

test("SecondaryTarget: DiceCount rolls the affected-target count", () => {
	const ctx = {
		Extension: {
			APFlags: 0,
			AFlags: 0,
			DiceCount: 2,
			DiceSize: 4,
			ExplosionRadius: 48,
			TriggerRadius: 0,
		},
		ExtFlags: 0,
		Pos: { x: 0, y: 0 },
		Caster: 0,
		Orientation: 0,
		area: { getScriptableByGlobalID: () => null, getAllActorsInRadius: () => [] },
		services: { getGame: () => ({ gameTime: 0 }), roll: (d, s) => d * s },
		calculateTargetFlag: () => 0,
	};
	Projectile.prototype.secondaryTarget.call(ctx);
	assert.equal(ctx.extensionTargetCount, 8);
});
