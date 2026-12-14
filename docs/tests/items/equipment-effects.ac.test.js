// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/items/equipment-effects.md, §5 "Opcode 0 — AC". The page's numeric claims are
// about *sign*: a leather record with `p1 = −2` against missile and piercing is supposed to
// leave the wearer two points **worse** against arrows (LEAT01), a cloak's `+1` one point
// better (CLCK01), and a `p2 = 16` armor record can only clamp natural AC down. All of that
// depends on `ReverseToHit`, which BG2 sets (`unhardcoded/bg2/gemrb.ini:146` →
// `Actor.cpp:1673`), so the same record must land the other way round when the flag is off.
// Oracle: `FXOpcodes.cpp:980–1035`, `HandleBonus` at `:876–892`, per-type stats at
// `ie_stats.h:220–223` (3/4/5/6), `CombatInfo.cpp:88–94,154–170`.
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION } from "../../../packages/engine/src/core/Effect.js";
import { FX_RESULT } from "../../../packages/engine/src/core/EffectQueue.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { OpcodeRegistry } from "../../../packages/engine/src/core/OpcodeRegistry.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

const W = 0xffffffff >>> 0; // a stat stored as −1 reads back as 4294967295

/** A registry whose only bound opcode is 0 = ACVsDamageTypeModifier. */
function bench({ reverse = true, shield = null, twoHanded = false } = {}) {
	const ctx = {
		hasFeature: (f) => f === GFFlags.REVERSE_TOHIT && reverse,
		time: { round_size: 90 },
	};
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(new Map([[0, "ACVsDamageTypeModifier"]]));
	const actor = new Actor({ hasFeature: (f) => f === GFFlags.REVERSE_TOHIT && reverse });
	actor.registerDefaultPCFs();
	actor.InternalFlags |= 0x40;
	actor.inventory = {
		getShieldSlot: () => (shield ? 9 : -1),
		isSlotEmpty: () => false,
		getSlotItem: () => (twoHanded ? { Flags: 0x200 } : null),
	};
	const run = (p1, p2, timing = FX_DURATION.INSTANT, extra = {}) =>
		reg
			.getOpcodeDesc(0)
			.fn(
				null,
				actor,
				Object.assign(
					new Effect(),
					{ Opcode: 0, Parameter1: p1, Parameter2: p2, TimingMode: timing },
					extra,
				),
			);
	return { actor, run };
}

test("LEAT01's −2 against missile+piercing is two points WORSE under ReverseToHit (:1022–1033)", () => {
	const { actor, run } = bench({ reverse: true });
	assert.equal(run(-2, 2 | 4), FX_RESULT.PERMANENT);
	// SUB(−2) = +2 in the per-type stats: worse AC against arrows and spears
	assert.equal(actor.Modified[IE.IE_ACMISSILEMOD], 2);
	assert.equal(actor.Modified[IE.IE_ACPIERCINGMOD], 2);
	// untouched categories stay zero
	assert.equal(actor.Modified[IE.IE_ACCRUSHINGMOD], 0);
	assert.equal(actor.Modified[IE.IE_ACSLASHINGMOD], 0);
});

test("the same record ADDED without the flag: the stat wraps to 4294967294 (:876–890)", () => {
	const { actor, run } = bench({ reverse: false });
	run(-2, 2);
	assert.equal(actor.Modified[IE.IE_ACMISSILEMOD], W - 1, "−2 stored as an unsigned word");
	assert.notEqual(actor.Modified[IE.IE_ACMISSILEMOD], 2);
});

test("CLCK01's generic +1 improves AC by one (p2 = 0, CombatInfo.cpp:154–170)", () => {
	const { actor, run } = bench({ reverse: true });
	const before = actor.AC.GetTotal();
	assert.equal(run(1, 0), FX_RESULT.PERMANENT);
	assert.equal(actor.AC.GetTotal(), before - 1, "one point better, not worse");
	// and the generic branch writes no per-type stat
	assert.equal(actor.Modified[IE.IE_ACMISSILEMOD], 0);
});

test("a p2 = 16 armor record can only clamp natural AC down (:1003–1015)", () => {
	const timed = bench();
	timed.actor.AC.SetNatural(10);
	assert.equal(timed.run(8, 16), FX_RESULT.INSERT);
	assert.equal(timed.actor.AC.GetNatural(), 10, "timed: natural is untouched");
	assert.equal(timed.actor.AC.GetTotal(), 8, "the total is clamped to the record's 8");
	// a low total is left alone: armor never lifts AC above its own value
	const weak = bench();
	weak.actor.AC.SetNatural(3);
	weak.run(8, 16);
	assert.equal(weak.actor.AC.GetTotal(), 3);
	// the permanent arm writes the natural base instead
	const permanent = bench();
	permanent.actor.AC.SetNatural(10);
	permanent.run(8, 16, FX_DURATION.INSTANT_PERMANENT);
	assert.equal(permanent.actor.AC.GetNatural(), 8);
});

test("IsVariable with a shield equipped refuses the record (arrows cannot be deflected) (:983–991)", () => {
	const { actor, run } = bench({ shield: true });
	assert.equal(run(-2, 2, FX_DURATION.INSTANT, { IsVariable: 1 }), FX_RESULT.APPLIED);
	assert.equal(actor.Modified[IE.IE_ACMISSILEMOD], 0, "the shield short-circuit writes nothing");
	// without IsVariable the same record still lands
	run(-2, 2);
	assert.equal(actor.Modified[IE.IE_ACMISSILEMOD], 2);
	// and without a shield the variable record applies too
	const bare = bench();
	assert.equal(bare.run(-2, 2, FX_DURATION.INSTANT, { IsVariable: 1 }), FX_RESULT.PERMANENT);
	assert.equal(bare.actor.Modified[IE.IE_ACMISSILEMOD], 2);
});
