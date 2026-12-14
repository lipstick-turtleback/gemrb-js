// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the tick numbers in docs/engine/mechanics/verification/worked-examples.md
// §"Casting, saves, and recurring effects" (the poison/regeneration paragraph)
// against fx_set_regenerating_state (plugins/FXOpcodes/FXOpcodes.cpp:3478–3537):
//   * FirstApply records the deadline Parameter5 = gameTime + Parameter1 × timeStep
//     (:3488–3508), so a one-second effect applied at tick 30 records 45;
//   * the guard is `nextHeal >= gameTime → skip` (:3493–3494), i.e. strict: the
//     heal lands on 46, not on 45;
//   * the next deadline is set from the tick that healed (:3507), so 46 → 61 and
//     the following heal is 62.
// The one-second cadence is Parameter1 = 1 with Parameter4 = 0 on a 15-tick clock
// (:3485); target.GetAdjustedTime is the identity here, which is what the
// unmodified-actor case means. The poison half of the same paragraph gates on
// `GameTime % timeStep == 0` (:1960) inside fx_set_poisoned_state, whose body also
// constructs a nested effect — that half stays unpinned (named in the page).
import assert from "node:assert/strict";
import test from "node:test";
import { FX_RESULT } from "../../../packages/engine/src/core/EffectQueue.js";
import { OpcodeParams } from "../../../packages/engine/src/includes/opcode_params.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

const TICKS_PER_SEC = 15;

/** The clock ctx: 15 ticks/s, 6-second rounds (gametime.2da ROUND_SECONDS). */
function clock(gameTime) {
	return {
		time: { defaultTicksPerSec: TICKS_PER_SEC, round_sec: 6, rounds_per_turn: 4 },
		game: { gameTime },
		hasFeature: () => false,
	};
}

/** A target that records heals; GetAdjustedTime is the identity for an unmodified actor. */
function target() {
	return {
		heals: [],
		Timers: { checkHP: 0 },
		getAdjustedTime: (ticks) => ticks,
		newBase(stat, amount, mode) {
			this.heals.push({ stat, amount, mode });
		},
		addPortraitIcon() {},
	};
}

/** One call of the real handler, as the effect queue would dispatch it. */
function apply(ctx, tgt, fx) {
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Regenerating");
	assert.ok(desc, "State:Regenerating is registered");
	return desc.fn(null, tgt, fx);
}

function oneSecondFx() {
	return {
		Parameter1: 1,
		Parameter2: OpcodeParams.RPD_SECONDS,
		Parameter3: 0,
		Parameter4: 0,
		Parameter5: 0,
		FirstApply: true,
		IsVariable: 0,
	};
}

test("a one-second regeneration applied at tick 30 records deadline 45 (FXOpcodes.cpp:3507)", () => {
	const ctx = clock(30);
	const tgt = target();
	const fx = oneSecondFx();
	assert.equal(apply(ctx, tgt, fx), FX_RESULT.APPLIED);
	assert.equal(fx.Parameter5, 45, "30 + 1 × 15");
	assert.deepEqual(tgt.heals, [], "FirstApply never heals (:3528–3531)");
});

test("the deadline guard is strict: no heal on 45, one on 46 (FXOpcodes.cpp:3493–3494)", () => {
	const ctx = clock(45);
	const tgt = target();
	const fx = oneSecondFx();
	fx.FirstApply = false;
	fx.Parameter5 = 45;
	assert.equal(apply(ctx, tgt, fx), FX_RESULT.APPLIED);
	assert.deepEqual(tgt.heals, [], "45 >= 45 → skipped, so the deadline itself does not heal");
	assert.equal(fx.Parameter5, 45, "a skipped call leaves the deadline alone");

	ctx.game.gameTime = 46;
	assert.equal(apply(ctx, tgt, fx), FX_RESULT.APPLIED);
	assert.deepEqual(
		tgt.heals,
		[{ stat: 0, amount: 1, mode: 0 }],
		"46 > 45 heals Parameter3 ?: 1 into IE_HITPOINTS, which stats.ids numbers 0",
	);
	assert.equal(fx.Parameter5, 61, "the next deadline is 46 + 15");
});

test("the following heal is 62, not 61 (FXOpcodes.cpp:3493, :3507)", () => {
	const ctx = clock(61);
	const tgt = target();
	const fx = oneSecondFx();
	fx.FirstApply = false;
	fx.Parameter5 = 61;
	apply(ctx, tgt, fx);
	assert.deepEqual(tgt.heals, [], "61 >= 61 → skipped");

	ctx.game.gameTime = 62;
	apply(ctx, tgt, fx);
	assert.equal(tgt.heals.length, 1, "62 is the next heal");
	assert.equal(fx.Parameter5, 77, "62 + 15");
});

test("the cadence multiplier scales the step, not the deadline (FXOpcodes.cpp:3485)", () => {
	// Parameter4 = 2 is a two-second cadence: 2 × 15 = 30 ticks per heal.
	const ctx = clock(30);
	const tgt = target();
	const fx = oneSecondFx();
	fx.Parameter4 = 2;
	apply(ctx, tgt, fx);
	assert.equal(fx.Parameter5, 60, "30 + 1 × (2 × 15)");
});
