// r1572 — verify AdvanceAnimations (Actor.cpp:8402–8473) in Actor.js against upstream:
// no anims → false; PulseRGBModifiers; ClearCurrentStanceAnims; stance+face →
// GetAnimation/GetShadowAnimation; partCount parts mapped through ZOrder(face) (partnum =
// zOrder[part], palette from GetPartPalette(partnum)); shadows get GetShadowPalette; first
// part advances NextFrame (LastFrame when Immobile), shadow first likewise; all other parts
// sync via GetSyncedNextFrame(first / firstShadow); returns true.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../src/index.js";

function mkAnim() {
	const calls = { next: 0, last: 0, synced: [] };
	const a = {
		nextFrame: () => calls.next++,
		lastFrame: () => calls.last++,
		getSyncedNextFrame: (other) => calls.synced.push(other),
	};
	return { a, calls };
}

function mkActor({ anims = null, stance = 1, face = 2, immobile = false } = {}) {
	const a = new Actor({});
	a.getAnims = () => anims;
	a.getStance = () => stance;
	a.getNextFace = () => face;
	a.immobile = () => immobile;
	a.currentStance = { anim: [{ stale: true }], shadow: [{ stale: true }] };
	return a;
}

function mkAnims({ partCount = 3, zOrder = null, withShadow = true, pulseCalls }) {
	const parts = Array.from({ length: partCount }, () => mkAnim());
	const shadows = withShadow ? Array.from({ length: partCount }, () => mkAnim()) : null;
	return {
		parts,
		shadows,
		pulseRGBModifiers: () => pulseCalls.push(1),
		getAnimation: (s, f) => {
			mkAnims.lastArgs = [s, f];
			return parts.map((p) => p.a);
		},
		getShadowAnimation: () => (shadows ? shadows.map((p) => p.a) : null),
		getTotalPartCount: () => partCount,
		getZOrder: (f) => zOrder,
		getPartPalette: (p) => `PAL${p}`,
		getShadowPalette: () => "SHADOWPAL",
	};
}

test("r1572: no anims → false; stance anim null → false (:8404–8416)", () => {
	assert.equal(mkActor({ anims: null }).advanceAnimations(), false);
	const pulse = [];
	const anims = mkAnims({ pulseCalls: pulse });
	anims.getAnimation = () => null;
	const a = mkActor({ anims });
	assert.equal(a.advanceAnimations(), false);
	assert.equal(pulse.length, 1, "PulseRGBModifiers ran before the null check (:8408)");
});

test("r1572: parts mapped through zOrder, palettes per partnum, shadows with shadow palette (:8420–8436)", () => {
	const pulse = [];
	const zOrder = [2, 0, 1];
	const anims = mkAnims({ partCount: 3, zOrder, pulseCalls: pulse });
	const a = mkActor({ anims });
	assert.equal(a.advanceAnimations(), true);
	assert.equal(pulse.length, 1);
	assert.deepEqual(mkAnims.lastArgs, [1, 2], "GetAnimation(stanceID, face) (:8411–8412)");
	// currentStance.anim order: part 0 → zOrder[0]=2, part 1 → 0, part 2 → 1
	assert.deepEqual(
		a.currentStance.anim.map((p) => p.palette),
		["PAL2", "PAL0", "PAL1"],
		"zOrder permutes the parts, palette keyed by partnum (:8423–8427)",
	);
	assert.equal(a.currentStance.anim[0].first, anims.parts[2].a);
	assert.equal(a.currentStance.anim[1].first, anims.parts[0].a);
	assert.equal(a.currentStance.anim[2].first, anims.parts[1].a);
	assert.deepEqual(
		a.currentStance.shadow.map((p) => p.palette),
		["SHADOWPAL", "SHADOWPAL", "SHADOWPAL"],
	);
	assert.equal(
		a.currentStance.shadow[0].first,
		anims.shadows[2].a,
		"shadow parts use the same zOrder",
	);
	assert.ok(!a.currentStance.anim.some((p) => p.stale), "ClearCurrentStanceAnims ran (:8410)");
});

test("r1572: first part advances (NextFrame, or LastFrame when immobile), others sync to it (:8438–8468)", () => {
	const pulse = [];
	const anims = mkAnims({ partCount: 3, pulseCalls: pulse });
	const a = mkActor({ anims });
	a.advanceAnimations();
	assert.equal(anims.parts[0].calls.next, 1, "first part NextFrame (:8452)");
	assert.equal(anims.parts[0].calls.last, 0);
	assert.equal(anims.shadows[0].calls.next, 1, "first shadow NextFrame (:8454)");
	assert.deepEqual(
		anims.parts[1].calls.synced,
		[anims.parts[0].a],
		"part 1 syncs to first (:8462–8464)",
	);
	assert.deepEqual(anims.parts[2].calls.synced, [anims.parts[0].a]);
	assert.deepEqual(
		anims.shadows[1].calls.synced,
		[anims.shadows[0].a],
		"shadow parts sync to first shadow (:8466–8470)",
	);
	assert.deepEqual(anims.shadows[2].calls.synced, [anims.shadows[0].a]);
	assert.equal(anims.parts[1].calls.next, 0, "only the first advances itself");

	const b = mkActor({ anims, immobile: true });
	b.advanceAnimations();
	assert.equal(anims.parts[0].calls.last, 1, "Immobile → LastFrame (:8448–8450)");
	assert.equal(anims.shadows[0].calls.last, 1);
	assert.equal(anims.parts[0].calls.next, 1, "no NextFrame while immobile");
});

test("r1572: no zOrder → identity order; no shadows → shadow stays empty (:8422, :8428)", () => {
	const pulse = [];
	const anims = mkAnims({ partCount: 2, zOrder: null, withShadow: false, pulseCalls: pulse });
	const a = mkActor({ anims });
	a.advanceAnimations();
	assert.equal(a.currentStance.anim[0].first, anims.parts[0].a);
	assert.equal(a.currentStance.anim[1].first, anims.parts[1].a);
	assert.equal(a.currentStance.shadow.length, 0, "no shadow animation → empty shadow (:8428–8434)");
	// sync loop with null firstShadow must not crash
	assert.deepEqual(anims.parts[1].calls.synced, [anims.parts[0].a]);
});
