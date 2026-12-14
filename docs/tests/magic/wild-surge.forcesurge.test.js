// SPDX-License-Identifier: GPL-2.0-or-later
// The one-shot forcesurge of docs/engine/mechanics/magic/wild-surge.md §"The one-shot
// forcesurge", through the real op-280 handler, the real queue matcher and the real
// `Actor.spellCast`:
//  - `ForceSurgeModifier` is `STAT_MOD_VAR(IE_FORCESURGE, MOD_ABSOLUTE)`, i.e.
//    `NewStat(IE_FORCESURGE, MOD_ABSOLUTE, Parameter2)` (EffectQueue.h:102): the value
//    written is the constant 1, Parameter1 is ignored, and Parameter2 is the modifier
//    *type* (MOD_ABSOLUTE = 1, Actor.h:63; an unknown type hits NewStat's default arm,
//    Actor.cpp:3453–3454);
//  - `SpellCast` consumes it: `Modified[IE_FORCESURGE] == 1` removes every live
//    ForceSurgeModifier whose *Parameter2* is 1 (Scriptable.cpp:1403–1407,
//    EffectQueue.cpp:1572–1585), which is what makes the record one-shot;
//  - the Parameter1 twin is a different matcher (`RemoveAllEffectsWithParam1`,
//    EffectQueue.cpp:1594–1598), so the two must not be swapped.
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	IE,
	OpcodeRegistry,
	SPLExtHeader,
	Spell,
} from "../../../packages/engine/src/index.js";

const FORCE_SURGE = 280;

/** A registry bound to the two surge-modifier opcodes. */
function registry() {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({ 280: "ForceSurgeModifier", 281: "WildSurgeModifier" });
	return reg;
}

/** Dispatch one opcode through the registry's own descriptor. */
function apply(reg, opcode, actor, fx = new Effect()) {
	const desc = reg.getOpcodeDesc(opcode);
	assert.ok(desc, `opcode ${opcode} must be registered`);
	return desc.fn(null, actor, fx);
}

const fxWith = (o) => Object.assign(new Effect(), o);

/** A real actor: `newStat` must be the engine's, not a stand-in. */
const actor = () =>
	new Actor({
		game: { time: { round_size: 90 } },
		getSpell: () => null,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
	});

test("op 280 writes the constant 1 and takes its mode from Parameter2 (EffectQueue.h:102)", () => {
	const reg = registry();
	// Parameter2 1 is MOD_ABSOLUTE (Actor.h:63) and the written value is the macro's
	// MOD_ABSOLUTE constant, not Parameter1: an absolute record resets the stat to 1.
	for (const parameter1 of [1, 5, 0]) {
		const a = actor();
		a.Modified[IE.IE_FORCESURGE] = 5;
		const res = apply(reg, FORCE_SURGE, a, fxWith({ Parameter1: parameter1, Parameter2: 1 }));
		assert.equal(res, FX_RESULT.APPLIED, `Parameter1 ${parameter1}`);
		assert.equal(a.getStat(IE.IE_FORCESURGE), 1, `Parameter1 ${parameter1}: 5 becomes 1, not 5+1`);
	}

	// Parameter2 0 is MOD_ADDITIVE (Actor.h:62), not "unset": the same constant is added.
	const additive = actor();
	additive.Modified[IE.IE_FORCESURGE] = 5;
	apply(reg, FORCE_SURGE, additive, fxWith({ Parameter1: 9, Parameter2: 0 }));
	assert.equal(additive.getStat(IE.IE_FORCESURGE), 6, "5 + 1, Parameter1 unused");

	// Parameter2 2 is MOD_PERCENT: base * 1 / 100, again not Parameter1.
	const percent = actor();
	percent.BaseStats[IE.IE_FORCESURGE] = 300;
	apply(reg, FORCE_SURGE, percent, fxWith({ Parameter1: 7, Parameter2: 2 }));
	assert.equal(percent.getStat(IE.IE_FORCESURGE), 3, "300 * 1 / 100");
});

/** A queue holding one live record per (Parameter1, Parameter2) pair. */
function queueWith(records) {
	const queue = new EffectQueue({
		roll: () => 0,
		resolveEffect: (ref) => (ref === "ForceSurgeModifier" ? FORCE_SURGE : -1),
	});
	for (const [parameter1, parameter2] of records) {
		queue.effects.push(
			Object.assign(new Effect(), {
				Opcode: FORCE_SURGE,
				Parameter1: parameter1,
				Parameter2: parameter2,
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
			}),
		);
	}
	return queue;
}

test("the queue's removal matchers: Parameter2 by default, Parameter1 on request", () => {
	// EffectQueue.cpp:1572–1585 removes on Parameter2; :1594–1598 is the Parameter1 twin.
	const byParam2 = queueWith([
		[5, 1],
		[1, 0],
	]);
	byParam2.removeAllEffectsWithParam(FORCE_SURGE, 1);
	assert.equal(byParam2.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "Parameter2 == 1");
	assert.equal(byParam2.effects[1].TimingMode, FX_DURATION.INSTANT_PERMANENT, "Parameter2 == 0");

	const byParam1 = queueWith([
		[5, 1],
		[1, 0],
	]);
	byParam1.removeAllEffectsWithParam1("ForceSurgeModifier", 5);
	assert.equal(byParam1.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "Parameter1 == 5");
	assert.equal(byParam1.effects[1].TimingMode, FX_DURATION.INSTANT_PERMANENT, "Parameter1 == 1");
});

/**
 * A caster that reaches `spellCast()` without a live game: one empty ext header, 90-tick
 * rounds, no casting glow (IE_AVATARREMOVAL), and a queue holding the surge records.
 */
function caster(records, forceSurge) {
	const spl = new Spell();
	spl.SpellType = 1; // IE_SPL_WIZARD
	spl.ext_headers = [new SPLExtHeader()];
	const a = new Actor({
		game: { time: { round_size: 90 } },
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
		resolveEffect: (ref) => (ref === "ForceSurgeModifier" ? FORCE_SURGE : -1),
	});
	a.Modified[IE.IE_AVATARREMOVAL] = 1;
	a.Modified[IE.IE_FORCESURGE] = forceSurge;
	a.SpellResRef = "TRACE";
	a.spellbook = { haveSpell: () => true };
	a.getCasterLevel = () => 6;
	a.fxqueue = queueWith(records);
	return a;
}

test("a cast at IE_FORCESURGE 1 spends the absolute record and only that one", () => {
	const spent = caster(
		[
			[1, 1],
			[5, 2],
		],
		1,
	);
	spent.spellCast(false, null, 1);
	assert.equal(spent.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "Parameter2 == 1");
	assert.equal(
		spent.fxqueue.effects[1].TimingMode,
		FX_DURATION.INSTANT_PERMANENT,
		"a percent record is not a forcesurge",
	);

	// The gate is the stat being exactly 1: 0 and 7 leave both records alone.
	for (const forceSurge of [0, 7]) {
		const kept = caster(
			[
				[1, 1],
				[5, 1],
			],
			forceSurge,
		);
		kept.spellCast(false, null, 1);
		assert.equal(kept.fxqueue.effects[0].TimingMode, FX_DURATION.INSTANT_PERMANENT);
		assert.equal(kept.fxqueue.effects[1].TimingMode, FX_DURATION.INSTANT_PERMANENT);
	}
});
