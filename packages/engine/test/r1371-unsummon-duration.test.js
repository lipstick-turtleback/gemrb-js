// r1371 — CreateUnsummonEffect's ABSOLUTE-duration unprepare (EffectQueue.cpp:400–403):
// Duration and GameTime are ieDword, so (Duration - GameTime) wraps UNSIGNED and the
// division is unsigned truncation — not Math.floor of a negative JS number.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { EffectQueue } from "../src/core/EffectQueue.js";

const mkQueue = (gameTime) =>
	new EffectQueue({
		getGameTime: () => gameTime,
		defaultTicksPerSec: 15,
		resolveEffect: () => 300,
	});

test("r1371 unsummon unprepare: normal case truncs (EffectQueue.cpp:402)", () => {
	const q = mkQueue(100);
	const fx = new Effect();
	fx.TimingMode = FX_DURATION.ABSOLUTE;
	fx.Duration = 400;
	const out = q.createUnsummonEffect(fx);
	// (400 - 100) / 15 = 20 exact
	assert.equal(out.Duration, 20);
	assert.equal(out.TimingMode, FX_DURATION.DELAY_PERMANENT);
	assert.equal(out.Resource, "SPGFLSH1");
});

test("r1371 unsummon unprepare: unsigned wrap when GameTime > Duration (ieDword math)", () => {
	const q = mkQueue(400);
	const fx = new Effect();
	fx.TimingMode = FX_DURATION.ABSOLUTE;
	fx.Duration = 100;
	const out = q.createUnsummonEffect(fx);
	// C++: (ieDword)(100 - 400) = 0xFFFFFF9C = 4294967196; / 15 = 286331146 (trunc)
	assert.equal(
		out.Duration,
		Math.trunc(4294966996 / 15),
		"wraps unsigned, not floor(-300/15) = -20",
	);
	assert.equal(out.Duration, 286331133); // (100-400)>>>0 = 4294966996, /15 truncs
});

test("r1371 unsummon unprepare: fractional positive result truncs toward zero", () => {
	const q = mkQueue(0);
	const fx = new Effect();
	fx.TimingMode = FX_DURATION.ABSOLUTE;
	fx.Duration = 100;
	fx.Resource3 = "X";
	const out = q.createUnsummonEffect(fx);
	assert.equal(out.Duration, Math.trunc(100 / 15), "6, not 7");
	assert.equal(out.Resource, "X", "Resource3 kept when set");
	// non-INSTANT_LIMITED effects are not unsummoned
	const noAbs = new Effect();
	noAbs.TimingMode = FX_DURATION.DELAY_PERMANENT; // low byte != INSTANT_LIMITED(0)
	assert.equal(q.createUnsummonEffect(noAbs), null);
});
