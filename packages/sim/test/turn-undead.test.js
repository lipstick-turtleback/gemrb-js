// Round 288: turn undead — fx_turn_undead (op 110, FXOpcodes.cpp:3683, BG2
// effects.ids 0x6e RetreatFrom2) + Actor::Turn (Actor.cpp:5387–5453). The
// IE_NOTURNABLE/self gate, the turn-level vs level+death/panic-mod thresholds
// (miscrule TURN_DEATH_LVL_MOD=7 / TURN_PANIC_LVL_MOD=3), destroy/panic/no-op.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	FX_RESULT,
	Game,
	GEN_HUMANOID,
	GEN_UNDEAD,
	IF_REALLYDIED,
	Scriptable,
	STAT,
	STATE,
	StatTable,
	TRIGGER_TURNEDBY,
	turnUndead,
} from "@grb/sim";

const isDead = (a) => ((a.internalFlags ?? 0) & IF_REALLYDIED) !== 0;

// rng 0 → the RAND(0,3) turn-level bonus rolls 0 (deterministic thresholds).
const setup = () => new Game({ rng: () => 0 });
const makeActor = ({ general = GEN_UNDEAD, level = 1, ea } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.GENERAL, general);
	a.level = level;
	a.hp = a.hpMax = 20;
	if (ea !== undefined) {
		a.stats.setBase(STAT.EA, ea);
		a.allegiance = ea;
	}
	return a;
};
const fx = (o) => ({
	opcode: 110,
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	duration: 60,
	resistance: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});

test("op 110 refuses a NOTURNABLE target", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID });
	const target = makeActor();
	target.stats.setBase(STAT.NOTURNABLE, 1);
	const effect = fx({ parameter1: 20 });
	effect.caster = cleric;
	const res = ensureFxqueue(target).applyEffectOnTarget(effect, target, g);
	assert.equal(res, FX_RESULT.NOT_APPLIED, "NOTURNABLE gate refuses");
	assert.ok(!isDead(target));
});

test("turnUndead destroys an undead at the death threshold", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID });
	const target = makeActor({ level: 1 });
	turnUndead(target, cleric, 8, g); // 8 >= 1 + 7
	assert.ok(isDead(target), "undead destroyed");
});

test("turnUndead panics an undead at the panic threshold", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID });
	const target = makeActor({ level: 1 });
	turnUndead(target, cleric, 4, g); // 4 >= 1 + 3, < 1 + 7
	assert.ok(!isDead(target));
	assert.ok(target.stats.getStat(STAT.STATE_ID) & STATE.PANIC, "undead panicked");
});

test("turnUndead does nothing below the panic threshold", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID });
	const target = makeActor({ level: 1 });
	turnUndead(target, cleric, 3, g); // 3 < 1 + 3
	assert.ok(!isDead(target));
	assert.equal(target.stats.getStat(STAT.STATE_ID) & STATE.PANIC, 0);
});

test("turnUndead ignores a non-undead for a good cleric", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID, ea: 2 });
	const target = makeActor({ general: GEN_HUMANOID, level: 1 });
	turnUndead(target, cleric, 20, g);
	assert.ok(!isDead(target));
	assert.equal(target.stats.getStat(STAT.STATE_ID) & STATE.PANIC, 0);
});

test("turnUndead adds the turnedby trigger", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID });
	cleric.globalId = 42;
	const target = makeActor({ level: 1 });
	turnUndead(target, cleric, 4, g);
	assert.ok(target.triggers.some((t) => t.id === TRIGGER_TURNEDBY && t.param1 === 42));
});

test("turnUndead with turnlevel 0 does nothing", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID });
	const target = makeActor({ level: 1 });
	turnUndead(target, cleric, 0, g);
	assert.ok(!isDead(target));
});

test("op 110 uses the caster's TURNUNDEADLEVEL when Parameter1 is 0", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID });
	cleric.stats.setBase(STAT.TURNUNDEADLEVEL, 8);
	const target = makeActor({ level: 1 });
	const effect = fx({ parameter1: 0 });
	effect.caster = cleric;
	ensureFxqueue(target).applyEffectOnTarget(effect, target, g);
	assert.ok(isDead(target), "caster turn level 8 >= 1 + 7 destroys");
});

test("op 110 self-target is refused", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_UNDEAD, level: 1 });
	cleric.stats.setBase(STAT.TURNUNDEADLEVEL, 20);
	const effect = fx({ parameter1: 0 });
	effect.caster = cleric;
	ensureFxqueue(cleric).applyEffectOnTarget(effect, cleric, g);
	assert.ok(!isDead(cleric), "self-turn refused");
});

test("an evil cleric controls (not destroys) an undead at the death threshold", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID, ea: 255 }); // evil
	const target = makeActor({ level: 1, ea: 255 });
	turnUndead(target, cleric, 8, g); // 8 >= 1 + 7
	assert.ok(!isDead(target), "controlled, not destroyed");
	const control = target.fxqueue.effects.find((f) => f.opcode === 241);
	assert.ok(control, "control_creature (op 241) effect queued");
	assert.equal(control.parameter1, GEN_UNDEAD, "GEN_UNDEAD race gate");
	assert.equal(control.parameter2, 3, "dire charm");
});

test("a good cleric still destroys an undead at the death threshold", () => {
	const g = setup();
	const cleric = makeActor({ general: GEN_HUMANOID, ea: 2 }); // good
	const target = makeActor({ level: 1, ea: 255 });
	turnUndead(target, cleric, 8, g);
	assert.ok(isDead(target), "good cleric destroys");
});
