// Pass-2 parity recheck (round 234): EffectQueue result semantics restored to
// upstream. EffectQueue.cpp:1250–1255 tombstones FX_ABORT / FX_NOT_APPLIED on
// ANY timing mode (the old keep-alive deviation mis-cited the Slow two-pass
// cancellation, which actually survives via FX_PERMANENT, FXOpcodes.cpp:2270).
// Also pins the ApplyEffect entry gates (JUST_EXPIRED early return :1129–1131,
// MAX_EFFECTS opcode range :1135–1138) and Map::UpdateEffects' reverse actor
// iteration (Map.cpp:1602–1608).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	applySpellEffects,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	Game,
	MAX_EFFECTS,
	OPCODE_HASTE,
	OPCODE_SLOW,
	refreshActorEffects,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const TPS = 15;
const gameAt = (t) => ({ gameTime: t, time: { ticksPerSec: TPS } });
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS } };

const fx = (o) => ({
	target: 2,
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1,
	duration: 0,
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
	const actor = { x: 0, y: 0 };
	const stats = new StatTable();
	stats.setBase(STAT.MOVEMENTRATE, 9);
	actor.stats = stats;
	return actor;
};
const cast = (caster, target, effects) =>
	applySpellEffects(caster, spell(effects), 0, 0, target, world);
const tick = (actor, t) => {
	actor.fxqueue?.cleanup();
	refreshActorEffects(actor, gameAt(t));
};

test("duplicate Slow on an already-slowed target is rejected, never queued (FXOpcodes.cpp:2264)", () => {
	const target = makeActor();
	cast({}, target, [
		fx({ opcode: OPCODE_SLOW, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 60 }),
	]);
	tick(target, 10);
	assert.ok(target.stats.stateGet(STATE.SLOWED));
	assert.equal(target.fxqueue.effects.filter((f) => f.opcode === OPCODE_SLOW).length, 1);
	// Second Slow while already slowed → NOT_APPLIED → unconditional tombstone
	// → applyEffectOnTarget never queues it (the old keep-alive deviation left
	// it lingering and re-declining every tick).
	cast({}, target, [
		fx({ opcode: OPCODE_SLOW, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 60 }),
	]);
	assert.equal(target.fxqueue.effects.filter((f) => f.opcode === OPCODE_SLOW).length, 1);
	assert.ok(target.stats.stateGet(STATE.SLOWED), "the original Slow still holds");
	target.fxqueue.cleanup();
	assert.equal(target.fxqueue.effects.filter((f) => f.opcode === OPCODE_SLOW).length, 1);
});

test("timed Slow on a hasted target survives via FX_PERMANENT, applies next tick", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	tick(target, 10);
	cast({}, target, [
		fx({ opcode: OPCODE_SLOW, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 60 }),
	]);
	// Hasted branch cures haste and returns FX_PERMANENT (:2270) — the timed
	// Slow is NOT tombstoned (only INSTANT_PERMANENT would be, :1264–1274).
	const slow = target.fxqueue.effects.find((f) => f.opcode === OPCODE_SLOW);
	assert.notEqual(slow.timingMode & 0xff, FX_DURATION.JUST_EXPIRED, "timed Slow stays queued");
	tick(target, 11);
	assert.ok(target.stats.stateGet(STATE.SLOWED), "applies onto the now-unhasted target");
	assert.equal(target.stats.stateGet(STATE.HASTED), 0);
});

test("INSTANT_PERMANENT Slow on a hasted target dies (PERMANENT result quirk)", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	tick(target, 10);
	// A permanent-mode Slow returns FX_PERMANENT from the hasted branch, and
	// EffectQueue.cpp:1264–1274 tombstones INSTANT_PERMANENT on that result —
	// so it cures haste but never applies slow and is never queued (upstream
	// quirk, kept verbatim).
	cast({}, target, [fx({ opcode: OPCODE_SLOW, timingMode: FX_DURATION.INSTANT_PERMANENT })]);
	assert.equal(target.fxqueue.effects.filter((f) => f.opcode === OPCODE_SLOW).length, 0);
	tick(target, 11);
	assert.equal(target.stats.stateGet(STATE.SLOWED), 0);
	assert.equal(target.stats.stateGet(STATE.HASTED), 0, "haste was cured");
});

test("unknown in-range opcode tombstones on any timing mode (no handler → FX_ABORT)", () => {
	for (const mode of [FX_DURATION.INSTANT_LIMITED, FX_DURATION.PERMANENT_UNSAVED]) {
		const queue = new EffectQueue({}, {});
		const record = { opcode: 400, timingMode: mode, duration: 60 };
		queue.applyEffectOnTarget(record, {}, gameAt(100));
		assert.equal(record.timingMode & 0xff, FX_DURATION.JUST_EXPIRED, `mode ${mode}`);
	}
});

test("opcode >= MAX_EFFECTS is rejected outright (EffectQueue.cpp:1135–1138)", () => {
	const queue = new EffectQueue({ [MAX_EFFECTS]: () => FX_RESULT.APPLIED }, {});
	const record = { opcode: MAX_EFFECTS, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 60 };
	const res = queue.applyEffectOnTarget(record, {}, gameAt(100));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(record.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	assert.equal(queue.effects.length, 0, "not queued");
});

test("a JUST_EXPIRED record never re-applies (EffectQueue.cpp:1129–1131)", () => {
	let calls = 0;
	const queue = new EffectQueue(
		{
			500: () => {
				calls++;
				return FX_RESULT.APPLIED;
			},
		},
		{},
	);
	const record = { opcode: 500, timingMode: FX_DURATION.JUST_EXPIRED, duration: 60 };
	const res = queue.applyEffectOnTarget(record, {}, gameAt(100));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(calls, 0);
	assert.equal(queue.effects.length, 0);
});

test("INSTANT_LIMITED damage tombstones after first apply — no refresh re-hit", () => {
	let hits = 0;
	const queue = new EffectQueue(
		{
			500: () => {
				hits++;
				return FX_RESULT.NOT_APPLIED;
			},
		},
		{},
	);
	const record = { opcode: 500, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 60 };
	queue.applyEffectOnTarget(record, {}, gameAt(100));
	assert.equal(hits, 1);
	assert.equal(record.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	queue.refresh(gameAt(101));
	queue.refresh(gameAt(102));
	assert.equal(hits, 1, "damage never re-applies (FXOpcodes.cpp:1412)");
});

test("Map::UpdateEffects refreshes actors in reverse order (Map.cpp:1602–1608)", () => {
	const game = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	const order = [];
	const mk = (name) => {
		const a = { x: 0, y: 0, scriptName: name, stats: new StatTable() };
		a.fxqueue = new EffectQueue(
			{
				500: () => {
					order.push(name);
					return FX_RESULT.APPLIED;
				},
			},
			a,
		);
		a.fxqueue.addEffect({ opcode: 500, timingMode: FX_DURATION.PERMANENT_UNSAVED, duration: 0 });
		map.addActor(a, game);
		return a;
	};
	mk("FIRST");
	mk("SECOND");
	mk("THIRD");
	map.updateEffects(game);
	assert.deepEqual(order, ["THIRD", "SECOND", "FIRST"], "while (i--) reverse iteration");
});
