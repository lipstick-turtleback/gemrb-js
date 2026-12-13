// SPDX-License-Identifier: GPL-2.0-or-later
// The pause laws of docs/engine/mechanics/runtime/pause.md, driven through the real modules:
//  - `update_scripts` is the single engine-wide answer: `Interface::IsFreezed()` is its inverse
//    and `Animation.cpp:61,85` read it through the installed probe, so before the first
//    `GameLoop` every game animation is frozen (Interface.h:342);
//  - a frozen `gameAnimation` holds `time = lastTime` and sets `paused` (Animation.cpp:85–92),
//    and on the first unfrozen call shifts `starttime` by the whole gap (:94–99) — playback
//    resumes on the same frame instead of skipping the frames the pause lasted;
//  - `LastFrame` keeps `starttime = lastTime` while frozen (:61–62) and a non-game animation
//    ignores the freeze entirely (:101–104).
import assert from "node:assert/strict";
import test from "node:test";
import {
	Animation,
	AnimationFlags,
	setAnimationFreezeProbe,
} from "../../../packages/engine/src/core/Animation.js";
import { DF } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import {
	gameLoop,
	isFreezed,
	setUpdateScripts,
} from "../../../packages/engine/src/core/Interface.js";

/** One BAM frame: the constructor reads `Frame` to build the animation area. */
const frame = () => ({ Frame: { x: 1, y: 1, w: 2, h: 2 } });

/**
 * A four-frame 15 fps animation on an injected clock and freeze flag. `setFrame(0)` makes the
 * start deterministic — the constructor itself picks a random first frame (Animation.cpp:21).
 */
function animator(state) {
	const anim = new Animation([frame(), frame(), frame(), frame()], 15, {
		getMilliseconds: () => state.now,
		isFreezed: () => state.frozen,
	});
	anim.gameAnimation = true;
	anim.setFrame(0);
	return anim;
}

test("a frozen game animation holds its frame and pays no catch-up on resume", () => {
	// delta = trunc(1000 / 15) = 66 ms per frame (Animation.cpp:84, tick_t truncation)
	const state = { now: 1000, frozen: false };
	const anim = animator(state);
	anim.nextFrame(); // starttime = 1000, lastTime = 1000
	assert.equal(anim.frameIdx, 0);
	assert.equal(anim.lastTime, 1000);
	assert.equal(anim.starttime, 1000);

	state.now = 1066;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1, "one delta advances exactly one frame");

	// 700 ms of pause: the wall clock advances, the animation does not
	state.frozen = true;
	state.now = 1766;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1, "no frame advances while frozen");
	assert.equal(anim.paused, true, ":88 — the paused latch is set");
	assert.equal(anim.lastTime, 1066, ":86 — `time = lastTime`, so lastTime cannot advance");
	assert.equal(anim.starttime, 1066, "and the frame timer is left where it stood");

	state.now = 5000; // still frozen, much later
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1, "the whole pause is one frozen stretch");

	// resume: the gap goes into starttime, so nothing is skipped (:96)
	state.frozen = false;
	state.now = 5100;
	anim.nextFrame();
	assert.equal(anim.paused, false, ":95 — the latch clears on the first unfrozen call");
	assert.equal(anim.starttime, 5100, "starttime += time - lastTime fully absorbs the gap");
	assert.equal(anim.frameIdx, 1, "still the same frame on resume");

	state.now = 5166; // one delta of *unfrozen* time
	anim.nextFrame();
	assert.equal(anim.frameIdx, 2, "and then playback continues one frame per delta");
});

test("LastFrame keeps starttime = lastTime while frozen (Animation.cpp:55–69)", () => {
	const state = { now: 9000, frozen: true };
	const anim = animator(state);
	anim.lastTime = 1200;
	anim.starttime = 1200;
	anim.lastFrame();
	assert.equal(anim.starttime, 1200, ":62 — the frozen branch copies lastTime");

	state.frozen = false;
	state.now = 9000;
	anim.lastFrame();
	assert.equal(anim.starttime, 7800, "an unfrozen game animation uses `now - lastTime` (:64)");

	state.frozen = true; // ignored without gameAnimation
	anim.gameAnimation = false;
	anim.lastFrame();
	assert.equal(anim.starttime, 9000, "a plain animation reads the clock (:66)");
});

test("a non-game animation runs straight through the pause (Animation.cpp:101–104)", () => {
	// the clock starts away from 0: `starttime == 0` is the "not started yet" sentinel
	// (Animation.cpp:103), so a wall clock at 0 would re-seed the frame timer forever.
	const state = { now: 1000, frozen: true };
	const anim = animator(state);
	anim.gameAnimation = false;
	anim.nextFrame(); // starttime = 1000; no advance yet
	state.now = 1066;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1, "the freeze flag is not consulted");
	assert.equal(anim.paused, false);
	state.now = 1132;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 2);
});

test("IsFreezed is !update_scripts, and every Animation reads that one answer", () => {
	setUpdateScripts(false);
	assert.equal(isFreezed(), true);
	setUpdateScripts(true);
	assert.equal(isFreezed(), false);

	// a plain Animation (no injected probe) follows the engine answer Interface.js installed
	const state = { now: 0 };
	setAnimationFreezeProbe(null); // drop the injected probe from animator()
	const anim = new Animation([frame(), frame(), frame()], 15, {
		getMilliseconds: () => state.now,
	});
	anim.gameAnimation = true;
	anim.setFrame(0);
	anim.nextFrame(); // starttime = 0, lastTime = 0

	setUpdateScripts(false); // paused: the clock would advance, the animation must not
	state.now = 66;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 0, "paused: no frame advances");
	setUpdateScripts(true);
	state.now = 132;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1, "unpaused: the gap is absorbed and one frame advances");
});

test("GameLoop copies DF_FREEZE_SCRIPTS into update_scripts (Interface.cpp:1892–1898)", () => {
	const paused = { getDialogueFlags: () => DF.FREEZE_SCRIPTS };
	const running = { getDialogueFlags: () => 0 };
	const timer = { update: () => true, freeze: () => {} };
	gameLoop({ gameControl: paused, timer });
	assert.equal(isFreezed(), true);
	gameLoop({ gameControl: running, timer });
	assert.equal(isFreezed(), false);
	// the same bit is what makes a *new* game animation frozen, not a separate switch
	assert.ok(AnimationFlags.Active & new Animation([frame()]).flags);
	setUpdateScripts(false); // restore the module default for any later reader
});
