// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the ToHitStats object and op 54 that mechanics/characters/stat-modifiers.md
// describes: SetBase writes BaseStats[IE_TOHIT] (CombatInfo.cpp:228–235),
// RefreshTotal mirrors the sum into Modified[IE_TOHIT] (:207–214), HandleFxBonus
// negates under ReverseToHit (:278–294), and fx_to_hit_modifier's three branches
// (FXOpcodes.cpp:2551–2579) including the unsigned wrap in MOD_PERCENT (:2570).
// Literal vectors only: the expectation is computed from the arithmetic in the
// comment beside it, never by re-running the same method twice.
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "../../../packages/engine/src/core/Effect.js";
import { FX_RESULT } from "../../../packages/engine/src/core/EffectQueue.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { MOD_TYPE } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { ToHitStats } from "../../../packages/engine/src/core/Scriptable/CombatInfo.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

/** An owner whose only job is to answer Actor::IsReverseToHit(). */
function ownerOf({ reverse = true, third = false } = {}) {
	const stats = { Modified: new Array(256).fill(0), BaseStats: new Array(256).fill(0) };
	stats.svc = () => ({ hasFeature: (f) => (f === GFFlags.REVERSE_TOHIT ? reverse : third) });
	return stats;
}

function withOwner(bonuses = {}, options = {}) {
	const owner = ownerOf(options);
	const toHit = new ToHitStats({ hasFeature: () => Boolean(options.third) });
	toHit.setOwner(owner);
	for (const [setter, value] of Object.entries(bonuses)) toHit[setter](value);
	return { toHit, owner };
}

test("SetBase writes IE_TOHIT into BaseStats and RefreshTotal mirrors the sum into Modified", () => {
	const { toHit, owner } = withOwner();
	toHit.SetBase(17);
	assert.equal(toHit.GetBase(), 17);
	assert.equal(
		owner.BaseStats[IE.IE_TOHIT],
		17,
		"SetBase is the only writer of BaseStats[IE_TOHIT]",
	);
	assert.equal(toHit.GetTotal(), 17);
	// 17 + 2 (weapon) + 1 (proficiency) + 2 (ability) − 3 (generic) + 1 (fx) = 20
	toHit.SetWeaponBonus(2);
	toHit.SetProficiencyBonus(1);
	toHit.SetAbilityBonus(2);
	toHit.SetGenericBonus(-3);
	toHit.SetFxBonus(1);
	assert.equal(toHit.GetTotal(), 20);
	assert.equal(owner.Modified[IE.IE_TOHIT], 20, "RefreshTotal mirrors the total, not the base");
	// ResetAll zeroes every bonus line but keeps the base (CombatInfo.cpp:216–226)
	toHit.ResetAll();
	assert.equal(toHit.GetTotal(), 17);
	assert.equal(owner.Modified[IE.IE_TOHIT], 17);
});

test("HandleFxBonus negates the mod under ReverseToHit, keeps it otherwise", () => {
	const rev = withOwner({}, { reverse: true }).toHit;
	rev.SetBase(17);
	rev.HandleFxBonus(2, true);
	assert.equal(rev.GetBase(), 15, "permanent +2 lowers a THAC0 base to 15");
	rev.HandleFxBonus(2, false);
	assert.equal(rev.GetTotal(), 13, "15 − 2 transient");
	assert.equal(rev.boni.fxBonus, -2);

	const plain = withOwner({}, { reverse: false }).toHit;
	plain.SetBase(17);
	plain.HandleFxBonus(2, true);
	assert.equal(plain.GetBase(), 19, "a bonus-form game raises the base");
	plain.HandleFxBonus(2, false);
	assert.equal(plain.GetTotal(), 21);
	assert.equal(plain.boni.fxBonus, 2);
});

test("op 54 ADDITIVE and ABSOLUTE go through the same HandleFxBonus/SetBase pair", () => {
	const desc = buildFxOpcodes().find((d) => d.name === "ToHitModifier");
	assert.equal(desc.opcode, -1, "bound from effects.ids, like every other opcode");
	const { toHit } = withOwner({}, { reverse: true });
	toHit.SetBase(17);
	// MOD_ADDITIVE (0), permanent: base − 2
	assert.equal(
		desc.fn(
			null,
			{ ToHit: toHit },
			{ Parameter1: 2, Parameter2: 0, TimingMode: FX_DURATION.INSTANT_PERMANENT },
		),
		FX_RESULT.PERMANENT,
	);
	assert.equal(toHit.GetBase(), 15);
	// MOD_ABSOLUTE (1), permanent: the literal p1 replaces the base
	assert.equal(
		desc.fn(
			null,
			{ ToHit: toHit },
			{ Parameter1: 9, Parameter2: 1, TimingMode: FX_DURATION.INSTANT_PERMANENT },
		),
		FX_RESULT.PERMANENT,
	);
	assert.equal(toHit.GetBase(), 9);
	// MOD_ABSOLUTE, transient: fx = p1 − base = 9 − 9 = 0, so the threshold stays 9
	toHit.SetBase(17);
	assert.equal(
		desc.fn(null, { ToHit: toHit }, { Parameter1: 9, Parameter2: 1, TimingMode: 0 }),
		FX_RESULT.PERMANENT,
	);
	assert.equal(toHit.boni.fxBonus, -8, "9 − 17: the transient slot carries the delta");
	assert.equal(toHit.GetTotal(), 9, "17 − 8 = 9 — the net threshold lands on p1");
});

test("op 54 MOD_PERCENT truncates and wraps the product like C++ int * ieDword", () => {
	const desc = buildFxOpcodes().find((d) => d.name === "ToHitModifier");
	const { toHit } = withOwner({}, { reverse: true });
	toHit.SetBase(17);
	// 200% of 17 = 34, and SetBase(percentage) is literal (not base + percentage)
	desc.fn(
		null,
		{ ToHit: toHit },
		{ Parameter1: 200, Parameter2: 2, TimingMode: FX_DURATION.INSTANT_PERMANENT },
	);
	assert.equal(toHit.GetBase(), 34);
	// The wrap vector: 17 * 2^31 = 36 507 222 016, which mod 2^32 is 2 147 483 648;
	// /100 = 21 474 836.48, truncated to 21 474 836. A float multiply would give
	// 365 072 220 — the unsigned promote is what makes the two differ.
	toHit.SetBase(17);
	desc.fn(
		null,
		{ ToHit: toHit },
		{ Parameter1: -2147483648, Parameter2: 2, TimingMode: FX_DURATION.INSTANT_PERMANENT },
	);
	assert.equal(toHit.GetBase(), 21474836);
	// The same percentage, transient: fx = 21 474 836 − 17
	toHit.SetBase(17);
	desc.fn(null, { ToHit: toHit }, { Parameter1: -2147483648, Parameter2: 2, TimingMode: 0 });
	assert.equal(toHit.boni.fxBonus, 21474819);
});

test("an unowned ToHitStats never writes a stat bag, and MOD_TYPE is the oracle numbering", () => {
	const toHit = new ToHitStats({ hasFeature: () => false });
	toHit.SetBase(12); // no Owner yet — must not throw
	assert.equal(toHit.GetBase(), 12);
	assert.equal(toHit.GetTotal(), 12);
	// The three ids fxToHit switches on are upstream's MOD_* numbering
	assert.equal(MOD_TYPE.ADDITIVE, 0);
	assert.equal(MOD_TYPE.ABSOLUTE, 1);
	assert.equal(MOD_TYPE.PERCENT, 2);
});
