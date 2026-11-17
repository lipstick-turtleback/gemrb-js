// Pass-3 parity recheck (round 254): Cure:Death (op 32) — Raise Dead / Resurrect.
// fx_cure_dead_state (FXOpcodes.cpp:2128, EFFECT_TAMING): if the target is dead,
// Resurrect (Actor::Resurrect, Actor.cpp:5455, ported as combat.js resurrectActor);
// FX_NOT_APPLIED (instant). Raise Dead leaves HP at 1 (:5471); a Resurrect spell
// sets max HP in a separate effect. The gap-review's old "57/58" numbers were wrong
// (0x39=Alignment:Change, 0x3a=DispelEffects); the real opcode is 0x20=32.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	die,
	FX_DURATION,
	IF_REALLYDIED,
	OPCODE_CURE_DEATH,
	resurrectActor,
	Scriptable,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: 15 } };
const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1,
	duration: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const spell = (effects) => ({
	name: "RAISEDEAD",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = (hp = 30) => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.hp = a.hpMax = hp;
	a.pos = { x: 0, y: 0 };
	a.x = 0;
	a.y = 0;
	return a;
};
const cast = (a, effects) => applySpellEffects(a, spell(effects), 0, 1, a, world);

test("op 32 resurrects a dead actor: HP 1, death flags cleared", () => {
	const a = makeActor();
	die(a);
	assert.equal(a.hp, 0);
	assert.ok(a.internalFlags & IF_REALLYDIED, "dead before");
	cast(a, [fx({ opcode: OPCODE_CURE_DEATH })]);
	assert.equal(a.hp, 1, "raise dead leaves 1 HP");
	assert.equal(a.internalFlags & IF_REALLYDIED, 0, "REALLYDIED cleared");
	assert.equal(a.dead, false, "no longer dead");
});

test("op 32 on a living actor does nothing", () => {
	const a = makeActor();
	cast(a, [fx({ opcode: OPCODE_CURE_DEATH })]);
	assert.equal(a.hp, 30, "living target untouched");
	assert.equal(a.internalFlags & IF_REALLYDIED, 0);
});

test("op 32 clears the STATE_DEAD bit", () => {
	const a = makeActor();
	die(a);
	a.stats.stateSet(STATE.DEAD);
	cast(a, [fx({ opcode: OPCODE_CURE_DEATH })]);
	assert.equal(a.stats.getStat(STAT.STATE_ID) & STATE.DEAD, 0, "STATE_DEAD cured");
});

test("resurrectActor repositions to a non-zero destPoint", () => {
	const a = makeActor();
	die(a);
	resurrectActor(a, { x: 120, y: 80 });
	assert.equal(a.x, 120);
	assert.equal(a.y, 80);
	assert.equal(a.hp, 1);
});

test("resurrectActor is a no-op on a living actor", () => {
	const a = makeActor();
	resurrectActor(a, { x: 50, y: 50 });
	assert.equal(a.hp, 30, "living actor unchanged");
	assert.equal(a.x, 0, "not repositioned");
});

test("a resurrected actor is targetable again (not really-dead)", () => {
	const a = makeActor();
	die(a);
	assert.ok(a.internalFlags & IF_REALLYDIED);
	cast(a, [fx({ opcode: OPCODE_CURE_DEATH })]);
	assert.equal((a.internalFlags ?? 0) & IF_REALLYDIED, 0, "GA_NO_DEAD would accept it");
	assert.equal(a.inCombat, false);
	assert.equal(a.currentTarget, null);
});
