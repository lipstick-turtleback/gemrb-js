// SPDX-License-Identifier: GPL-2.0-or-later
// EffectQueue::AddEffect owns its effects (round 1505).
//
// Upstream's signature is `AddEffect(std::unique_ptr<Effect> fx, bool insert)` and the
// body copies the pointee into the deque (EffectQueue.cpp:407–415) — the unique_ptr is
// what stops a caller from handing over an Effect it still holds. The port stored the
// caller's object, and the queue mutates timing/duration/parameters in place during
// ApplyEffect, so a queued effect that came from a spell's or item's cached effect list
// rewrote that resource for every later cast.
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, EffectQueue, FX_DURATION, makeEffectDesc, OpcodeRegistry } from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

function wardQueue() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([makeEffectDesc("Ward", () => 0)]);
	registry.init({ 12: "Ward" });
	return new EffectQueue({ resolveEffect: (ref) => registry.resolveEffect(ref) });
}

test("AddEffect stores a copy: the queue and the caller never share an Effect (EffectQueue.cpp:407–415)", () => {
	const q = new EffectQueue();

	// the queue's later mutations must not reach the caller's object
	const source = fx({ Opcode: 12, Parameter1: 3, Duration: 40 });
	q.addEffect(source);
	assert.equal(q.getEffectsCount(), 1);
	assert.notEqual(q.effects[0], source, "the queue holds its own entry");
	assert.deepEqual(q.effects[0], source, "with the same contents");
	q.effects[0].Parameter1 = 9;
	q.effects[0].Duration = 7;
	assert.equal(source.Parameter1, 3, "the caller's effect is untouched");
	assert.equal(source.Duration, 40);

	// and the reverse: mutating the caller's object after the add must not change the queue
	const second = fx({ Opcode: 17, Parameter2: 5 });
	q.addEffect(second);
	second.Parameter2 = 99;
	second.TimingMode = FX_DURATION.JUST_EXPIRED;
	assert.equal(q.effects[1].Parameter2, 5);
	assert.equal(q.effects[1].TimingMode, 0);

	// insertion order is unchanged by the copy
	const front = fx({ Opcode: 40 });
	q.addEffect(front, true);
	assert.equal(q.effects[0].Opcode, 40, "insert pushes front");
	assert.equal(q.getEffectsCount(), 3);
});

test("a cached effect list survives being queued and expired (the cast-twice corruption)", () => {
	// One decoded effect stands in for a spell's `effects` entry, shared by every cast.
	const cached = fx({
		Opcode: 12,
		Parameter1: 0,
		Parameter2: 7,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	const firstCast = wardQueue();
	const secondCast = wardQueue();
	firstCast.addEffect(cached);
	secondCast.addEffect(cached);

	// a real mutation path: expiring the effect on the first caster
	firstCast.removeAllEffects(12);
	assert.equal(firstCast.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "the copy expired");
	assert.equal(cached.TimingMode, FX_DURATION.INSTANT_LIMITED, "the cached effect did not");
	assert.equal(
		secondCast.effects[0].TimingMode,
		FX_DURATION.INSTANT_LIMITED,
		"nor the other queue's copy",
	);

	// the second cast still works because its source is intact
	secondCast.decreaseParam3OfEffect(12, 1, 7);
	assert.equal(cached.Parameter3, 0, "the cached effect keeps its parameters");
});

test("AddEffect keeps a non-Effect stand-in by reference and says so (rule-12 port guard)", () => {
	// Only an Effect knows how to copy itself; a duck-typed seam value must not crash a cast.
	const q = new EffectQueue();
	const stand = { Opcode: 12, Parameter1: 1, TimingMode: FX_DURATION.INSTANT_LIMITED };
	q.addEffect(stand);
	assert.equal(q.effects[0], stand, "stored as given");
	assert.equal(q.getEffectsCount(), 1);
});
