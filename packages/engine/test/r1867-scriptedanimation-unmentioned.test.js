// ScriptedAnimation's two un-named methods (r1867, plan §7.2 item 5): PrepareAnimation
// (ScriptedAnimation.cpp:54–76) and IncrementPhase (:553–560). Both are small, and both carry a law
// that a caller test cannot show: the orientation fold that picks the BAM cycle, and the looping-sound
// kill that only happens on the HOLD phase.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { SixteenToFive, SixteenToNine } from "@gemrb-js/formats/core/Orientation.js";
import {
	IE_VVC,
	IE_VVC_FACE,
	P_HOLD,
	P_RELEASE,
	ScriptedAnimation,
} from "../src/core/ScriptedAnimation.js";

// ── PrepareAnimation (:54) ──────────────────────────────────────────────────

/**
 * `cycles` is the factory: `getCycleCount` plus a `getCycle` that records the requested cycle and
 * hands back a fake Animation, so the fold and the per-animation setup are both visible.
 */
const prepCtx = (over = {}) => {
	const asked = [];
	const anim = {
		frameIdx: 9,
		gameAnimation: false,
		flags: 0,
		fps: 0,
		mirrored: null,
		mirrorAnimation(bits) {
			this.mirrored = bits;
		},
	};
	const af = {
		getCycleCount: () => over.cycleCount ?? 0,
		getCycle: (c) => {
			asked.push(c);
			return over.noAnim ? null : anim;
		},
	};
	const ctx = {
		NumOrientations: over.numOrientations ?? 16,
		OrientationFlags: over.flags ?? 0,
		Transparency: over.transparency ?? 0,
		FrameRate: 15,
	};
	return { ctx, af, asked, anim };
};

test("PrepareAnimation: 16 orientations (and FIXED) take the frame index as the cycle (:59–61)", () => {
	const sixteen = prepCtx({ cycleCount: 8 });
	ScriptedAnimation.prototype.prepareAnimation.call(sixteen.ctx, sixteen.af, 99, 3);
	assert.equal(sixteen.asked[0], 3, "af.GetCycle(i), not the passed cycle");

	// out of range → keep the caller's cycle
	const clamped = prepCtx({ cycleCount: 2 });
	ScriptedAnimation.prototype.prepareAnimation.call(clamped.ctx, clamped.af, 7, 3);
	assert.equal(clamped.asked[0], 7, "GetCycleCount() <= i leaves c alone");

	// a FIXED-face VVC behaves like the 16-orientation case whatever NumOrientations says
	const fixed = prepCtx({ numOrientations: 5, cycleCount: 8, flags: IE_VVC_FACE.FIXED });
	ScriptedAnimation.prototype.prepareAnimation.call(fixed.ctx, fixed.af, 42, 3);
	assert.equal(fixed.asked[0], 3);
});

test("PrepareAnimation: 5 and 9 orientations fold the frame index through the 16-way tables (:62–66)", () => {
	const five = prepCtx({ numOrientations: 5 });
	ScriptedAnimation.prototype.prepareAnimation.call(five.ctx, five.af, 0, 16 + 4);
	assert.equal(
		five.asked[0],
		SixteenToFive[4] + 5 * 1,
		"SixteenToFive[i % 16] + 5 * (i / 16) — the second animation block",
	);
	const nine = prepCtx({ numOrientations: 9 });
	ScriptedAnimation.prototype.prepareAnimation.call(nine.ctx, nine.af, 0, 21);
	assert.equal(nine.asked[0], SixteenToNine[21 % 16] + 9 * 1);
});

test("PrepareAnimation: the cycle is entirely the caller's when the orientation count is unusual (:59)", () => {
	const odd = prepCtx({ numOrientations: 7, cycleCount: 32 });
	ScriptedAnimation.prototype.prepareAnimation.call(odd.ctx, odd.af, 12, 5);
	assert.equal(odd.asked[0], 12, "no branch matches → c stays the cycle argument");
});

test("PrepareAnimation: an existing cycle is rewound, marked paused and plays once unless loop (:69–75)", () => {
	const once = prepCtx();
	ScriptedAnimation.prototype.prepareAnimation.call(once.ctx, once.af, 0, 0);
	assert.equal(once.anim.frameIdx, 0, "VVCs always start on frame 0");
	assert.equal(once.anim.gameAnimation, true, "vvcs are always paused");
	assert.equal(once.anim.fps, 15, "fps = FrameRate");
	assert.ok(once.anim.flags & AnimationFlags.Once, "!loop → S_ANI_PLAYONCE");

	const looped = prepCtx();
	ScriptedAnimation.prototype.prepareAnimation.call(looped.ctx, looped.af, 0, 0, true);
	assert.equal(looped.anim.flags & AnimationFlags.Once, 0, "a looping cycle is not Once");
});

test("VVCDIRECTION-1: 16 directions from nine or five pictures; the others are reflections made while drawing", () => {
	const pictures = (transparency, cycleCount) =>
		Array.from({ length: 16 }, (_, i) => {
			const { ctx, af, asked, anim } = prepCtx({ transparency, cycleCount });
			ScriptedAnimation.prototype.prepareAnimation.call(ctx, af, 0, i);
			assert.equal(
				anim.mirrored,
				null,
				"draw() reflects it by the direction; twice would undo that",
			);
			return asked[0];
		});
	const nine = [0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1]; // SPCHLGT1, the bolt of Chain Lightning
	assert.deepEqual(pictures(IE_VVC.MIRRORX, 9), nine);
	assert.deepEqual(pictures(IE_VVC.MIRRORX, 18), nine);
	const five = [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1]; // SPBEHRAY
	assert.deepEqual(pictures(IE_VVC.MIRRORX | IE_VVC.MIRRORY, 5), five);
	assert.deepEqual(pictures(0, 16), [...Array(16).keys()], "a picture for each stays as it was");
	pictures(IE_VVC.TINT, 1); // a tint is not a mirror
});

test("PrepareAnimation: a cycle the factory does not have returns null and touches nothing (:68)", () => {
	const missing = prepCtx({ noAnim: true });
	assert.equal(
		ScriptedAnimation.prototype.prepareAnimation.call(missing.ctx, missing.af, 0, 0),
		null,
	);
});

// ── IncrementPhase (:553) ───────────────────────────────────────────────────

test("IncrementPhase: leaving HOLD kills a looping sound, and the phase always advances (:555–559)", () => {
	const stops = [];
	const holding = {
		Phase: P_HOLD,
		soundHandle: { stopLooping: () => stops.push("stop") },
		SequenceFlags: IE_VVC.LOOP,
	};
	ScriptedAnimation.prototype.incrementPhase.call(holding);
	assert.deepEqual(stops, ["stop"]);
	assert.equal(holding.Phase, P_HOLD + 1);

	// the sound is only killed on the HOLD → RELEASE step
	const release = {
		Phase: P_RELEASE,
		soundHandle: { stopLooping: () => stops.push("again") },
		SequenceFlags: IE_VVC.LOOP,
	};
	ScriptedAnimation.prototype.incrementPhase.call(release);
	assert.equal(stops.length, 1, "no second stop on the release step");
	assert.equal(release.Phase, P_RELEASE + 1);

	// and only for a looping sequence
	const nonLoop = {
		Phase: P_HOLD,
		soundHandle: { stopLooping: () => stops.push("non-loop") },
		SequenceFlags: 0,
	};
	ScriptedAnimation.prototype.incrementPhase.call(nonLoop);
	assert.equal(stops.length, 1);
	assert.equal(nonLoop.Phase, P_HOLD + 1);
});

test("IncrementPhase: a silent VVC still advances (:559)", () => {
	const silent = { Phase: 0, soundHandle: null, SequenceFlags: IE_VVC.LOOP };
	ScriptedAnimation.prototype.incrementPhase.call(silent);
	assert.equal(silent.Phase, 1);
});
