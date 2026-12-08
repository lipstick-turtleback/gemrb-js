// Batch 14 wave-6 ScriptedAnimation stage 1 (round 390): the VVC data shape,
// LoadAnimationFactory (BAM cycle expansion into the phase/orientation grid),
// the configuration setters, and GetCurrentFrame/GetSequenceDuration/
// DrawingRegion/DetachTwin. Pins the One/Two/Three cycle types, the PST twin,
// PlayOnce, phase/sound/duration/orientation setters and the drawing region.
// (VVC parsing, Draw/UpdateDrawingState, sound and palette are stage 2.)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AnimationFactory,
	AnimationFlags,
	CycleEntry,
	IE_VVC,
	MAX_ORIENT,
	Orient,
	P_HOLD,
	P_ONSET,
	P_RELEASE,
	Region,
	ScriptedAnimation,
	Sprite2D,
} from "../src/index.js";

const frame = () => new Sprite2D(new Region(0, 0, 10, 10));
// n cycles of 2 frames each, identity FLTable.
const makeFactory = (n) => {
	const frames = Array.from({ length: n * 2 }, () => frame());
	const cycles = Array.from({ length: n }, (_, i) => new CycleEntry(2, i * 2));
	const FLTable = Array.from({ length: n * 2 }, (_, i) => i);
	return new AnimationFactory("VVC", frames, cycles, FLTable);
};

test("LoadAnimationFactory One cycle lands in the hold slot (ScriptedAnimation.cpp:69–171)", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(1));
	assert.equal(sa.NumOrientations, 0);
	assert.equal(sa.SequenceFlags, IE_VVC.BAM | IE_VVC.LOOP);
	assert.equal(sa.Phase, P_ONSET);
	assert.ok(sa.anims[P_HOLD * MAX_ORIENT], "hold anim populated");
	assert.equal(sa.anims[P_ONSET * MAX_ORIENT], null, "onset moved to hold");
	assert.equal(sa.ResName, "VVC");
});

test("LoadAnimationFactory Two cycles = onset + hold (ScriptedAnimation.cpp:22–39)", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(2));
	assert.ok(sa.anims[P_ONSET * MAX_ORIENT], "onset populated");
	assert.ok(sa.anims[P_HOLD * MAX_ORIENT], "hold populated");
	assert.ok(sa.anims[P_ONSET * MAX_ORIENT].flags & AnimationFlags.Once, "onset plays once");
});

test("LoadAnimationFactory Three cycles = onset + hold + release", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(3));
	assert.ok(sa.anims[P_ONSET * MAX_ORIENT]);
	assert.ok(sa.anims[P_HOLD * MAX_ORIENT]);
	assert.ok(sa.anims[P_RELEASE * MAX_ORIENT]);
	assert.ok(sa.anims[P_RELEASE * MAX_ORIENT].flags & AnimationFlags.Once);
});

test("LoadAnimationFactory Four cycles creates a PST twin on odd cycles", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(4));
	assert.ok(sa.twin, "twin created");
	assert.ok(sa.anims[P_HOLD * MAX_ORIENT], "main hold");
	assert.ok(sa.twin.anims[P_HOLD * MAX_ORIENT], "twin hold");
	assert.equal(sa.twin.twin, null, "twin has no twin");
});

test("PlayOnce clears LOOP and flags every anim (ScriptedAnimation.cpp:336–347)", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(3));
	sa.playOnce();
	assert.equal(sa.SequenceFlags & IE_VVC.LOOP, 0);
	for (const anim of sa.anims) {
		if (anim) assert.ok(anim.flags & AnimationFlags.Once);
	}
});

test("SetPhase / SetSound (ScriptedAnimation.cpp:314–334)", () => {
	const sa = new ScriptedAnimation();
	sa.setPhase(P_RELEASE);
	assert.equal(sa.Phase, P_RELEASE);
	assert.equal(sa.SoundPhase, P_RELEASE);
	sa.setPhase(99); // out of range → ignored
	assert.equal(sa.Phase, P_RELEASE);
	sa.setSound(P_HOLD, "SND01");
	assert.equal(sa.sounds[P_HOLD], "SND01");
});

test("GetCurrentFrame / GetSequenceDuration use the hold anim (ScriptedAnimation.cpp:385–402)", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(1)); // hold has 2 frames, fps 15
	sa.anims[P_HOLD * MAX_ORIENT].setFrame(1);
	assert.equal(sa.getCurrentFrame(), 1);
	assert.equal(sa.getSequenceDuration(15), 2, "2 frames * 15 / 15fps");
	assert.equal(new ScriptedAnimation().getSequenceDuration(15), 0, "no anim → 0");
});

test("SetDelay / SetDefaultDuration / SetOrientation (ScriptedAnimation.cpp:404–432)", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(1));
	sa.setDelay(50);
	assert.equal(sa.Delay, 50);
	sa.setDefaultDuration(100); // LOOP set, Duration default → applies
	assert.equal(sa.Duration, 100);
	sa.setOrientation(5); // NumOrientations 0 → forced S
	assert.equal(sa.Orientation, Orient.S);
});

test("SetBlend / SetFade / SetPos / SetEffectOwned (ScriptedAnimation.cpp:681–710)", () => {
	const sa = new ScriptedAnimation();
	sa.setBlend();
	assert.ok(sa.Transparency & IE_VVC.BLENDED);
	sa.setFade(128, 3);
	assert.equal(sa.Tint.a, 128);
	assert.equal(sa.Fade, 3);
	sa.setPos({ x: 10, y: 20 });
	assert.equal(sa.Pos.x, 10);
	sa.setEffectOwned(true);
	assert.equal(sa.effect_owned, true);
});

test("DrawingRegion encompasses the phase anim area offset by Pos (ScriptedAnimation.cpp:651–671)", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(1));
	sa.setPhase(P_HOLD);
	sa.setPos({ x: 100, y: 200 });
	const r = sa.drawingRegion();
	assert.ok(r.w > 0 && r.h > 0);
});

test("DetachTwin removes the twin and resets ZOffset (ScriptedAnimation.cpp:733–744)", () => {
	const sa = new ScriptedAnimation();
	sa.loadAnimationFactory(makeFactory(4));
	const twin = sa.detachTwin();
	assert.ok(twin);
	assert.equal(sa.twin, null);
	assert.equal(twin.ZOffset, -1);
	assert.equal(sa.detachTwin(), null, "no twin → null");
});
