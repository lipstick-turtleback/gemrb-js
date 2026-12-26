// SPDX-License-Identifier: GPL-2.0-or-later
// Animation-drive pins (round 936 verification): CharAnimations.PulseRGBModifiers
// (CharAnimations.cpp:2723–2772, 40ms step) and Actor.AdvanceAnimations
// (Actor.cpp:8402–8473, stance parts in z-order, synced frame advance).
import assert from "node:assert/strict";
import test from "node:test";
import { RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { CharAnimations, PaletteType } from "../src/core/CharAnimations.js";
import { Actor } from "../src/index.js";

test("PulseRGBModifiers: 40ms gate, phase step, change flags (CharAnimations.cpp:2726–2750)", () => {
	let clock = 0;
	const ca = new CharAnimations({ getMilliseconds: () => clock });
	let setup = 0;
	ca.setupColors = () => setup++;
	ca.GlobalColorMod = { locked: false, type: 1, speed: 10, phase: 0 };
	clock = 30;
	ca.pulseRGBModifiers(); // 30 - 0 <= 40 -> no step
	assert.equal(ca.GlobalColorMod.phase, 0);
	assert.equal(setup, 0);
	clock = 100;
	ca.pulseRGBModifiers(); // inc = floor(100/40) = 2
	assert.equal(ca.GlobalColorMod.phase, 2);
	assert.equal(ca.lastModUpdate, 80);
	assert.equal(setup, PaletteType.MAX, "all palette slots flagged changed");
});

test("PulseRGBModifiers: phase > 2*speed resets the modifier (CharAnimations.cpp:2740–2746)", () => {
	let clock = 0;
	const ca = new CharAnimations({ getMilliseconds: () => clock });
	ca.setupColors = () => {};
	ca.GlobalColorMod = { locked: false, type: 1, speed: 1, phase: 0 };
	clock = 200; // inc = 5 -> phase 5 > 2*1 -> reset
	ca.pulseRGBModifiers();
	assert.equal(ca.GlobalColorMod.type, RGBModifier.NONE);
	assert.equal(ca.GlobalColorMod.phase, 0);
	assert.equal(ca.GlobalColorMod.speed, 0);
	assert.equal(ca.GlobalColorMod.locked, false);
});

test("PulseRGBModifiers: per-slot ColorMods step independently (CharAnimations.cpp:2752–2764)", () => {
	let clock = 0;
	const ca = new CharAnimations({ getMilliseconds: () => clock });
	ca.setupColors = () => {};
	ca.ColorMods[3] = { locked: false, type: 1, speed: 100, phase: 0 };
	clock = 120; // inc 3
	ca.pulseRGBModifiers();
	assert.equal(ca.ColorMods[3].phase, 3);
	assert.equal(ca.ColorMods[3].type, 1, "not reset (phase < 2*speed)");
});

test("AdvanceAnimations: z-ordered parts, synced frame advance (Actor.cpp:8402–8473)", () => {
	const a = new Actor({});
	const calls = [];
	const mkAnim = (tag) => ({
		nextFrame: () => calls.push(`${tag}:next`),
		lastFrame: () => calls.push(`${tag}:last`),
		getSyncedNextFrame: () => calls.push(`${tag}:sync`),
	});
	const partA = mkAnim("A");
	const partB = mkAnim("B");
	const shadowA = mkAnim("SA");
	const anims = {
		pulseRGBModifiers: () => calls.push("pulse"),
		getAnimation: () => [partA, partB],
		getShadowAnimation: () => [shadowA],
		getTotalPartCount: () => 2,
		getZOrder: () => [1, 0], // reverse order: part B first
		getPartPalette: () => null,
		getShadowPalette: () => null,
	};
	a.getAnims = () => anims;
	a.getStance = () => 7;
	a.getNextFace = () => 0;
	a.immobile = () => false;
	assert.equal(a.advanceAnimations(), true);
	assert.equal(calls[0], "pulse");
	// z-order [1,0] -> currentStance.anim[0] is partB, [1] is partA
	assert.equal(a.currentStance.anim[0].first, partB);
	assert.equal(a.currentStance.anim[1].first, partA);
	assert.ok(calls.includes("B:next"), "first part (B) advances");
	assert.ok(calls.includes("A:sync"), "second part (A) synced to first");
	assert.ok(calls.includes("SA:next"), "shadow advances");
});

test("AdvanceAnimations: immobile holds last frame; no anims returns false (Actor.cpp:8443–8453)", () => {
	const a = new Actor({});
	a.getAnims = () => null;
	assert.equal(a.advanceAnimations(), false);
	const calls = [];
	const part = {
		nextFrame: () => calls.push("next"),
		lastFrame: () => calls.push("last"),
		getSyncedNextFrame: () => {},
	};
	a.getAnims = () => ({
		pulseRGBModifiers: () => {},
		getAnimation: () => [part],
		getShadowAnimation: () => null,
		getTotalPartCount: () => 1,
		getZOrder: () => null,
		getPartPalette: () => null,
	});
	a.getStance = () => 7;
	a.getNextFace = () => 0;
	a.immobile = () => true;
	a.advanceAnimations();
	assert.deepEqual(calls, ["last"], "immobile -> LastFrame, not NextFrame");
});
