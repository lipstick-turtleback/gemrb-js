// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spell-disruption.md §"Miscast chance and Spellcraft": the miscast
// chance is `Actor::GetSpellFailure` (Actor.cpp:2339–2363), a chain of unsigned additions that the
// page used to summarise without its per-game arm:
//   base = arcana ? IE_SPELLFAILUREMAGE : IE_SPELLFAILUREPRIEST        (:2341)
//   SS_DOMINATION            -> base += 100                           (:2342)
//   SS_DEAF                  -> base += 20; if (!third) base += 30    (:2346–2349)
//      i.e. 20 % on IWD2 and 50 % on every classic engine — the oracle's own comment says so
//   !arcana                  -> return base                           (:2350)
//   armor = GetTotalArmorFailure(); armor < feat ? 0 : armor -= feat  (:2352–2360)
//   return base + armor * 5                                           (:2361)
// Every term is `ieDword`, so the sum wraps: a stored negative base of −1 plus one point of armor
// penalty is a chance of 0, not of 4.
// Input seam: the two spell states and the armor/feat lookups are instance-level fixtures — the
// state machine that *sets* SS_DEAF/SS_DOMINATION belongs to the spell-state pages, and the armor
// total to the equipment page. The arithmetic and the edition branch are this page's law.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE, OpcodeParams } from "../../../packages/engine/src/index.js";

/** A real Actor with the three input seams replaced, and the two failure stats preset. */
function scene({ mage = 0, priest = 0, deaf = false, dominated = false, third = false } = {}) {
	const actor = new Actor({ roll: () => 1, getGameTime: () => 0 });
	actor.Modified[IE.IE_SPELLFAILUREMAGE] = mage;
	actor.Modified[IE.IE_SPELLFAILUREPRIEST] = priest;
	actor.third = third;
	actor.hasSpellState = (state) =>
		(state === OpcodeParams.SS_DEAF && deaf) || (state === OpcodeParams.SS_DOMINATION && dominated);
	actor.getTotalArmorFailure = () => 0;
	actor.getFeat = () => 0;
	return actor;
}

test("the mage and priest failure stats are separate bases (Actor.cpp:2341)", () => {
	const actor = scene({ mage: 25, priest: 10 });
	assert.equal(actor.getSpellFailure(true), 25);
	assert.equal(actor.getSpellFailure(false), 10);
	// the armor arm is wizard-only, so the priest base is returned before any armor work (:2350)
	actor.getTotalArmorFailure = () => 4;
	assert.equal(actor.getSpellFailure(false), 10, "no armor term for a priest spell");
	assert.equal(actor.getSpellFailure(true), 45, "25 + 4 × 5");
});

test("domination adds a flat 100 to either base (Actor.cpp:2342)", () => {
	const actor = scene({ mage: 25, priest: 10, dominated: true });
	assert.equal(actor.getSpellFailure(true), 125);
	assert.equal(actor.getSpellFailure(false), 110);
});

test("deafness is 20 % on IWD2 and 50 % everywhere else (Actor.cpp:2346–2349)", () => {
	// the oracle's comment: \"IWD2 has this as 20, other games as 50\"
	const classic = scene({ mage: 0, deaf: true, third: false });
	assert.equal(classic.getSpellFailure(true), 50);
	const iwd2 = scene({ mage: 0, deaf: true, third: true });
	assert.equal(iwd2.getSpellFailure(true), 20);
	// and it stacks with domination
	const both = scene({ mage: 5, deaf: true, dominated: true, third: false });
	assert.equal(both.getSpellFailure(true), 155);
});

test("Armored Arcana is a threshold on the armor total, then 5 % per remaining point (2352–2361)", () => {
	const actor = scene({ mage: 0, third: true });
	actor.getTotalArmorFailure = () => 3;

	actor.getFeat = () => 0;
	assert.equal(actor.getSpellFailure(true), 15, "3 points at 5 % each");
	actor.getFeat = () => 3;
	assert.equal(actor.getSpellFailure(true), 0, "armor == feat leaves nothing");
	actor.getFeat = () => 5;
	assert.equal(
		actor.getSpellFailure(true),
		0,
		"armor < feat pins the term to zero, never negative",
	);
	// the base still adds on top
	const withBase = scene({ mage: 10, third: true });
	withBase.getTotalArmorFailure = () => 2;
	withBase.getFeat = () => 1;
	assert.equal(withBase.getSpellFailure(true), 15, "10 + (2 − 1) × 5");
});

test("the sum is ieDword: a negative stored base plus an equal penalty wraps to zero", () => {
	const actor = scene({ mage: 0xffffffff, third: true }); // −1 as an ieDword
	actor.getTotalArmorFailure = () => 1; // +5 after the five-point multiplier
	assert.equal(actor.getSpellFailure(true), 4, "−1 + 5 = 4 — the terms are additive, not a clamp");
	actor.getTotalArmorFailure = () => 0;
	assert.equal(actor.getSpellFailure(true), 0xffffffff, "a bare negative base stays unsigned");
	// the published wrap case, built exactly: base 0xfffffffb (−5) + one armor point of 5 = 0
	const exact = scene({ mage: 0xfffffffb, third: true });
	exact.getTotalArmorFailure = () => 1;
	assert.equal(exact.getSpellFailure(true), 0, "0xfffffffb + 5 wraps to exactly 0");
});
