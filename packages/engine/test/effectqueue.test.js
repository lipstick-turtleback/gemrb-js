// Wave-3 faithful port pins: core/EffectQueue queue-management/query slice
// (round 325). Timing classification, the query family (live-effect filtering,
// param wildcards), removal/cleanup, and CreateEffect.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	delayType,
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESIST,
	FX_RESULT,
	IE,
	isLive,
	isRemovable,
	makeEffectDesc,
	OpcodeRegistry,
	Point,
	RL,
	TimingType,
	triggeredEffect,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);
// AddEffect copies into the queue (EffectQueue.cpp:407–415, r1505), so a test that
// inspects or drives a queued effect must hold the queue's own copy.
const add = (q, effect, insert = false) => {
	q.addEffect(effect, insert);
	return insert ? q.effects[0] : q.effects[q.effects.length - 1];
};

function wardQueue() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([makeEffectDesc("Ward", () => FX_RESULT.APPLIED)]);
	registry.init({ 12: "Ward" });
	return new EffectQueue({ resolveEffect: (ref) => registry.resolveEffect(ref) });
}

test("timing classification tables (EffectQueue.cpp:267–305)", () => {
	assert.equal(delayType(FX_DURATION.INSTANT_LIMITED), TimingType.Duration);
	assert.equal(delayType(FX_DURATION.INSTANT_PERMANENT), TimingType.Permanent);
	assert.equal(delayType(FX_DURATION.DELAY_LIMITED), TimingType.Delayed);
	assert.equal(delayType(FX_DURATION.INSTANT_LIMITED_TICKS), TimingType.Duration);
	assert.equal(delayType(99), TimingType.Invalid);
	// FX_DURATION_ABSOLUTE (0x1000) is a timing-mode sentinel outside the table:
	// DelayType only special-cases it via equality checks, never through the table.
	assert.equal(delayType(FX_DURATION.ABSOLUTE | FX_DURATION.INSTANT_LIMITED), TimingType.Invalid);
	assert.ok(isLive(FX_DURATION.INSTANT_LIMITED));
	assert.ok(!isLive(FX_DURATION.DELAY_LIMITED));
	assert.ok(!isLive(FX_DURATION.JUST_EXPIRED));
	assert.ok(isRemovable(FX_DURATION.INSTANT_LIMITED));
	assert.ok(!isRemovable(FX_DURATION.INSTANT_WHILE_EQUIPPED));
	assert.equal(triggeredEffect(FX_DURATION.INSTANT_LIMITED), FX_DURATION.JUST_EXPIRED);
	assert.equal(triggeredEffect(FX_DURATION.DELAY_LIMITED), FX_DURATION.INSTANT_LIMITED);
});

test("add/remove/count + CreateEffect (EffectQueue.cpp:307–430)", () => {
	const q = new EffectQueue();
	const a = fx({ Opcode: 12, Parameter1: 1 });
	const b = fx({ Opcode: 12, Parameter1: 2 });
	q.addEffect(a);
	q.addEffect(b, true); // insert front
	assert.equal(q.getEffectsCount(), 2);
	assert.deepEqual(q.effects[0], b, "insert pushes front");
	assert.ok(q.hasEffects());
	assert.ok(q.removeEffect(fx({ Opcode: 12, Parameter1: 1 })), "content match");
	assert.equal(q.getEffectsCount(), 1);
	assert.ok(!q.removeEffect(fx({ Opcode: 99 })));
	// CreateEffect defaults
	const c = q.createEffect(12, 5, 6, FX_DURATION.INSTANT_LIMITED);
	assert.equal(c.Target, 1, "FX_TARGET_SELF");
	assert.equal(c.ProbabilityRangeMax, 100);
	assert.equal(c.Parameter1, 5);
	assert.ok(c.Pos.isInvalid());
	assert.equal(q.createEffect(0xffffffff, 0, 0, 0), null);
	const copy = q.createEffectCopy(c, 17, 9, 8);
	assert.equal(copy.Opcode, 17);
	assert.equal(copy.Parameter1, 9);
	assert.equal(copy.ProbabilityRangeMax, 100, "inherits characteristics");
});

test("query family: live filtering + param matching (EffectQueue.cpp:1731–1809)", () => {
	const q = new EffectQueue();
	q.addEffect(fx({ Opcode: 12, Parameter2: 3, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	q.addEffect(fx({ Opcode: 12, Parameter2: 3, TimingMode: FX_DURATION.JUST_EXPIRED })); // dead
	q.addEffect(fx({ Opcode: 17, Parameter2: 3, TimingMode: FX_DURATION.INSTANT_PERMANENT }));
	assert.ok(q.hasOpcode(12), "finds live");
	assert.equal(q.hasOpcode(99), null);
	assert.ok(q.hasOpcodeWithParam(12, 3));
	assert.equal(q.hasOpcodeWithParam(12, 99), null);
	// param pair: param1 0 wildcard
	q.addEffect(
		fx({ Opcode: 100, Parameter1: 5, Parameter2: 7, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	assert.ok(q.hasOpcodeWithParamPair(100, 0, 7), "param1 0 wildcard");
	assert.ok(q.hasOpcodeWithParamPair(100, 5, 7));
	assert.equal(q.hasOpcodeWithParamPair(100, 6, 7), null);
	// EffectRef resolution
	const q2 = new EffectQueue({ resolveEffect: (ref) => (ref.name === "Damage" ? 12 : -1) });
	q2.addEffect(fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	assert.ok(q2.hasEffect({ name: "Damage", opcode: -1 }));
	assert.equal(q2.hasEffect({ name: "Unknown", opcode: -1 }), null);
});

test("CountEffects wildcards (EffectQueue.cpp:2211–2228)", () => {
	const q = new EffectQueue();
	q.addEffect(fx({ Opcode: 12, Parameter1: 1, Parameter2: 2, Resource: "R1", SourceRef: "S1" }));
	q.addEffect(fx({ Opcode: 12, Parameter1: 1, Parameter2: 3, Resource: "R1", SourceRef: "S1" }));
	q.addEffect(fx({ Opcode: 17, Parameter1: 1, Parameter2: 2, Resource: "R2", SourceRef: "S1" }));
	assert.equal(q.countEffects(12), 2);
	assert.equal(q.countEffects(0xffffffff), 3, "opcode wildcard");
	assert.equal(q.countEffects(12, 1, 2), 1);
	assert.equal(q.countEffects(12, 0xffffffff, 0xffffffff, "R1"), 2);
	assert.equal(q.countEffects(12, 0xffffffff, 0xffffffff, "", "S1"), 2);
});

test("HasEffectWithParamPair resolves a reference and returns the first live match", () => {
	const q = wardQueue();
	q.addEffect(fx({ Opcode: 12, Parameter2: 7, TimingMode: FX_DURATION.JUST_EXPIRED }));
	q.addEffect(fx({ Opcode: 12, Parameter1: 5, Parameter2: 8 }));
	const first = add(q, fx({ Opcode: 12, Parameter1: 5, Parameter2: 7 }));
	const second = add(q, fx({ Opcode: 12, Parameter1: 6, Parameter2: 7 }));
	const ward = { name: "Ward", opcode: -1 };
	assert.equal(q.hasEffectWithParamPair(ward, 0, 7), first);
	assert.equal(ward.opcode, 12);
	assert.equal(q.hasEffectWithParamPair(ward, 6, 7), second);
	assert.equal(q.hasEffectWithParamPair(ward, 0, 0), null);
	const unknown = { name: "Unknown", opcode: -1 };
	assert.equal(q.hasEffectWithParamPair(unknown, 0, 7), null);
	assert.equal(unknown.opcode, -2);
});

test("RemoveAllEffectsWithParam1 expires live matches even when Parameter1 is zero", () => {
	const q = wardQueue();
	const first = add(q, fx({ Opcode: 12, Parameter1: 0, Parameter2: 7 }));
	const second = add(q, fx({ Opcode: 12, Parameter1: 0, Parameter2: 8 }));
	const otherParam = add(q, fx({ Opcode: 12, Parameter1: 9, Parameter2: 0 }));
	const otherOpcode = add(q, fx({ Opcode: 17, Parameter1: 0 }));
	const delayed = add(q, fx({ Opcode: 12, Parameter1: 0, TimingMode: FX_DURATION.DELAY_LIMITED }));

	q.removeAllEffectsWithParam1({ name: "Unknown", opcode: -1 }, 0);
	assert.equal(first.TimingMode, FX_DURATION.INSTANT_LIMITED);
	q.removeAllEffectsWithParam1({ name: "Ward", opcode: -1 }, 0);
	assert.equal(first.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(second.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(q.getEffectsCount(), 5);
	assert.equal(otherParam.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(otherOpcode.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(delayed.TimingMode, FX_DURATION.DELAY_LIMITED);
});

test("DecreaseParam3OfEffect spends live ward charges in order and returns damage left", () => {
	const q = wardQueue();
	const expired = add(
		q,
		fx({
			Opcode: 12,
			Parameter2: 7,
			Parameter3: 40,
			TimingMode: FX_DURATION.JUST_EXPIRED,
		}),
	);
	const first = add(q, fx({ Opcode: 12, Parameter2: 7, Parameter3: 5 }));
	const wrongParam = add(q, fx({ Opcode: 12, Parameter2: 8, Parameter3: 40 }));
	const second = add(q, fx({ Opcode: 12, Parameter2: 7, Parameter3: 10 }));

	assert.equal(q.decreaseParam3OfEffect({ name: "Unknown", opcode: -1 }, 3, 7), 3);
	assert.equal(q.decreaseParam3OfEffect(12, 2, 7), 0);
	assert.equal(first.Parameter3, 3);
	assert.equal(second.Parameter3, 10);
	assert.equal(q.decreaseParam3OfEffect({ name: "Ward", opcode: -1 }, 16, 7), 3);
	assert.equal(first.Parameter3, 0);
	assert.equal(second.Parameter3, 0);
	assert.equal(second.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(expired.Parameter3, 40);
	assert.equal(wrongParam.Parameter3, 40);
	assert.equal(q.decreaseParam3OfEffect(12, 0xffffffff, 7), -1, "signed int return");
});

test("removal marks JUST_EXPIRED + Cleanup sweeps (EffectQueue.cpp:1321,446)", () => {
	const q = new EffectQueue();
	q.addEffect(fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	q.addEffect(fx({ Opcode: 12, TimingMode: FX_DURATION.JUST_EXPIRED })); // already dead
	q.addEffect(fx({ Opcode: 17, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	q.removeAllEffects(12);
	assert.equal(q.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(q.effects[1].TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(q.effects[2].TimingMode, FX_DURATION.INSTANT_LIMITED, "other opcode untouched");
	q.cleanup();
	assert.equal(q.getEffectsCount(), 1);
	assert.equal(q.effects[0].Opcode, 17);
});

test("RemoveAllEffectsBySource reverses permanent special-undo spell features (EffectQueue.cpp:1421–1470)", () => {
	const applied = [];
	const freed = [];
	const permanent = fx({
		Opcode: 12,
		Parameter1: 5,
		Parameter2: 7,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	const wrongTiming = fx({
		Opcode: 12,
		Parameter1: 9,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	const noUndoFlag = fx({
		Opcode: 17,
		Parameter1: 11,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	const header = { features: [permanent, wrongTiming, noUndoFlag] };
	const spell = {
		ext_headers: [header],
		getExtHeader(index) {
			assert.equal(index, 0);
			return header;
		},
	};
	const q = new EffectQueue({
		getSpell: (ref, cached) => {
			assert.equal(ref, "SPWI999");
			assert.equal(cached, true);
			return spell;
		},
		opcodeFlags: (opcode) => (opcode === 12 ? EFFECT_FLAGS.SPECIAL_UNDO : 0),
		freeSpell: (...args) => freed.push(args),
	});
	const owner = { getStat: () => 10 };
	q.Owner = owner;
	q.applyEffect = (...args) => applied.push(args);
	const live = fx({ SourceRef: "SPWI999", TimingMode: FX_DURATION.INSTANT_LIMITED });
	const dead = fx({ SourceRef: "SPWI999", TimingMode: FX_DURATION.JUST_EXPIRED });
	const other = fx({ SourceRef: "SPWI998", TimingMode: FX_DURATION.INSTANT_LIMITED });
	q.effects.push(live, dead, other);

	q.removeAllEffectsBySource("SPWI999");

	assert.equal(live.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(dead.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(other.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(permanent.Parameter1, 5, "the spell's own feature is not mutated");
	assert.equal(applied.length, 1);
	assert.equal(applied[0][0], owner);
	assert.notEqual(applied[0][1], permanent);
	assert.equal(applied[0][1].Opcode, 12);
	assert.equal(applied[0][1].Parameter1, 0xfffffffa);
	assert.equal(applied[0][1].Parameter2, 7);
	assert.deepEqual(applied[0].slice(2), [1, 0]);
	assert.deepEqual(freed, [[spell, "SPWI999", false]]);
});

test("RemoveExpiredEffects duration vs permanent + overflow (EffectQueue.cpp:1623)", () => {
	const q = new EffectQueue({ getGameTime: () => 100 });
	q.addEffect(fx({ Opcode: 1, TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 150 }));
	q.addEffect(fx({ Opcode: 2, TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 50 }));
	q.addEffect(fx({ Opcode: 3, TimingMode: FX_DURATION.INSTANT_PERMANENT, Duration: 50 }));
	q.removeExpiredEffects(0);
	assert.equal(q.effects[0].TimingMode, FX_DURATION.INSTANT_LIMITED, "150 > 100 survives");
	assert.equal(q.effects[1].TimingMode, FX_DURATION.JUST_EXPIRED, "50 <= 100 expired");
	assert.equal(q.effects[2].TimingMode, FX_DURATION.INSTANT_PERMANENT, "permanent survives");
	// futuretime overflow guard
	const q2 = new EffectQueue({ getGameTime: () => 0xfffffff0 });
	q2.addEffect(fx({ Opcode: 1, TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 100 }));
	q2.removeExpiredEffects(0xffffffff);
	assert.equal(q2.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "overflow → max time");
});

test("RemoveAllNonPermanentEffects (EffectQueue.cpp:1644) + RemoveEquippingEffects (EffectQueue.cpp:1396)", () => {
	const q = new EffectQueue();
	q.addEffect(fx({ Opcode: 1, TimingMode: FX_DURATION.INSTANT_LIMITED })); // removable
	q.addEffect(fx({ Opcode: 2, TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED })); // not removable
	q.removeAllNonPermanentEffects();
	assert.equal(q.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(q.effects[1].TimingMode, FX_DURATION.INSTANT_WHILE_EQUIPPED);
	// equipping by slot
	const q2 = new EffectQueue();
	q2.addEffect(fx({ Opcode: 1, InventorySlot: 5, TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED }));
	q2.addEffect(fx({ Opcode: 2, InventorySlot: 6, TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED }));
	assert.ok(q2.removeEquippingEffects(5));
	assert.equal(q2.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(q2.effects[1].TimingMode, FX_DURATION.INSTANT_WHILE_EQUIPPED);
	assert.ok(!q2.removeEquippingEffects(99));
});

test("ApplyAllEffects reinit-on-load flag (EffectQueue.cpp:432–444)", () => {
	const seen = [];
	const q = new EffectQueue({
		opcodeFlags: (op) => (op === 120 ? EFFECT_FLAGS.REINIT_ON_LOAD : 0),
	});
	// spy on the method — applyAllEffects now routes through the real applyEffect
	q.applyEffect = (_target, fx, first) => seen.push([fx.Opcode, first]);
	q.addEffect(fx({ Opcode: 120 }));
	q.addEffect(fx({ Opcode: 12 }));
	q.applyAllEffects({});
	assert.deepEqual(
		seen,
		[
			[120, 1],
			[12, 0],
		],
		"reinit opcode → first=1",
	);
	assert.equal(FX_RESULT.ABORT, 0);
	assert.equal(FX_RESULT.APPLIED, 1);
	assert.equal(FX_RESULT.INSERT, 4);
});

// ── Has* query family + CreateUnsummonEffect (round 491) ────────────────────

test("HasOpcodeWithPower matches >= power (EffectQueue.cpp:2094–2104)", () => {
	const q = new EffectQueue();
	q.effects.push(fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Power: 5 }));
	assert.ok(q.hasOpcodeWithPower(12, 5), "equal matches");
	assert.ok(q.hasOpcodeWithPower(12, 3), "greater matches");
	assert.equal(q.hasOpcodeWithPower(12, 6), null, "lesser power no match");
	assert.equal(q.hasOpcodeWithPower(99, 1), null, "wrong opcode");
});

test("HasSource / HasOpcodeWithSource (EffectQueue.cpp:2108–2137)", () => {
	const q = new EffectQueue();
	const a = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, SourceRef: "SPELL1" });
	q.effects.push(a);
	assert.equal(q.hasSource("SPELL1"), a);
	assert.equal(q.hasSource("OTHER"), null);
	assert.equal(q.hasOpcodeWithSource(12, "SPELL1"), a);
	assert.equal(q.hasOpcodeWithSource(12, "SPELL1", a), null, "skips sourceFx itself");
});

test("HasEffectWithResource/Power/Source resolve refs (EffectQueue.cpp:2081–2143)", () => {
	const q = new EffectQueue({ resolveEffect: (ref) => (ref.name === "Damage" ? 12 : -1) });
	q.effects.push(
		fx({
			Opcode: 12,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			Resource: "R1",
			Power: 3,
			SourceRef: "S1",
		}),
	);
	assert.ok(q.hasEffectWithResource({ name: "Damage" }, "R1"));
	assert.ok(q.hasEffectWithPower({ name: "Damage" }, 3));
	assert.ok(q.hasEffectWithSource({ name: "Damage" }, "S1"));
});

test("HasHostileEffects / HasAnyDispellableEffect (EffectQueue.cpp:2145–2165)", () => {
	const q = new EffectQueue();
	q.effects.push(fx({ SourceFlags: 0x400, Resistance: 0 }));
	assert.equal(q.hasHostileEffects(), true);
	assert.equal(q.hasAnyDispellableEffect(), false);
	const q2 = new EffectQueue();
	q2.effects.push(fx({ SourceFlags: 0, Resistance: 1 }));
	assert.equal(q2.hasHostileEffects(), false);
	assert.equal(q2.hasAnyDispellableEffect(), true);
});

test("CreateUnsummonEffect timing gate + resource (EffectQueue.cpp:390–405)", () => {
	const q = new EffectQueue({ resolveEffect: () => 77 });
	const base = fx({ TimingMode: FX_DURATION.INSTANT_LIMITED, Resource3: "" });
	const un = q.createUnsummonEffect(base);
	assert.equal(un.Opcode, 77);
	assert.equal(un.TimingMode, FX_DURATION.DELAY_PERMANENT);
	assert.equal(un.Target, 2);
	assert.equal(un.Resource, "SPGFLSH1", "default flash resource");
	const base2 = fx({ TimingMode: FX_DURATION.INSTANT_LIMITED, Resource3: "CUSTOM" });
	assert.equal(q.createUnsummonEffect(base2).Resource, "CUSTOM");
	// non-limited timing → null
	assert.equal(q.createUnsummonEffect(fx({ TimingMode: FX_DURATION.INSTANT_PERMANENT })), null);
	// ABSOLUTE timing "unprepares" the duration: svc.defaultTicksPerSec is a NUMBER (was called as a function)
	const q2 = new EffectQueue({
		resolveEffect: () => 77,
		getGameTime: () => 100,
		defaultTicksPerSec: 15,
	});
	const abs = q2.createUnsummonEffect(
		fx({ TimingMode: FX_DURATION.ABSOLUTE, Duration: 100 + 15 * 6 }),
	);
	assert.equal(abs.Duration, 6);
});

// ── DispelEffects / RollDispelChance / AffectAllInRange (round 492) ─────────

test("RollDispelChance level differential (EffectQueue.cpp:2167–2183)", () => {
	const mk = (roll) => new EffectQueue({ roll: () => roll });
	assert.equal(mk(1).rollDispelChance(5, 5), false, "roll 1 always fails");
	assert.equal(mk(100).rollDispelChance(5, 5), true, "roll 100 always succeeds");
	// equal level → diff 50; roll 49 < 50 succeeds, roll 51 fails
	assert.equal(mk(49).rollDispelChance(5, 5), true);
	assert.equal(mk(51).rollDispelChance(5, 5), false);
	// higher dispeller level (+2 → +10 → diff 60)
	assert.equal(mk(55).rollDispelChance(5, 7), true);
});

test("REM-1: dispel chance compares the signed level difference (EffectQueue.cpp:1713–1729)", () => {
	const q = new EffectQueue({ roll: () => 55 });
	assert.equal(q.rollDispelChance(0xffffffff, 1), true, "difference +2 gives threshold 60");
	assert.equal(q.rollDispelChance(1, 0xffffffff), false, "difference −2 gives threshold 30");
});

test("REM-1: level removal accepts an unsigned maximum and keeps a whole source (EffectQueue.cpp:1655–1695)", () => {
	const q = new EffectQueue({ loadTable: () => null });
	const remove = (source, power) =>
		add(
			q,
			fx({
				Power: power,
				PrimaryType: 1,
				SourceRef: source,
				Resistance: FX_RESIST.CAN_DISPEL,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
			}),
		);
	const first = remove("WARD1", 4);
	const other = remove("WARD2", 3);
	const same = remove("ward1", 8);
	q.removeLevelEffects(-1, RL.DISPELLABLE | RL.MATCHSCHOOL | RL.REMOVEFIRST, 1, null);
	assert.equal(first.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(same.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(other.TimingMode, FX_DURATION.INSTANT_LIMITED);
});

test("REM-2: scripted expiry converts the duration, then saturates the clock (EffectQueue.cpp:1623–1642)", () => {
	let now = 2;
	const q = new EffectQueue({ getGameTime: () => now });
	const due = add(q, fx({ TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 0xfffffff3 }));
	const later = add(q, fx({ TimingMode: FX_DURATION.DELAY_LIMITED, Duration: 0xfffffff4 }));
	const permanent = add(q, fx({ TimingMode: FX_DURATION.INSTANT_PERMANENT, Duration: 1 }));
	q.removeExpiredEffects(-15);
	assert.equal(due.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(later.TimingMode, FX_DURATION.DELAY_LIMITED);
	now = 25;
	q.removeExpiredEffects(-15);
	assert.equal(later.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(permanent.TimingMode, FX_DURATION.INSTANT_PERMANENT);
});

test("DispelEffects expires dispellable effects (EffectQueue.cpp:1697–1711)", () => {
	const q = new EffectQueue({ roll: () => 100 });
	const dispeller = fx({ Resistance: 1, CasterLevel: 1 });
	const target = fx({ Resistance: 1, CasterLevel: 1, TimingMode: FX_DURATION.INSTANT_LIMITED });
	const protectedFx = fx({
		Resistance: 0,
		CasterLevel: 1,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	q.effects.push(dispeller, target, protectedFx);
	q.dispelEffects(dispeller, 5);
	assert.equal(target.TimingMode, FX_DURATION.JUST_EXPIRED, "dispelled");
	assert.equal(protectedFx.TimingMode, FX_DURATION.INSTANT_LIMITED, "non-dispellable kept");
	assert.notEqual(dispeller.TimingMode, FX_DURATION.JUST_EXPIRED, "dispeller skips itself");
});

test("AffectAllInRange applies to in-range actors (EffectQueue.cpp:2200–2224)", () => {
	const applied = [];
	const q = new EffectQueue();
	q.addAllEffects = (actor) => applied.push(actor);
	const near = { Pos: new Point(0, 0), SMPos: new Point(0, 0) };
	const except = { Pos: new Point(0, 0), SMPos: new Point(0, 0) };
	const map = {
		getActorCount: () => 2,
		getActor: (i) => [near, except][i],
		isVisibleLOS: () => true,
	};
	q.affectAllInRange(map, new Point(0, 0), 0, 0, 100, except);
	assert.equal(applied.length, 1);
	assert.equal(applied[0], near);
});

// ── saved effects / effect order (round 500) ────────────────────────────────

test("GetSavedEffectsCount (EffectQueue.cpp:2254) / GetNextSavedEffect (EffectQueue.cpp:2186)", () => {
	const q = new EffectQueue({ getGameTime: () => 100, resolveEffect: () => -1 });
	const saved = fx({ TimingMode: FX_DURATION.INSTANT_PERMANENT });
	const unsaved = fx({ TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED });
	q.effects.push(unsaved, saved);
	assert.equal(q.getSavedEffectsCount(), 1);
	const first = q.getNextSavedEffect(0);
	assert.equal(first.effect, saved);
	assert.equal(first.next, 2);
	assert.equal(q.getNextSavedEffect(2), null, "past end");
});

test("GetEffectOrder 1-based position (EffectQueue.cpp:2250–2261)", () => {
	const q = new EffectQueue({ resolveEffect: (ref) => (ref.name === "Damage" ? 12 : -1) });
	const a = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED });
	const b = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED });
	const other = fx({ Opcode: 99, TimingMode: FX_DURATION.INSTANT_LIMITED });
	q.effects.push(other, a, b);
	assert.equal(q.getEffectOrder({ name: "Damage" }, a), 1);
	assert.equal(q.getEffectOrder({ name: "Damage" }, b), 2);
});

// ── param decrease / bonus (round 514) ──────────────────────────────────────

test("DecreaseParam1OfEffect decrease + clamp (EffectQueue.cpp:2263–2280)", () => {
	const q = new EffectQueue();
	const fx1 = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Parameter1: 10 });
	const fx2 = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Parameter1: 3 });
	q.effects.push(fx1, fx2);
	assert.equal(q.decreaseParam1OfEffect(12, 5), true);
	assert.equal(fx1.Parameter1, 5, "10 - 5");
	assert.equal(fx2.Parameter1, 0, "3 clamped to 0");
	assert.equal(q.decreaseParam1OfEffect(99, 5), false, "no match");
});

test("BonusForParam2 sums Parameter1 by param2 (EffectQueue.cpp:2282–2292)", () => {
	const q = new EffectQueue();
	q.effects.push(
		fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Parameter1: 2, Parameter2: 7 }),
		fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Parameter1: 3, Parameter2: 7 }),
		fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Parameter1: 5, Parameter2: 8 }),
	);
	assert.equal(q.bonusForParam2(12, 7), 5);
	assert.equal(q.bonusForParam2(12, 8), 5);
	assert.equal(q.bonusForParam2(12, 9), 0);
});

// ── IWD targeting (round 518) ───────────────────────────────────────────────

test("CheckIWDTargeting source/stat/spellstate (EffectQueue.cpp:2380–2470)", () => {
	const target = {
		getStat: (s) => (s === IE.IE_EA ? 250 : 0),
		getSafeStat: () => 0,
		hasSpellState: (ss) => ss === 5,
		getCurrentArea: () => null,
	};
	const protos = {
		1: { stat: 0x100, value: 0, relation: 1 }, // SOURCE_TARGET, EQUALS
		2: { stat: 0x10a, value: 250, relation: 1 }, // EA, EQUALS
		3: { stat: 0x112, value: 5, relation: 1 }, // SPELLSTATE, EQUALS
		4: { stat: 0xffff, value: 0, relation: 0 }, // INVALID
	};
	const q = new EffectQueue({ getSpellProt: (t) => protos[t] });
	assert.equal(q.checkIWDTargeting(target, target, 0, 1, {}), true, "source == target");
	assert.equal(q.checkIWDTargeting({}, target, 0, 1, {}), false, "source != target");
	assert.equal(q.checkIWDTargeting({}, target, 0, 2, {}), true, "EA 250 matches");
	assert.equal(q.checkIWDTargeting({}, target, 0, 3, {}), true, "spellstate 5 set");
	assert.equal(q.checkIWDTargeting({}, target, 0, 4, {}), false, "invalid entry");
});

// ── color hack (round 522) ──────────────────────────────────────────────────

test("HackColorEffects off-hand gradient fixup (EffectQueue.cpp:2472–2482)", () => {
	const owner = { inventory: { getShieldSlot: () => 5 } };
	const q = new EffectQueue();
	// shield slot + gradient 0x10 → remapped to 0x20
	const fx1 = fx({ InventorySlot: 5, Parameter2: 0x13 });
	q.hackColorEffects(owner, fx1);
	assert.equal(fx1.Parameter2, 0x23);
	// non-shield slot → untouched
	const fx2 = fx({ InventorySlot: 2, Parameter2: 0x13 });
	q.hackColorEffects(owner, fx2);
	assert.equal(fx2.Parameter2, 0x13);
	// shield slot but gradient not 0x10 → untouched
	const fx3 = fx({ InventorySlot: 5, Parameter2: 0x33 });
	q.hackColorEffects(owner, fx3);
	assert.equal(fx3.Parameter2, 0x33);
});
