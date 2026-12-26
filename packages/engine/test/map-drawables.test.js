// The engine drawables Map::DrawMap walks get their frames like upstream: area animations
// through Map::AddAnimation's copy (copy ctor AreaAnimation.cpp:46–49 → InitAnimation :51–105) and projectiles
// through Projectile::Draw's phase dispatch (Projectile.cpp:1409–1441).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { AreaAnimation } from "../src/core/AreaAnimation.js";
import { AreaMap } from "../src/core/Map.js";
import { Projectile, ProjectileState } from "../src/core/Projectile.js";

test("Map.AddAnimation stores a copy whose InitAnimation loads the BAM cycle (Map.cpp:1588–1598)", () => {
	const requested = [];
	const cycle = { setFrame() {}, mirrorAnimation() {}, flags: 0 };
	const factory = { getCycleCount: () => 3, getCycle: (c) => ({ ...cycle, c }) };
	const map = new AreaMap(
		"T",
		{ getContainers: () => [] },
		{
			getFactoryResource: (ref) => {
				requested.push(ref);
				return factory;
			},
		},
	);
	const src = new AreaAnimation();
	src.BAM = "AMFIRE";
	src.sequence = 2;
	map.addAnimation(src);
	assert.notEqual(map.animations[0], src, "a copy, as upstream's insert copy-constructs");
	assert.deepEqual(requested, ["AMFIRE"]);
	assert.equal(map.animations[0].animation.length, 1);
	assert.equal(map.animations[0].animation[0].c, 2, "the record's sequence picks the cycle");
	assert.equal(src.animation.length, 0, "the source record is untouched");
});

test("Projectile.drawView dispatches on the state (Projectile.cpp:1409–1441)", () => {
	const calls = [];
	const p = Object.create(Projectile.prototype);
	Object.assign(p, {
		ExtFlags: 0,
		services: {},
		Extension: { AFlags: 1 /* PAF_VISIBLE */ },
		drawTravel: () => calls.push("travel"),
		drawExplosion: () => calls.push("explosion"),
		drawChildren: () => calls.push("children"),
	});
	const vp = new Region(0, 0, 10, 10);
	for (const [state, expect] of [
		[ProjectileState.TRAVELLING, ["travel"]],
		[ProjectileState.EXPLODING, ["travel", "explosion"]],
		[ProjectileState.AWAITING_TRIGGER, ["travel"]],
		[ProjectileState.BURNING_DOWN, ["children"]],
	]) {
		calls.length = 0;
		p.state = state;
		p.drawView(vp, 0);
		assert.deepEqual(calls, expect, `state ${state}`);
	}
	void Point;
});
