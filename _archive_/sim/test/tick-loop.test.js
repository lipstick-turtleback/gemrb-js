// Phase-3 tick-loop proofs (docs/engine/specs/tick-loop.md §8):
// golden trace, stagger, freeze, HELPLESS, eviction — all headless.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { STATE_HELPLESS, TYPE } from "../src/constants.js";
import { Game } from "../src/game.js";
import { AreaMap } from "../src/map.js";
import { createRng } from "../src/rng.js";
import { Scriptable } from "../src/scriptable.js";
import { GlobalTimer, getHour, timeStruct } from "../src/time.js";
import { World } from "../src/world.js";

/** Minimal script slot that records evaluation ticks. */
function recordingScript(log, id) {
	return {
		update(_owner, ctx) {
			log.push(`${ctx.game.gameTime}:${id}`);
		},
	};
}

function fixtureWorld() {
	const world = new World({ game: new Game({ rng: createRng(1234) }), worldTicksPerSec: 60 });
	const map = new AreaMap({ id: "AR0000" });
	world.game.addMap(map);
	return { world, map };
}

test("golden tick trace is identical under different wall-clock pacing", () => {
	const run = (pacing) => {
		const { world, map } = fixtureWorld();
		const log = [];
		map
			.addActor(Object.assign(new Scriptable({ type: TYPE.ACTOR }), { isPC: true }), world.game)
			.addScript(0, recordingScript(log, "A"));
		map
			.addActor(new Scriptable({ type: TYPE.ACTOR }), world.game)
			.addScript(0, recordingScript(log, "B"));
		for (const ms of pacing) world.step(ms);
		return { game: world.game, map, log, world };
	};
	const a = run(new Array(64).fill(16)); // 64 × 16ms @ 60 tps → ~64 ticks
	const b = run(new Array(16).fill(64)); // different pacing, same total ms
	assert.equal(a.world.game.gameTime, b.world.game.gameTime);
	assert.ok(a.world.game.gameTime > 60);
	assert.deepEqual(a.log, b.log);
	assert.ok(a.log.length >= 8, "scripts evaluated across many ticks (phase-gated)");
	// GlobalIDs pin the stagger phase and follow creation order; they start
	// at GemRB's GAMEID_MIN (1000), the area scriptable consumed 1000, so
	// actors are 1001 and 1002 (deterministic).
	assert.deepEqual(
		a.map.actors.map((x) => x.globalId),
		[1001, 1002],
	);
});

test("script stagger: actor evaluates every 16th tick at its phase", () => {
	const { world, map } = fixtureWorld();
	const evalTicks = [];
	const actor = map.addActor(
		Object.assign(new Scriptable({ type: TYPE.ACTOR }), { isPC: true }),
		world.game,
	); // globalId 0
	actor.addScript(0, {
		update(_owner, ctx) {
			evalTicks.push(ctx.game.gameTime);
		},
	});
	world.game.advanceTicks(48);
	// idle rules also force evaluation, so assert: evaluated at least at 0,16,32…
	const first = evalTicks[0];
	for (let t = first; t < 48; t += 16)
		assert.ok(evalTicks.includes(t), `expected eval near tick ${t}`);
});

test("stagger phases differ per GlobalID when actors stay busy (idle>15 forces), but countdown windows align", () => {
	// currentAction set (no idle forcing) → strict 16-tick cadence per phase
	const { world, map } = fixtureWorld();
	const phases = [];
	const mk = () => {
		const a = map.addActor(
			Object.assign(new Scriptable({ type: TYPE.ACTOR }), { isPC: true }),
			world.game,
		);
		a.currentAction = { busy: true }; // blocks idle path; countdown 0
		a.addScript(0, {
			update(_owner, ctx) {
				phases.push([a.globalId, ctx.game.gameTime % 16]);
			},
		});
		return a;
	};
	const a1 = mk(); // globalId 1001 → phase 1001%16 = 9
	const a2 = mk(); // globalId 1002 → phase 10
	// IdleTicks counts only phase-gated ticks (Scriptable.cpp:260), so the
	// idle>15 force fires on the 17th phase visit: tick 256 + globalId%16.
	world.game.advanceTicks(256);
	assert.deepEqual(phases, [], "no evaluation before the idle force point");
	assert.equal(a1.idleTicks, 16, "16 phase visits without action");
	world.game.advanceTicks(10); // tick 265 (a1 phase 9) and 266 (a2 phase 10)
	assert.deepEqual(
		phases,
		[
			[1001, 9],
			[1002, 10],
		],
		"forced exactly on phase ticks",
	);
	assert.equal(a1.idleTicks, 0);
	assert.equal(a2.idleTicks, 0);
	// The idle cycle is 17 phase visits (idle 0..16) = 17×16 = 272 ticks, so
	// the second force point lands at 265+272 / 266+272 — phases unchanged.
	phases.length = 0;
	world.game.advanceTicks(270); // → tick 536
	assert.deepEqual(phases, []);
	world.game.advanceTicks(2); // → 537/538
	assert.deepEqual(
		phases,
		[
			[1001, 9],
			[1002, 10],
		],
		"second cycle, same phases",
	);
});

test("STATE_HELPLESS skips scripts but effects still tick", () => {
	const { world, map } = fixtureWorld();
	const log = [];
	const actor = map.addActor(
		Object.assign(new Scriptable({ type: TYPE.ACTOR }), { isPC: true }),
		world.game,
	);
	actor.addScript(0, recordingScript(log, "A"));
	actor.state = STATE_HELPLESS;
	actor.fxqueue = {
		cleanup() {},
		refresh() {
			log.push(`fx:${world.game.gameTime}`);
		},
	};
	world.game.advanceTicks(8);
	assert.ok(!log.some((l) => l.startsWith("A")));
	assert.ok(log.length >= 8, "fx refresh every tick");
});

test("dead actors stop scripting (IF_REALLYDIED)", () => {
	const { world, map } = fixtureWorld();
	const log = [];
	const actor = map.addActor(
		Object.assign(new Scriptable({ type: TYPE.ACTOR }), { isPC: true }),
		world.game,
	);
	actor.addScript(0, recordingScript(log, "A"));
	actor.internalFlags = 0x1; // IF_REALLYDIED
	world.game.advanceTicks(16);
	assert.deepEqual(log, []);
});

test("freeze stops world ticks but RealTime keeps advancing", () => {
	const { world } = fixtureWorld();
	world.step(16);
	const before = { tick: world.game.gameTime, real: world.timer.realTimeMs };
	world.freeze();
	world.freeze(); // ref-counted
	for (let i = 0; i < 20; i++) world.step(16);
	assert.equal(world.game.gameTime, before.tick);
	assert.ok(world.timer.realTimeMs > before.real);
	world.unfreeze();
	assert.equal(world.timer.freezeCount, 1, "ref-counted");
	world.unfreeze();
	for (let i = 0; i < 20; i++) world.step(16);
	assert.ok(world.game.gameTime > before.tick, "unfreeze resumes ticks");
});

test("pause/freeze ref-count and timer accumulator math", () => {
	const timer = new GlobalTimer({ worldTicksPerSec: 60 }); // oneTick = 16.666ms
	assert.equal(timer.update(10), 0);
	assert.equal(timer.update(10), 1); // accumulates fractionally
	assert.equal(timer.update(16.667), 1);
	timer.freeze();
	assert.equal(timer.update(1000), 0);
	assert.equal(timer.accumulatorMs, 0, "accumulator dropped while frozen");
});

test("day/night hour math (Interface.h:115)", () => {
	const time = timeStruct();
	assert.equal(getHour(0, time), 0);
	assert.equal(getHour(time.hourSize - 1, time), 0);
	assert.equal(getHour(time.hourSize, time), 1);
	const game = new Game({ rng: createRng(7) });
	game.addMap(new AreaMap({ id: "AR0100" }));
	assert.equal(game.advanceTime(time.hourSize - 1), false);
	assert.equal(game.advanceTime(1), true, "hour rollover");
	assert.equal(game.advanceTime(1), false);
});

test("LRU eviction beyond MAX_MAPS_LOADED saves each area exactly once", () => {
	const saved = [];
	const game = new Game({ rng: createRng(1), maxMapsLoaded: 1, saveHook: (m) => saved.push(m.id) });
	const a = new AreaMap({ id: "A" });
	const b = new AreaMap({ id: "B" });
	const c = new AreaMap({ id: "C" });
	game.addMap(a);
	game.addMap(b); // evicts A (oldest load)
	assert.deepEqual(saved, ["A"]);
	assert.equal(game.currentMap, b);
	game.currentMap = b; // touch keeps B current
	game.addMap(c); // evicts B
	assert.deepEqual(saved, ["A", "B"]);
	assert.equal(game.maps.length, 1);
	assert.equal(game.currentMap, c);
});

test("combat counter: script-declared attack sets 150, then decrements per tick", () => {
	const game = new Game({ rng: createRng(2) });
	const map = new AreaMap({ id: "AR0200" });
	const fighter = map.addActor(
		Object.assign(new Scriptable({ type: TYPE.ACTOR }), { isPC: true }),
		game,
	);
	fighter.addScript(0, {
		update(_owner, ctx) {
			ctx.game.partyAttack = true;
			return { fired: true }; // opens the 5-tick trigger window
		},
	});
	game.addMap(map);
	// no currentAction: the default path evaluates on every phase tick
	let sawAttack = false;
	for (let i = 0; i < 40 && !sawAttack; i++) {
		game.advanceTicks(1);
		sawAttack = game.combatCounter > 0;
	}
	assert.ok(sawAttack, "partyAttack raised CombatCounter");
	const t0 = game.combatCounter;
	game.advanceTicks(3);
	assert.equal(game.combatCounter, t0 - 3);
});

test("trigger countdown opens after a fired evaluation (5 minus same-tick decrement)", () => {
	const game = new Game({ rng: createRng(3) });
	const map = new AreaMap({ id: "AR0300" });
	const actor = map.addActor(
		Object.assign(new Scriptable({ type: TYPE.ACTOR }), { isPC: true }),
		game,
	);
	let fired = false;
	actor.addScript(0, {
		update() {
			if (!fired) {
				fired = true;
				return { fired: true };
			}
		},
	});
	game.addMap(map);
	// Scriptable.cpp:264–266: the countdown is armed when triggers are
	// PENDING at evaluation time (before ExecuteScript), not on the fire
	// itself — store one so the fired pass arms it.
	actor.addTrigger(0x70, 1);
	game.advanceTicks(16); // exactly one phase evaluation for this actor
	assert.ok(fired);
	// armed 5, decremented same tick (Scriptable.cpp:269-271) → 4; the
	// countdown then re-opens evaluation on the following phase ticks.
	assert.equal(actor.triggerCountdown, 4);
});
