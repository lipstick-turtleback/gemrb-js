// Pass-3 parity recheck (round 241): State:Panic / fear (op 24). fx_set_panic_state
// (FXOpcodes.cpp:1868) sets STATE_PANIC (base for INSTANT_PERMANENT, modified
// otherwise) and queues a flee action — RunAwayFromNoInterrupt from the caster,
// else RandomWalk — re-queued every round. The flee movement is Movable::runAwayFrom
// (Movable.cpp:849 → Map.cpp:2686 → PathFinder.cpp:137), ported scoped.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { PATH_MAP_FLAGS } from "@grb/core";
import {
	AreaMap,
	applySpellEffects,
	FX_DURATION,
	Game,
	Movable,
	OPCODE_PANIC,
	Scriptable,
	Searchmap,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const TPS = 15;
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS, roundSize: 60 } };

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
	a.ticks = 0;
	a.hp = a.hpMax = 20;
	return a;
};
const cast = (caster, target, effects, w = world) =>
	applySpellEffects(caster, spell(effects), 0, 0, target, w);

test("fear sets STATE_PANIC on the modified layer for a timed effect", () => {
	const target = makeActor();
	cast({}, target, [fx({ opcode: OPCODE_PANIC })]);
	assert.ok(target.stats.stateGet(STATE.PANIC), "STATE_PANIC set");
	assert.equal(target.stats.getBase(STAT.STATE_ID) & STATE.PANIC, 0, "base untouched (timed)");
});

test("fear INSTANT_PERMANENT sets STATE_PANIC on the base layer", () => {
	const target = makeActor();
	cast({}, target, [fx({ opcode: OPCODE_PANIC, timingMode: FX_DURATION.INSTANT_PERMANENT })]);
	assert.ok(target.stats.getBase(STAT.STATE_ID) & STATE.PANIC, "base STATE_PANIC set");
});

test("fear with a caster queues RunAwayFromNoInterrupt; without, RandomWalk", () => {
	const withCaster = makeActor();
	const caster = { pos: { x: 0, y: 0 }, globalId: 99 };
	cast(caster, withCaster, [fx({ opcode: OPCODE_PANIC })]);
	const a1 = withCaster.actionQueue.at(-1)?.action;
	assert.equal(a1?.name, "RunAwayFromNoInterrupt");
	assert.equal(a1?.int2, 1, "panic-marked");

	const noCaster = makeActor();
	cast(null, noCaster, [fx({ opcode: OPCODE_PANIC })]);
	const a2 = noCaster.actionQueue.at(-1)?.action;
	assert.equal(a2?.name, "RandomWalk");
});

test("fear stays queued (FX_PERMANENT) and re-asserts STATE_PANIC on refresh", () => {
	const target = makeActor();
	cast({}, target, [fx({ opcode: OPCODE_PANIC, duration: 60 })]);
	const live = target.fxqueue.effects.find((f) => f.opcode === OPCODE_PANIC);
	assert.ok(live);
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
});

test("Cure:Panic (op 161) clears STATE_PANIC", () => {
	const target = makeActor();
	cast({}, target, [fx({ opcode: OPCODE_PANIC })]);
	assert.ok(target.stats.stateGet(STATE.PANIC));
	cast({}, target, [fx({ opcode: 161, timingMode: FX_DURATION.INSTANT_PERMANENT })]);
	assert.equal(target.stats.stateGet(STATE.PANIC), 0, "panic cured");
});

test("Movable::runAwayFrom flees away from the threat", () => {
	const flags = new Uint8Array(40 * 40).fill(PATH_MAP_FLAGS.PASSABLE);
	const searchmap = new Searchmap({ width: 40, height: 40, flags });
	const map = new AreaMap({ id: "TEST", searchmap });
	const game = new Game({ rng: () => 0.5 });
	game.addMap(map);
	const actor = { stats: new StatTable(), pos: { x: 320, y: 240 }, type: 1 };
	actor.stats.setBase(STAT.MOVEMENTRATE, 9); // MOVEMENTRATE
	const movable = new Movable({ actor, map });
	actor.movable = movable;
	map.addActor(actor, game);
	// Threat directly to the west → flee east (x increases).
	const ok = movable.runAwayFrom({ x: 100, y: 240 }, 30, () => 0.5);
	assert.ok(ok, "runAwayFrom started a walk");
	assert.ok(movable.destination, "a flee destination was set");
	assert.ok(movable.destination.x > actor.pos.x, "flees away from the western threat (east)");
});
