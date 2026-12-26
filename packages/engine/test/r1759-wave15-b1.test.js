// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-15 B1 (rows W15-01/02/03, pin W15-38): three laws that were dead in the port.
//
// The two feat arms passed a *name* to a function that indexes a bitfield by enum value, so
// the whole arm short-circuited; the accumulator summed an unsigned dword into a signed total.
// Each test asserts the law AND its control, so a re-introduced string/short-sum fails here.

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { EffectQueue, FX_RESULT } from "../src/core/EffectQueue.js";
import { DamageFlags } from "../src/core/Scriptable/Actor.js";
import { Feat } from "../src/includes/ie_feats.js";

/** `const IE_RESISTMAGIC = 18` (ie_stats.js); the resistance stat the MR arm reads. */
const RESIST_MAGIC = 18;

/** A queue whose seams are explicit: these three laws read nothing else. */
function queue(overrides = {}) {
	return new EffectQueue({
		iwd2fx: true,
		hasFeature: () => false,
		resolveEffect: ({ name }) => (name === "Damage" ? 4 : -1),
		getCasterObject: () => null,
		roll: () => 0,
		displayRollStringName: () => {},
		displayStringName: () => {},
		...overrides,
	});
}

/** An actor stub: `feats` are the set bits of the IE_FEATS block. */
function actor({ feats = new Set(), savingThrow = () => false, resist = 20 } = {}) {
	return {
		fxqueue: null,
		getGlobalID: () => 7,
		getSavingThrow: savingThrow,
		hasFeat: (idx) => feats.has(idx),
		getFeat: (idx) => (feats.has(idx) ? 1 : 0),
		getStat: (stat) => (stat === RESIST_MAGIC ? resist : 0),
		getName: () => "target",
	};
}

const damageFx = (parameter1 = 20) => ({
	Opcode: 4,
	TimingMode: FX_DURATION.INSTANT,
	Parameter1: parameter1,
	Parameter2: 0,
	SavingThrowType: 1,
	SavingThrowBonus: 0,
	IsSaveForHalfDamage: true,
	IsVariable: DamageFlags.FailForHalf,
	PrimaryType: 0,
	CasterLevel: 1,
});

test("W15-01 an IWD2 actor with ImprovedEvasion takes half of a failed half-save (EffectQueue.cpp:1071)", () => {
	// A failed save halves for FailForHalf (:1063–1066); the feat halves again (:1071).
	const withFeat = damageFx(20);
	queue().checkSaves(actor({ feats: new Set([Feat.ImprovedEvasion]) }), withFeat);
	assert.equal(
		withFeat.Parameter1,
		5,
		"20 → 10 (FailForHalf) → 5 (ImprovedEvasion); the arm used to be dead on a string name",
	);

	const withoutFeat = damageFx(20);
	queue().checkSaves(actor(), withoutFeat);
	assert.equal(withoutFeat.Parameter1, 10, "control: without the feat only FailForHalf applies");
});

test("W15-01b the evasion arm is IWD2-only (globals.iwd2fx gate, EffectQueue.cpp:1071)", () => {
	const fx = damageFx(20);
	queue({ iwd2fx: false }).checkSaves(actor({ feats: new Set([Feat.ImprovedEvasion]) }), fx);
	assert.equal(fx.Parameter1, 10, "a BG2 actor with the bit set is not an IWD2 evasion check");
});

test("W15-02 SpellPenetration raises the 3ed caster check by 2 per point (EffectQueue.cpp:973)", () => {
	const fx = () => ({
		CasterID: 99,
		TimingMode: FX_DURATION.INSTANT,
		CasterLevel: 16,
		RandomValue: 0,
	});
	// check = CasterLevel(16) + roll(0) + 2*feat(2) = 20, vs RESISTMAGIC 20 → not resisted.
	const caster = { getFeat: (idx) => (idx === Feat.SpellPenetration ? 2 : 0) };
	assert.equal(
		queue().checkMagicResistance(actor(), fx(), caster),
		-1,
		"penetration must lift the check to the resistance value (20 < 20 is false)",
	);

	// Control: without the feat check = 16 < 20 → resisted.
	const plain = { getFeat: () => 0 };
	assert.equal(
		queue().checkMagicResistance(actor(), fx(), plain),
		FX_RESULT.NOT_APPLIED,
		"control: no feat, no penetration, resisted",
	);
});

test("W15-03 bonusForParam2 accumulates Parameter1 as a signed int (EffectQueue.cpp:1942–1952)", () => {
	const q = queue();
	// -10 stored as an ieDword plus +3: upstream's `int sum += ieDword` wraps to -7.
	q.effects = [
		{ Opcode: 22, TimingMode: FX_DURATION.INSTANT, Parameter1: 0xfffffff6, Parameter2: 7 },
		{ Opcode: 22, TimingMode: FX_DURATION.INSTANT, Parameter1: 3, Parameter2: 7 },
	];
	assert.equal(q.bonusForParam2(22, 7), -7, "the unsigned field must sign-extend on the way in");
	// The sibling query already had the law; keep them consistent.
	assert.equal(q.maxParam1(22, false), -10, "maxParam1(positive=false) is the most negative bonus");
});
