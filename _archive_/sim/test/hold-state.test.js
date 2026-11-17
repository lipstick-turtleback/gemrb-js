// Pass-3 parity recheck (round 240): State:Hold (op 175) / State:Hold2 (op 185) /
// Cure:Hold (op 162). fx_hold_creature (FXOpcodes.cpp:5346) gates on match_ids
// then STAT_SET(IE_HELD,1) — IE_HELD feeds isImmobile (no movement, auto-hit),
// and like Stun does not set STATE_HELPLESS. fx_cure_hold_state (:5124) removes
// the hold EFFECTS (op175 + op109, but NOT op185 — upstream quirk) so IE_HELD
// clears on the next refresh. match_ids (EffectQueue.cpp:180) is the IDS gate.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	IF_REALLYDIED,
	isImmobile,
	matchIds,
	OPCODE_CURE_HOLD,
	OPCODE_HOLD,
	OPCODE_HOLD2,
	refreshActorEffects,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const TPS = 15;
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS } };

const fx = (o) => ({
	target: 2,
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	resistance: 1,
	duration: 60,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	resource: "",
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	isSaveForHalfDamage: 0,
	...o,
});
const spell = (effects) => ({
	name: "SPECTEST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [
		{
			form: 1,
			hostile: 0,
			location: 2,
			target: 2,
			targetNumber: 1,
			range: 10,
			requiredLevel: 0,
			castingTime: 0,
			featureCount: effects.length,
			effects,
		},
	],
});
const makeActor = () => {
	const a = { stats: new StatTable() };
	a.hp = a.hpMax = 20;
	return a;
};
const cast = (target, effects, w = world) => applySpellEffects({}, spell(effects), 0, 0, target, w);

test("Hold (value 0, no IDS restriction) sets IE_HELD and makes the target immobile", () => {
	const target = makeActor();
	assert.equal(isImmobile(target), false);
	cast(target, [fx({ opcode: OPCODE_HOLD })]); // parameter1/2 = 0 → match_ids true
	assert.equal(target.stats.getStat(STAT.HELD), 1, "IE_HELD set");
	assert.equal(isImmobile(target), true);
});

test("Hold stays queued (FX_APPLIED) and re-asserts IE_HELD on refresh", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_HOLD, duration: 60 })]);
	const live = target.fxqueue.effects.find((f) => f.opcode === OPCODE_HOLD);
	assert.ok(live);
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	refreshActorEffects(target, world);
	assert.equal(target.stats.getStat(STAT.HELD), 1, "re-asserted");
});

test("Hold declines a dead target (FXOpcodes.cpp:5351)", () => {
	const target = new Scriptable({ scriptName: "DEAD" });
	target.stats = new StatTable();
	target.hp = target.hpMax = 20;
	target.internalFlags = IF_REALLYDIED;
	cast(target, [fx({ opcode: OPCODE_HOLD })]);
	assert.equal(target.stats.getStat(STAT.HELD), 0);
});

test("Hold gated by match_ids: race match applies, mismatch declines", () => {
	const target = makeActor();
	target.stats.setBase(STAT.RACE, 4); // e.g. RACE 4
	// table 4 = RACE, value 4 → match.
	cast(target, [fx({ opcode: OPCODE_HOLD, parameter1: 4, parameter2: 4 })]);
	assert.equal(target.stats.getStat(STAT.HELD), 1, "matching race held");
	// A second hold targeting a different race declines (already held, but the
	// new effect itself must not stick).
	const other = makeActor();
	other.stats.setBase(STAT.RACE, 7);
	cast(other, [fx({ opcode: OPCODE_HOLD, parameter1: 4, parameter2: 4 })]);
	assert.equal(other.stats.getStat(STAT.HELD), 0, "mismatching race not held");
});

test("Cure:Hold removes the hold effect; IE_HELD clears on refresh", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_HOLD, duration: 60 })]);
	assert.equal(target.stats.getStat(STAT.HELD), 1);
	cast(target, [fx({ opcode: OPCODE_CURE_HOLD, timingMode: FX_DURATION.INSTANT_PERMANENT })]);
	const live = target.fxqueue.effects.filter(
		(f) => f.opcode === OPCODE_HOLD && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "hold effect tombstoned");
	refreshActorEffects(target, world);
	assert.equal(target.stats.getStat(STAT.HELD), 0, "IE_HELD cleared");
	assert.equal(isImmobile(target), false, "mobile again");
});

test("Cure:Hold does NOT remove State:Hold2 (op 185) — upstream quirk (FXOpcodes.cpp:5127)", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_HOLD2, duration: 60 })]);
	assert.equal(target.stats.getStat(STAT.HELD), 1);
	cast(target, [fx({ opcode: OPCODE_CURE_HOLD, timingMode: FX_DURATION.INSTANT_PERMANENT })]);
	refreshActorEffects(target, world);
	assert.equal(target.stats.getStat(STAT.HELD), 1, "Hold2 survives Cure:Hold");
});

test("matchIds: value 0 always matches; alignment uses two 4-bit bands", () => {
	const target = makeActor();
	assert.equal(matchIds(target, 4, 0), true, "value 0 = no restriction");
	target.stats.setBase(STAT.ALIGNMENT, 0x32); // low nibble 2, high nibble 3
	assert.equal(matchIds(target, 8, 0x02), true, "low band matches");
	assert.equal(matchIds(target, 8, 0x30), true, "high band matches");
	assert.equal(matchIds(target, 8, 0x32), true, "both bands match");
	assert.equal(matchIds(target, 8, 0x01), false, "low band mismatch");
	assert.equal(matchIds(target, 8, 0x10), false, "high band mismatch");
	// class (5) / classmask (9) are unported → no match.
	assert.equal(matchIds(target, 5, 1), false);
	assert.equal(matchIds(target, 9, 1), false);
});
