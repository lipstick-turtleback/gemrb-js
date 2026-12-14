// SPDX-License-Identifier: GPL-2.0-or-later
// GlobalTimer::Update (GlobalTimer.cpp:122–190) — the three passes inside one world tick.
// Pages: mechanics/runtime/tick-loop.md §3 ("refresh fog, effects and projectiles, advance
// GameTime by one, attempt banter and comments, check boredom, then increment RealTime") and
// overview.md §5 (the same law, told as "one tick, in detail").
//
// The law under test is the *shape*, not the numbers — a frame-order or time trace test would
// pass even if the calls happened in the wrong order or unconditionally:
//   1. the eligible tick: fog → effects → projectiles → AdvanceTime(1) → CheckPartyBanter →
//      (CheckAreaComment only when banter returned false) → CheckBored → RealTime++;
//   2. a dialogue holding DF_FREEZE_SCRIPTS skips every one of those and still counts RealTime
//      (GlobalTimer.cpp:167–187);
//   3. a fade or a screen shake stops after the fog/projectile refresh and still counts
//      RealTime, and never advances GameTime (GlobalTimer.cpp:153–163).
// Additions only: the neighbour tests (clocks, pause, pause.freeze, tick-loop.order) pin the
// clock arithmetic and the frame order, and none of them looks at these calls.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GlobalTimer } from "../../../packages/engine/src/core/GlobalTimer.js";
import { DF_FREEZE_SCRIPTS } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { Region } from "../../../packages/engine/src/core/Region.js";

const harness = ({ banter = false, dialog = false, frozen = false } = {}) => {
	const calls = [];
	const state = { realTime: 0 };
	const map = {
		updateFog: () => calls.push("fog"),
		updateEffects: () => calls.push("effects"),
		updateProjectiles: () => calls.push("projectiles"),
	};
	const game = {
		getCurrentArea: () => map,
		advanceTime: (n) => calls.push(`advance:${n}`),
		checkPartyBanter: () => {
			calls.push("banter");
			return banter;
		},
		checkAreaComment: () => calls.push("comment"),
		checkBored: () => calls.push("bored"),
		get realTime() {
			return state.realTime;
		},
		set realTime(v) {
			calls.push("realtime");
			state.realTime = v;
		},
	};
	const gameControl = {
		viewport: () => new Region(0, 0, 640, 480),
		moveViewportTo: () => true,
		moveViewportUnlockedTo: () => true,
		inDialog: () => dialog,
		getDialogueFlags: () => (frozen ? DF_FREEZE_SCRIPTS : 0),
	};
	const timer = new GlobalTimer({
		getMilliseconds: () => 1000,
		game,
		gameControl,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
		windowManager: { fadeColor: { a: 0 } },
	});
	// 200 ms elapsed = three 66 ms ticks: updateViewport is due, and its count is 3.
	timer.startTime = 1000 - 200;
	return { timer, calls, state };
};

test("an eligible tick orders fog, effects, projectiles, AdvanceTime, banter, comment, boredom, RealTime (GlobalTimer.cpp:169–186)", () => {
	const { timer, calls, state } = harness({ banter: false });

	assert.equal(timer.update(), true);

	assert.deepEqual(calls, [
		"fog",
		"effects",
		"projectiles",
		"advance:1",
		"banter",
		"comment",
		"bored",
		"realtime",
	]);
	assert.equal(state.realTime, 1, "exactly one RealTime per tick");
});

test("a successful banter suppresses the area comment, and nothing else (GlobalTimer.cpp:178–181)", () => {
	const { timer, calls, state } = harness({ banter: true });

	assert.equal(timer.update(), true);

	assert.deepEqual(calls, [
		"fog",
		"effects",
		"projectiles",
		"advance:1",
		"banter",
		"bored",
		"realtime",
	]);
	assert.equal(state.realTime, 1);
});

test("DF_FREEZE_SCRIPTS dialogue skips the whole refresh and still counts RealTime (GlobalTimer.cpp:167–187)", () => {
	const { timer, calls, state } = harness({ dialog: true, frozen: true });

	assert.equal(timer.update(), true);

	assert.deepEqual(calls, ["realtime"], "no map refresh, no AdvanceTime, no banter chain");
	assert.equal(state.realTime, 1, "RealTime measures wall time, dialogue included");
});

test("an ordinary dialogue with the bit clear still runs the tick (the bit is the gate, not the dialogue)", () => {
	const { timer, calls } = harness({ dialog: true, frozen: false });

	timer.update();

	assert.deepEqual(calls.slice(0, 4), ["fog", "effects", "projectiles", "advance:1"]);
});

test("a fade or a shake stops after fog/projectiles, never advances GameTime and still counts RealTime (GlobalTimer.cpp:153–163)", () => {
	const { timer, calls, state } = harness();
	timer.shakeCounter = 10; // survives DoStep(3), so Update's own shake branch is reached

	assert.equal(timer.update(), false, "the fade/shake branch reports no update");

	assert.deepEqual(calls, ["fog", "projectiles", "realtime"], "no effects, no AdvanceTime");
	assert.equal(state.realTime, 1);
});
