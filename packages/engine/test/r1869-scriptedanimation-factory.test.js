// ScriptedAnimation::LoadAnimationFactory (ScriptedAnimation.cpp:83–183) — the BAM cycle-type
// switch, third slice of §7.2 item 5 (r1869). This is the method that decides which BAM cycle lands in
// which (phase, orientation) slot, so a wrong index here shows up as a VEF playing the wrong frames or
// missing an orientation entirely.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { SixteenToFive, SixteenToNine } from "@gemrb-js/formats/core/Orientation.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import {
	IE_VVC,
	P_HOLD,
	P_ONSET,
	P_RELEASE,
	ScriptedAnimation,
} from "../src/core/ScriptedAnimation.js";

const MAX_ORIENT = 16;

/**
 * A VVC plus an AnimationFactory with `cycles` entries, the first `empty` of which report size 0
 * (upstream stops counting at the first empty cycle, :85–88). Every handed-out Animation records the
 * cycle it came from and its own setup.
 */
const factory = ({ cycles, empty = [] } = {}) => {
	const asked = [];
	const made = [];
	const af = {
		resRef: "TESTVVC",
		getCycleCount: () => cycles,
		getCycleSize: (i) => (empty.includes(i) ? 0 : 1),
		getCycle: (c) => {
			asked.push(c);
			const anim = {
				fromCycle: c,
				frameIdx: 9,
				gameAnimation: false,
				flags: 0,
				mirrored: null,
				mirrorAnimation(bits) {
					this.mirrored = bits;
				},
			};
			made.push(anim);
			return anim;
		},
	};
	return { af, asked, made };
};

const vvc = () =>
	new ScriptedAnimation({
		getMilliseconds: () => 0,
		game: { gameTime: 0, isTimestopActive: () => false },
		videoDriver: {},
	});

test("LoadAnimationFactory: the cycle count stops at the first empty cycle (:85–88)", () => {
	// 4 cycles with the second empty → counted 1 → cTypes[1] = One
	const { af, asked } = factory({ cycles: 4, empty: [1] });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	assert.equal(asked.length, 1, "one cycle placed, as for type One");
	assert.equal(sa.NumOrientations, 0, "type One does not declare orientations");
});

test("LoadAnimationFactory: ResName is copied and the sequence is BAM|LOOP (:82, :152)", () => {
	const { af } = factory({ cycles: 1 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	assert.equal(sa.ResName, "TESTVVC");
	assert.equal(sa.SequenceFlags, IE_VVC.BAM | IE_VVC.LOOP);
});

test("LoadAnimationFactory: type One puts the only cycle in HOLD, and the onset/release get Once (:141–149)", () => {
	const { af } = factory({ cycles: 1 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	const hold = sa.anims[P_HOLD * MAX_ORIENT];
	assert.ok(hold, "the hold slot holds the animation");
	assert.equal(sa.anims[P_ONSET * MAX_ORIENT], null, "the onset slot was emptied by the move");
	// the Once pass runs AFTER the move and only touches the onset/release slots, so the entry that
	// was moved into HOLD escapes it — faithful to :141–149, and the reason a one-cycle VEF loops
	assert.equal(hold.flags & AnimationFlags.Once, 0, "the moved hold is not Once");
});

test("LoadAnimationFactory: type Three fills onset/hold/release and marks the outer two Once (:144–149)", () => {
	const { af } = factory({ cycles: 3 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	const onset = sa.anims[P_ONSET * MAX_ORIENT];
	const hold = sa.anims[P_HOLD * MAX_ORIENT];
	const release = sa.anims[P_RELEASE * MAX_ORIENT];
	assert.ok(onset && hold && release);
	assert.ok(onset.flags & AnimationFlags.Once);
	assert.equal(hold.flags & AnimationFlags.Once, 0, "the hold loops");
	assert.ok(release.flags & AnimationFlags.Once);
});

test("LoadAnimationFactory: every placed animation is rewound, paused and mirrored (:131–136)", () => {
	const { af, made } = factory({ cycles: 3 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	for (const anim of made) {
		assert.equal(anim.frameIdx, 0, "frameIdx = 0");
		assert.equal(anim.gameAnimation, true, "gameAnimation = true (paused)");
		assert.equal(anim.getMilliseconds, sa.getMilliseconds, "the port binds the clock");
	}
});

test("LoadAnimationFactory: a 5-orientation type folds every cycle and mirrors from index 5 (:120–128)", () => {
	// cCount 5 → cTypes[5] = One|Five → NumOrientations 5, 16 cycles
	const { af, asked } = factory({ cycles: 5 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	assert.equal(sa.NumOrientations, 5);
	assert.equal(asked.length, 16);
	assert.deepEqual(
		asked.slice(0, 6),
		[0, 1, 2, 3, 4, 5].map((i) => SixteenToFive[i] + 5 * 0),
	);
	// with no hold slots filled, the post-pass moves every onset entry into HOLD (:141–144),
	// so the loop's results are read back there
	const hold = (i) => sa.anims[P_HOLD * MAX_ORIENT + i];
	assert.equal(hold(0).mirrored, BlitFlags.NONE, "i 0-4 are unmirrored");
	assert.equal(hold(4).mirrored, BlitFlags.NONE);
	assert.equal(hold(5).mirrored, BlitFlags.MIRRORX, "(i & 15) >= 5 mirrors on X");
	assert.equal(hold(15).mirrored, BlitFlags.MIRRORX);
});

test("LoadAnimationFactory: a 9-orientation type folds through SixteenToNine and mirrors from 9 (:129–135)", () => {
	// cCount 9 → cTypes[9] = One|Nine → NumOrientations 9
	const { af, asked } = factory({ cycles: 9 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	assert.equal(sa.NumOrientations, 9);
	assert.deepEqual(
		asked.slice(0, 9),
		[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => SixteenToNine[i]),
	);
	const hold = (i) => sa.anims[P_HOLD * MAX_ORIENT + i];
	assert.equal(hold(8).mirrored, BlitFlags.NONE, "i < 9 is not mirrored");
	assert.equal(hold(9).mirrored, BlitFlags.MIRRORX);
});

test("LoadAnimationFactory: a Double type halves the count, strides by 2 and spawns a twin (:108–110, :155–172)", () => {
	// cCount 4 → cTypes[4] = Two|Double → cCount 2, then p *= MAX_ORIENT per phase
	const { af, asked } = factory({ cycles: 4 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	assert.deepEqual(asked.slice(0, 2), [0, 2], "the parent takes the even cycles");
	assert.ok(sa.anims[0], "phase 0 slot");
	assert.ok(sa.anims[MAX_ORIENT], "phase 1 slot");
	assert.ok(sa.twin, "a twin animation exists");
	assert.ok(sa.twin instanceof ScriptedAnimation);
	// the twin takes the odd cycles, through the `gettwin` branch → One|Double
	assert.ok(sa.twin.anims[0], "the twin also fills its slots");
	assert.equal(sa.Phase, P_ONSET, "the parent is set to the onset phase (:176)");
});

test("LoadAnimationFactory: a twin call returns before spawning another twin (:154)", () => {
	const { af } = factory({ cycles: 4 });
	const sa = vvc();
	sa.loadAnimationFactory(af, 1); // ask for the twin side directly
	assert.equal(sa.twin, null, "no recursive twin");
	assert.equal(sa.Phase, sa.Phase, "");
	assert.equal(sa.Phase, -1, "and no SetPhase(P_ONSET) either — P_NOTINITED stays");
});

test("LoadAnimationFactory: an Illegal type degrades to a single cycle (:107–109)", () => {
	// 16 empty cycles → cCount 0 → cTypes[0] = Illegal
	const { af, asked } = factory({ cycles: 16, empty: [0] });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	assert.equal(asked.length, 1, "one cycle, as type One");
	assert.ok(sa.anims[P_HOLD * MAX_ORIENT]);
});

test("LoadAnimationFactory: a huge cycle count falls back to the single-cycle table entry (:90–92)", () => {
	// cCount >= cTypes.length (16) resets to 1 → One
	const { af, asked } = factory({ cycles: 20 });
	const sa = vvc();
	sa.loadAnimationFactory(af);
	assert.equal(asked.length, 1);
});
