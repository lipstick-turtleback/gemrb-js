// Pass-3 parity recheck (round 243): Overlay:Web (op 157). fx_set_web_state
// (FXOpcodes.cpp:5051) sets IE_WEB=1 + IE_HELD=1 + STATE_HELPLESS, FX_APPLIED.
// Unlike Hold/Stun, web ALSO sets STATE_HELPLESS, so the entangled target skips
// scripts as well as being immobile. No dedicated cure opcode — the effect
// expires by duration (FreeAction op 163 only clears movement modifiers).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	isImmobile,
	OPCODE_WEB,
	refreshActorEffects,
	Scriptable,
	STAT,
	STATE,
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
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	return a;
};
const cast = (target, effects, w = world) => applySpellEffects({}, spell(effects), 0, 0, target, w);

test("Web sets IE_WEB, IE_HELD and STATE_HELPLESS", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_WEB })]);
	assert.equal(target.stats.getStat(STAT.WEB), 1, "IE_WEB set");
	assert.equal(target.stats.getStat(STAT.HELD), 1, "IE_HELD set");
	assert.ok(target.stats.stateGet(STATE.HELPLESS), "STATE_HELPLESS set (script skip)");
});

test("Web makes the target immobile (IE_HELD feeds isImmobile)", () => {
	const target = makeActor();
	assert.equal(isImmobile(target), false);
	cast(target, [fx({ opcode: OPCODE_WEB })]);
	assert.equal(isImmobile(target), true);
});

test("Web stays queued (FX_APPLIED) and re-asserts on refresh", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_WEB, duration: 60 })]);
	const live = target.fxqueue.effects.find((f) => f.opcode === OPCODE_WEB);
	assert.ok(live);
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	refreshActorEffects(target, world);
	assert.equal(target.stats.getStat(STAT.HELD), 1, "re-asserted");
	assert.ok(target.stats.stateGet(STATE.HELPLESS));
});

test("Web expires by duration — state reverts after expiry + refresh", () => {
	const target = makeActor();
	// duration 2 s → absolute expiry at gameTime 0 + 2*15 = 30.
	cast(target, [fx({ opcode: OPCODE_WEB, duration: 2 })], { ...world, gameTime: 0 });
	assert.equal(target.stats.getStat(STAT.HELD), 1);
	// Advance past expiry; the tombstone pass re-applies once, then cleanup sweeps.
	refreshActorEffects(target, { ...world, gameTime: 31 });
	target.fxqueue.cleanup();
	refreshActorEffects(target, { ...world, gameTime: 32 });
	assert.equal(target.stats.getStat(STAT.HELD), 0, "IE_HELD reverted");
	assert.equal(target.stats.stateGet(STATE.HELPLESS), 0, "STATE_HELPLESS reverted");
	assert.equal(isImmobile(target), false, "mobile again");
});

test("a bare actor without a StatTable declines Web (no crash)", () => {
	const target = new Scriptable({ scriptName: "BARE" });
	target.hp = target.hpMax = 20;
	cast(target, [fx({ opcode: OPCODE_WEB })]);
	const live = (target.fxqueue?.effects ?? []).filter(
		(f) => f.opcode === OPCODE_WEB && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "no stats → NOT_APPLIED → tombstoned");
});
