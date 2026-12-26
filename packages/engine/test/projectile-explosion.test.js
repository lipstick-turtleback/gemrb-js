// Synthetic pin for Projectile::SpawnChildren (Projectile.cpp:1675–1712): the spread
// child count derives from the explosion radius (+15)/16 with APF multipliers, and
// APF_FILL expires previous children so they don't accumulate.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Projectile } from "../src/core/Projectile.js";

function makeProj(apFlags, radius = 48) {
	const pro = new Projectile();
	const stub = () => ({
		BAMRes1: "",
		Aim: 0,
		Speed: 0,
		ExtFlags: 0,
		RGB: 0,
		ColorSpeed: 0,
		travelData: { flags: 0, anim: [] },
		setEffects() {},
		setDelay() {},
		moveTo() {},
		setTarget() {},
		setGradient() {},
		update() {},
		isStillIntact: () => true,
	});
	pro.services = { createDefaultProjectile: stub, randomFlip: () => false, getGameTime: () => 0 };
	pro.Extension = {
		APFlags: apFlags,
		AFlags: 0,
		ExplosionRadius: radius,
		ConeWidth: 0,
		Spread: "SPFIREPI",
		Secondary: "",
		Delay: 0,
		ExplColor: 0,
	};
	pro.Pos = new Point(100, 100);
	pro.Destination = new Point(100, 100);
	pro.Orientation = 0;
	pro.Speed = 10;
	pro.ExtFlags = 0;
	pro.RGB = 0;
	pro.ColorSpeed = 0;
	pro.area = { addProjectile() {} };
	return pro;
}

test("SpawnChildren count = (radius+15)/16 with no APF multipliers", () => {
	const pro = makeProj(0, 48);
	pro.spawnChildren();
	assert.equal(pro.children.length, Math.trunc((48 + 15) / 16), "3 children for radius 48");
});

test("APF_FILL doubles count and expires previous children (no accumulation)", () => {
	const pro = makeProj(2 /* FILL */, 48);
	pro.spawnChildren();
	const first = pro.children.length;
	assert.equal(first, 6, "FILL doubles to 6");
	assert.equal(pro.childLocations.length, 6, "locations recorded on first explosion");
	pro.spawnChildren(); // second application reuses locations, clears old children
	assert.equal(pro.children.length, 6, "children replaced, not stacked");
	assert.ok(pro.Extension.APFlags & 4 /* SCATTER */, "fill switches to scatter after first");
});

test("APF_MORE doubles and APF_BOTH halves the child count", () => {
	const more = makeProj(128 /* MORE */, 48);
	more.spawnChildren();
	assert.equal(more.children.length, 6);
	const both = makeProj(64 /* BOTH */, 48);
	both.spawnChildren();
	assert.equal(both.children.length, 1);
});
