// W19-S4-02 — Projectile writes `Animation::Flags::Once` (8), not `Active` (1).
// Oracle: core/Animation.h:26–35 (`Once = 8`), core/Projectile.cpp:308/309/313 (Setup's
// PEF_NO_TRAVEL linger) and :1668 (SpawnChild's APF_PLAYONCE). The port wrote the literal
// `1` at all four sites while its own comment named the constant: a comment naming a
// constant does not make the number right (lessons-learned lesson 29).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { APF } from "../src/core/Projectile.js";
import { PEF, Point, Projectile, ProjectileExtension, PTF } from "../src/index.js";

/** A stand-in BAM cycle: real flag word, the three Animation methods Setup/SpawnChild call. */
const cycle = (frameCount = 3) => ({
	flags: 0,
	setFrame() {},
	mirrorAnimation() {},
	getFrameCount: () => frameCount,
});

/** An AniFactory stub: one cycle, handed out to every orientation. */
const factory = () => ({
	getCycleCount: () => 1,
	getCycle: () => cycle(),
});

/** A projectile whose BAM seam yields real cycle objects, aimed at (100, 200). */
const proj = () => {
	const p = new Projectile({
		services: {
			getMilliseconds: () => 1000,
			getGameTime: () => 0,
			getFactoryResource: () => factory(),
		},
	});
	p.Destination = new Point(100, 200);
	return p;
};

// ── Setup (Projectile.cpp:305–316) ──────────────────────────────────────────

test("Animation::Flags::Once is 8 (Animation.h:31)", () => {
	assert.equal(AnimationFlags.Once, 8, "Once = 8, Active = 1");
});

test("Setup: PEF_POP|PEF_NO_TRAVEL sets Once on the travel and shadow animations (Projectile.cpp:307–310)", () => {
	const p = proj();
	p.ExtFlags = PEF.NO_TRAVEL | PEF.POP;
	p.travelData.flags = PTF.SHADOW;
	p.setup();
	assert.ok(p.travelData.anim[0], "a travel animation exists");
	assert.ok(p.shadowAnim[0], "a shadow animation exists");
	assert.equal(p.travelData.anim[0].flags, AnimationFlags.Once, "travel anim gets 8, not 1");
	assert.equal(p.shadowAnim[0].flags, AnimationFlags.Once, "shadow anim gets 8, not 1");
	// the linger length is unchanged: 2*travel frames + shadow frames (:309)
	assert.equal(p.extensionDelay, 9);
});

test("Setup: PEF_NO_TRAVEL without PEF_POP sets Once on the travel animation only (Projectile.cpp:311–314)", () => {
	const p = proj();
	p.ExtFlags = PEF.NO_TRAVEL;
	p.setup();
	assert.equal(p.travelData.anim[0].flags, AnimationFlags.Once);
	assert.equal(p.extensionDelay, 3, "the linger is the frame count (:313)");
});

// ── SpawnChild (Projectile.cpp:1662–1670) ───────────────────────────────────

test("SpawnChild: APF_PLAYONCE sets Once on every child orientation (Projectile.cpp:1665–1670)", () => {
	const child = new Projectile({
		services: { getMilliseconds: () => 0, getFactoryResource: () => factory() },
	});
	child.travelData.anim = [cycle(), cycle(), cycle()];
	const parent = new Projectile({
		services: { createDefaultProjectile: () => child, getMilliseconds: () => 0 },
	});
	parent.Extension = new ProjectileExtension();
	parent.Extension.APFlags = APF.PLAYONCE;
	parent.Pos = new Point(10, 10);
	parent.Destination = new Point(20, 20);
	parent.spawnChild(0, false, new Point(0, 0));
	assert.equal(parent.children.length, 1, "the child is registered");
	for (const [i, anim] of child.travelData.anim.entries()) {
		assert.equal(anim.flags, AnimationFlags.Once, `orientation ${i} gets Once (8)`);
	}
});

test("SpawnChild: without APF_PLAYONCE the child animations keep their flags", () => {
	const child = new Projectile({
		services: { getMilliseconds: () => 0, getFactoryResource: () => factory() },
	});
	child.travelData.anim = [cycle()];
	const parent = new Projectile({
		services: { createDefaultProjectile: () => child, getMilliseconds: () => 0 },
	});
	parent.Extension = new ProjectileExtension();
	parent.Extension.APFlags = 0;
	parent.Pos = new Point(10, 10);
	parent.Destination = new Point(20, 20);
	parent.spawnChild(0, false, new Point(0, 0));
	assert.equal(child.travelData.anim[0].flags, 0);
});

test("SpawnChild: the child's effects queue is a fresh one", () => {
	const child = new Projectile({
		services: { getMilliseconds: () => 0, getFactoryResource: () => factory() },
	});
	child.travelData.anim = [cycle()];
	const parent = new Projectile({
		services: { createDefaultProjectile: () => child, getMilliseconds: () => 0 },
	});
	parent.Extension = new ProjectileExtension();
	parent.Pos = new Point(0, 0);
	parent.Destination = new Point(0, 0);
	parent.spawnChild(0, false, new Point(0, 0));
	assert.ok(child.effects instanceof EffectQueue, "setEffects(new EffectQueue())");
});
