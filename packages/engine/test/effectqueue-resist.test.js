// Wave-3 faithful port pins: EffectQueue resistance pipeline + AddEffect
// target dispatch + AddAllEffects (round 327).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";

import {
	addLogWriter,
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	getMainLogLevel,
	LogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

// Minimal Actor-like target for the resistance pipeline.
function mkTarget(o = {}) {
	return {
		Type: 0,
		Pos: { x: 0, y: 0, isZero: () => false },
		InParty: o.InParty ?? false,
		fxqueue: new EffectQueue(),
		getSafeStat: (id) => o.stats?.[id] ?? 0,
		getStat: (id) => o.stats?.[id] ?? 0,
		getBase: (id) => o.stats?.[id] ?? 0,
		getXPLevel: () => o.level ?? 5,
		hasSpellState: (ss) => (o.spellStates ?? []).includes(ss),
		rollSaves: () => {},
		getGlobalID: () => o.id ?? 1,
		setSourcePosition: () => {},
	};
}

test("DEF-1: decreasing charges takes an unsigned amount (EffectQueue.cpp:1823–1839)", () => {
	const target = mkTarget();
	target.fxqueue.addEffect(fx({ Opcode: 200, Parameter1: 5 }));
	assert.equal(target.fxqueue.decreaseParam1OfEffect(200, -1), true);
	assert.equal(target.fxqueue.effects[0].Parameter1, 0);
});

test("DEF-3: the spell immunity trace omits any casing of the detect resref (EffectQueue.cpp:801–808)", () => {
	const target = mkTarget();
	target.fxqueue.services = {
		resolveEffect: (ref) => (ref.name === "Protection:Spell2" ? 206 : -1),
	};
	target.fxqueue.addEffect(fx({ Opcode: 206, Resource: "DETECT" }));
	target.fxqueue.addEffect(fx({ Opcode: 206, Resource: "OTHERSPL" }));
	const queue = new EffectQueue();
	const messages = [];
	const writer = { writeLogMessage: (msg) => messages.push(msg.message), flush() {} };
	const previous = getMainLogLevel();
	toggleLogging(true);
	addLogWriter(writer);
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		assert.equal(queue.checkType(target, fx({ SourceRef: "DeTeCt" })), 0);
		assert.equal(queue.checkType(target, fx({ SourceRef: "otherSpl" })), 0);
		assert.deepEqual(messages, ["Resisted by spell immunity2 (otherSpl)"]);
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
});

test("CheckProbability d100 window (EffectQueue.cpp:736–744)", () => {
	const q = new EffectQueue();
	assert.ok(
		q.checkProbability(fx({ RandomValue: 50, ProbabilityRangeMin: 0, ProbabilityRangeMax: 100 })),
	);
	assert.ok(
		!q.checkProbability(fx({ RandomValue: 5, ProbabilityRangeMin: 10, ProbabilityRangeMax: 100 })),
	);
	assert.ok(
		!q.checkProbability(fx({ RandomValue: 95, ProbabilityRangeMin: 0, ProbabilityRangeMax: 90 })),
	);
	assert.ok(
		q.checkProbability(fx({ RandomValue: 50, ProbabilityRangeMin: 50, ProbabilityRangeMax: 50 })),
		"inclusive bounds",
	);
});

test("CheckLevel min/max + DICED preroll (EffectQueue.cpp:695–733)", () => {
	const q = new EffectQueue({
		opcodeFlags: () => 0,
		roll: (_d, _s, adj) => adj + 7, // deterministic dice
	});
	const t = mkTarget({ level: 5 });
	// min level resisted
	assert.ok(q.checkLevel(t, fx({ Target: 2, MinAffectedLevel: 6 })), "level 5 < min 6 → resisted");
	// max level resisted
	assert.ok(q.checkLevel(t, fx({ Target: 2, MaxAffectedLevel: 4 })), "level 5 > max 4 → resisted");
	// in range
	assert.ok(!q.checkLevel(t, fx({ Target: 2, MinAffectedLevel: 1, MaxAffectedLevel: 10 })));
	// SELF target skips level check
	assert.ok(!q.checkLevel(t, fx({ Target: 1, MinAffectedLevel: 99 })));
	// DICED: rolls Parameter1, no resistance
	const d = fx({ Target: 2, Parameter1: 0, DiceThrown: 2, DiceSides: 6, Opcode: 12 });
	const q2 = new EffectQueue({
		opcodeFlags: () => 1 /* EFFECT_DICED */,
		roll: (dice, _sides, adj) => adj + dice * 3,
	});
	assert.ok(!q2.checkLevel(t, d));
	assert.equal(d.Parameter1, 6, "dice rolled into Parameter1 (0 + 2×3)");
});

test("SV-3: PST diced effects match the NEG prefix case-insensitively (EffectQueue.cpp:695–709)", () => {
	const q = new EffectQueue({
		opcodeFlags: () => EFFECT_FLAGS.DICED,
		hasFeature: (flag) => flag === GFFlags.SAVE_FOR_HALF,
		roll: () => 1,
	});
	const neg = fx({ Resource: "nEg01" });
	q.checkLevel(null, neg);
	assert.equal(neg.IsSaveForHalfDamage, 0);
	const other = fx({ Resource: "POS01" });
	q.checkLevel(null, other);
	assert.equal(other.IsSaveForHalfDamage, 1);
});

test("SV-3: dice count and result use their unsigned fields (EffectQueue.cpp:695–701)", () => {
	const rolls = [];
	const q = new EffectQueue({
		opcodeFlags: () => EFFECT_FLAGS.DICED,
		roll: (dice, sides, adjustment) => {
			rolls.push([dice, sides, adjustment]);
			return -2;
		},
	});
	const record = fx({
		IsVariable: 1,
		DiceThrown: 0xffffffff,
		CasterLevel: 2,
		DiceSides: 6,
		Parameter1: 0xfffffffd,
	});
	q.checkLevel(null, record);
	assert.deepEqual(rolls, [[1, 6, -3]]);
	assert.equal(record.DiceThrown, 1);
	assert.equal(record.Parameter1, 0xfffffffe);
});

test("CheckOpcodeImmunity: op 101 → NOT_APPLIED, iwd2 → ABORT (EffectQueue.cpp:746–762)", () => {
	// target has a Protection:Opcode (101) effect with param2 = 12
	const t = mkTarget();
	t.fxqueue.addEffect(fx({ Opcode: 101, Parameter2: 12, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	const q = new EffectQueue({
		resolveEffect: (ref) =>
			ref.name === "Protection:Opcode" ? 101 : ref.name === "Protection:Opcode2" ? 226 : -1,
	});
	assert.equal(q.checkOpcodeImmunity(fx({ Opcode: 12 }), t), FX_RESULT.NOT_APPLIED);
	// immunity2 → ABORT
	const t2 = mkTarget();
	t2.fxqueue.addEffect(
		fx({ Opcode: 226, Parameter2: 12, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	assert.equal(q.checkOpcodeImmunity(fx({ Opcode: 12 }), t2), FX_RESULT.ABORT);
	// no immunity
	assert.equal(q.checkOpcodeImmunity(fx({ Opcode: 99 }), t), -1);
});

test("CheckResistances: probability → level → antimagic → MR → saves (EffectQueue.cpp:1078–1115)", () => {
	// fails probability
	const q1 = new EffectQueue({ opcodeFlags: () => 0 });
	assert.equal(
		q1.checkResistances(
			fx({ Target: 2, RandomValue: 5, ProbabilityRangeMin: 50, ProbabilityRangeMax: 100 }),
			mkTarget(),
		),
		FX_RESULT.NOT_APPLIED,
	);
	// no target → -1 (not resisted)
	const q2 = new EffectQueue({
		opcodeFlags: () => 2 /* NO_LEVEL_CHECK */,
		resolveEffect: () => -1,
	});
	assert.equal(q2.checkResistances(fx({ RandomValue: 50, ProbabilityRangeMax: 100 }), null), -1);
	// SS_ANTIMAGIC → -1
	const q3 = new EffectQueue({ opcodeFlags: () => 2, resolveEffect: () => -1 });
	assert.equal(
		q3.checkResistances(
			fx({ RandomValue: 50, ProbabilityRangeMax: 100 }),
			mkTarget({ spellStates: [75] }),
		),
		-1,
	);
	// MR resisted (Resistance==1)
	const q4 = new EffectQueue({
		opcodeFlags: () => 2,
		resolveEffect: () => -1,
		checkMagicResistance: () => FX_RESULT.NOT_APPLIED,
	});
	assert.equal(
		q4.checkResistances(
			fx({ RandomValue: 50, ProbabilityRangeMax: 100, Resistance: 1 }),
			mkTarget(),
		),
		FX_RESULT.NOT_APPLIED,
	);
	// saves gate
	const q5 = new EffectQueue({
		opcodeFlags: () => 2,
		resolveEffect: () => -1,
		checkSaves: () => FX_RESULT.NOT_APPLIED,
	});
	assert.equal(
		q5.checkResistances(fx({ RandomValue: 50, ProbabilityRangeMax: 100 }), mkTarget()),
		FX_RESULT.NOT_APPLIED,
	);
	// clean pass → -1
	const q6 = new EffectQueue({
		opcodeFlags: () => 2,
		resolveEffect: () => -1,
		checkSaves: () => -1,
	});
	assert.equal(
		q6.checkResistances(fx({ RandomValue: 50, ProbabilityRangeMax: 100 }), mkTarget()),
		-1,
	);
});

test("addEffectToTarget SELF/ORIGINAL/PRESET single-target (EffectQueue.cpp:458–650)", () => {
	const self = mkTarget({ id: 7 });
	const q = new EffectQueue();
	q.setOwner(self);
	// PRESET applies to pretarget
	const pre = mkTarget({ id: 8 });
	const f = fx({ Opcode: 12, Target: 2, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	// stub applyEffect to observe; no opcode desc needed
	let applied = null;
	q.applyEffect = (actor, effect) => {
		applied = { actor, effect };
		return FX_RESULT.PERMANENT;
	};
	q.addEffectToTarget(f, self, pre, { x: 1, y: 2 });
	assert.equal(applied.actor, pre, "PRESET targets pretarget");
	assert.equal(f.CasterID, 7, "caster set from self");
	// SELF targets the caster
	applied = null;
	const f2 = fx({ Opcode: 12, Target: 1, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	q.addEffectToTarget(f2, self, null, { x: 1, y: 2 });
	assert.equal(applied.actor, self, "SELF targets caster");
	// container self-target hack → PRESET
	const cont = { Type: 5, getGlobalID: () => 99, Pos: { x: 0, y: 0 }, setSourcePosition: () => {} };
	const f3 = fx({ Opcode: 12, Target: 1, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	q.addEffectToTarget(f3, cont, pre, { x: 0, y: 0 });
	assert.equal(f3.Target, 2, "container SELF → PRESET");
});

test("effect target dispatch resolves a missing caster level from the assigned caster ID", () => {
	const self = mkTarget({ id: 7 });
	const owner = mkTarget({ id: 8 });
	const target = mkTarget({ id: 9 });
	self.getAnyActiveCasterLevel = () => 12;
	owner.getAnyActiveCasterLevel = () => 5;
	const found = new Map([
		[7, self],
		[8, owner],
	]);
	const lookups = [];
	const queue = new EffectQueue({
		getCasterObject: (effect) => {
			lookups.push(effect.CasterID);
			return found.get(effect.CasterID) ?? null;
		},
	});
	queue.setOwner(owner);
	queue.applyEffect = () => FX_RESULT.APPLIED;
	const make = (level = 0, id = 0) => fx({ Target: 2, CasterLevel: level, CasterID: id });
	const direct = make();
	queue.addEffectToTarget(direct, self, target, { x: 1, y: 2 });
	assert.equal(direct.CasterID, 7);
	assert.equal(direct.CasterLevel, 12);
	const noSelf = make();
	queue.addEffectToTarget(noSelf, null, target, { x: 1, y: 2 });
	assert.equal(noSelf.CasterID, 8);
	assert.equal(noSelf.CasterLevel, 5);
	const explicit = make(3);
	queue.addEffectToTarget(explicit, self, target, { x: 1, y: 2 });
	assert.equal(explicit.CasterLevel, 3);
	queue.setOwner(null);
	const unknown = make(0, 99);
	queue.addEffectToTarget(unknown, null, target, { x: 1, y: 2 });
	assert.equal(unknown.CasterLevel, 0);
	assert.deepEqual(lookups, [7, 8, 99]);
});

test("addEffectToTarget PARTY/ALL fan-out (EffectQueue.cpp:606–650)", () => {
	const a1 = mkTarget({ id: 1, InParty: true });
	const a2 = mkTarget({ id: 2, InParty: true });
	const self = a1;
	const q = new EffectQueue({
		getActors: (party) => (party ? [a1, a2] : [a2]),
		getParty: () => [a1, a2],
	});
	q.setOwner(self);
	const seen = [];
	q.applyEffect = (actor, _effect) => {
		seen.push(actor);
		return FX_RESULT.PERMANENT;
	};
	// PARTY targets all party members
	q.addEffectToTarget(
		fx({ Opcode: 12, Target: 3, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
		self,
		null,
		{ x: 0, y: 0 },
	);
	// EffectQueue.cpp:591–598 walks the PC list BACKWARDS (`while (i--)`): the RNG stream
	// is consumed in map order, which the per-target save/MR dice make observable
	// (r1648 W10-FXA-3).
	assert.deepEqual(seen, [a2, a1], "party fan-out, reverse PC order");
	// ALL_BUT_PARTY skips familiars; non-party actors only
	seen.length = 0;
	q.addEffectToTarget(
		fx({ Opcode: 12, Target: 5, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
		self,
		null,
		{ x: 0, y: 0 },
	);
	assert.deepEqual(seen, [a2], "all-but-party → non-party only");
	// unknown target → ABORT
	assert.equal(
		q.addEffectToTarget(fx({ Opcode: 12, Target: 0 }), self, null, { x: 0, y: 0 }),
		FX_RESULT.ABORT,
	);
});

test("AddAllEffects pre-roll + ABORT stops stack (EffectQueue.cpp:657–690)", () => {
	const target = mkTarget({ id: 2 });
	let rolls = 0;
	const q = new EffectQueue({
		roll: (_d, _s, _adj) => {
			rolls++;
			return 50;
		},
	});
	q.setOwner(target);
	q.addEffect(
		fx({
			Opcode: 12,
			Target: 2,
			RandomValue: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
		}),
	);
	q.addEffect(
		fx({
			Opcode: 17,
			Target: 2,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
		}),
	);
	const applied = [];
	q.addEffectToTarget = (effect) => {
		applied.push(effect.Opcode);
		return FX_RESULT.APPLIED;
	};
	const res = q.addAllEffects(target, { x: 0, y: 0 });
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(applied.length, 2, "both effects applied");
	assert.ok(q.effects[0].RandomValue === 50, "pre-rolled dice stowed");
	assert.equal(rolls, 1, "one pre-roll for the whole stack");
	// ABORT on first stops the stack
	const q2 = new EffectQueue({ roll: () => 50 });
	q2.addEffect(fx({ Opcode: 12, Target: 2 }));
	q2.addEffect(fx({ Opcode: 17, Target: 2 }));
	const applied2 = [];
	q2.addEffectToTarget = (effect) => {
		applied2.push(effect.Opcode);
		return FX_RESULT.ABORT;
	};
	assert.equal(q2.addAllEffects(target, { x: 0, y: 0 }), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(applied2, [12], "stack aborted after first");
});
