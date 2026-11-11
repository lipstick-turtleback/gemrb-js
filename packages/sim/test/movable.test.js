// Movable::DoStep golden traces — docs/engine/specs/movement-pathfinding.md §8.
// GemRB-master pacing: speed = 1500/movementRate (Actor.cpp:5343),
// stepTime = 566 (BG2 gemrb.ini:61). movementRate 15 → factor 5.66 →
// 11.32 px/tick straight (tile-space scale 0.7075), exactly (8,6) px/tick on
// diagonals; movementRate 1 → 0.7546 px/tick, the sub-pixel carry case.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PATH_MAP_FLAGS } from "@grb/core";

import { IF_REALLYDIED, STAGGER_TICKS, TYPE } from "../src/constants.js";
import { Game } from "../src/game.js";
import { AreaMap } from "../src/map.js";
import { Movable, PATH_RETRY_TICKS } from "../src/movable.js";
import { createRng } from "../src/rng.js";
import { buildScriptRegistry } from "../src/script-registry.js";
import { Scriptable } from "../src/scriptable.js";
import { Searchmap } from "../src/searchmap.js";
import { applySpellEffects } from "../src/spells.js";
import { STAT, StatTable } from "../src/stats.js";

/** All-passable grid (flags default to IMPASSABLE=0, so fill explicitly). */
const openGrid = (width, height = 1) =>
	new Searchmap({
		width,
		height,
		flags: new Uint8Array(width * height).fill(PATH_MAP_FLAGS.PASSABLE),
	});

function makeWorld(width, height = 1) {
	const game = new Game({ rng: createRng(0xdeadbeef) });
	const map = new AreaMap({ id: "corridor", searchmap: openGrid(width, height) });
	game.addMap(map);
	// Map.cpp:428–449: an area runs its scripts (and actor action queues)
	// only while a party member stands in it; every fixture map stands an
	// inert one in, parked far off the traced corridor.
	const stand = new Scriptable({ type: TYPE.ACTOR });
	stand.isPC = true;
	stand.pos = { x: -1000, y: -1000 };
	stand.oldPos = { x: -1000, y: -1000 };
	map.addActor(stand, game);
	return { game, map };
}

function actor(map, game, { x, y, movementRate = 15 }) {
	const a = new Scriptable({ type: TYPE.ACTOR });
	a.pos = { x, y };
	a.oldPos = { x, y };
	a.movementRate = movementRate;
	a.circleSize = 1;
	map.addActor(a, game);
	// movable attaches after addActor, so stamp manually (GemRB AddActor order)
	a.movable = new Movable({ actor: a, map });
	a.movable.stamp();
	return a;
}

test("DoStep golden trace: straight walk at BG2 rate 15 (11.32 px/tick folded to px)", () => {
	const { game, map } = makeWorld(8);
	const a = actor(map, game, { x: 8, y: 6 }); // cell (0,0)
	assert.equal(a.movable.walkTo({ x: 72, y: 6 }), true); // cell (4,0)

	// Four 16-px legs, two ticks each: 11 px then the 5-px finish (scale clamps
	// to 1 on the short remainder, so the node is hit exactly).
	const xs = [];
	for (let t = 0; t < 8; t++) {
		game.advanceTicks(1);
		xs.push(a.pos.x);
	}
	assert.deepEqual(xs, [19, 24, 35, 40, 51, 56, 67, 72]);
	assert.equal(a.pos.y, 6);
	assert.equal(a.movable.inMove, false); // stop() at path end
	assert.equal(a.movable.hasPath, false);
});

test("PauseTarget holds an actor's path and scripts until expiry while queued actions drain", () => {
	const { game, map } = makeWorld(8);
	const a = actor(map, game, { x: 8, y: 6 });
	a.stats = new StatTable();
	a.stats.seedBase(STAT.MOVEMENTRATE, 15);
	let scriptsRun = 0;
	a.scripts[0] = { update: () => void scriptsRun++ };
	game.scriptRegistry = buildScriptRegistry({});
	a.queueActions([{ name: "setglobal", str0: "QueuedWhilePaused", str1: "GLOBAL", int0: 1 }], game);
	assert.equal(a.movable.walkTo({ x: 72, y: 6 }), true);

	const spell = {
		extHeaders: [
			{
				effects: [
					{
						opcode: 165,
						target: 1,
						parameter1: 0,
						parameter2: 0,
						timingMode: 0,
						duration: 1,
						probabilityRangeMin: 0,
						probabilityRangeMax: 100,
					},
				],
			},
		],
	};
	applySpellEffects(a, spell, 0, 1, a, game);
	assert.equal(a.stats.getStat(STAT.CASTERHOLD), 1);
	game.advanceTicks(game.time.ticksPerSec + 1);
	assert.equal(a.stats.getStat(STAT.CASTERHOLD), 1, "effect runs on its expiry pass");
	assert.equal(a.stats.getBase(STAT.CASTERHOLD), 0);
	assert.equal(game.getVariable("QueuedWhilePaused"), 1);
	assert.equal(scriptsRun, 0);
	assert.equal(a.pos.x, 8);
	assert.equal(a.movable.inMove, true);

	game.advanceTicks(STAGGER_TICKS);
	assert.equal(a.stats.getStat(STAT.CASTERHOLD), 0);
	assert.ok(scriptsRun > 0);
	assert.equal(a.pos.x, 72);
});

test("DoStep golden trace: diagonal walk is exactly (8,6) px/tick", () => {
	const { game, map } = makeWorld(5, 5);
	const a = actor(map, game, { x: 8, y: 6 }); // cell (0,0)
	assert.equal(a.movable.walkTo({ x: 72, y: 54 }), true); // cell (4,4)

	// Tile-space normalization: a 16×12 diagonal measures √2 tiles, so the
	// scale lands on exactly 0.5 → (8,6) px per tick, two ticks per cell.
	const pos = [];
	for (let t = 0; t < 8; t++) {
		game.advanceTicks(1);
		pos.push(`${a.pos.x},${a.pos.y}`);
	}
	assert.deepEqual(pos, ["16,12", "24,18", "32,24", "40,30", "48,36", "56,42", "64,48", "72,54"]);
	assert.equal(a.movable.inMove, false);
});

test("DoStep golden trace: sub-pixel rate-1 walk carries fractions across ticks", () => {
	const { game, map } = makeWorld(4);
	const a = actor(map, game, { x: 8, y: 6, movementRate: 1 }); // speed 1500 → 0.7546 px/tick
	assert.equal(a.movable.walkTo({ x: 24, y: 6 }), true); // one 16-px leg

	const xs = [];
	for (let t = 0; t < 22; t++) {
		game.advanceTicks(1);
		xs.push(a.pos.x);
	}
	// exactX folds pos+frac+dx at 0.7546 px/tick: 0-px ticks interleave with
	// 1-px ticks until the <0.7546 px remainder is spent at scale 1 → the
	// 16-px leg takes 22 ticks, not 16 (fraction carry, Movable.cpp:404).
	assert.deepEqual(
		xs,
		[8, 9, 10, 11, 11, 12, 13, 14, 14, 15, 16, 17, 17, 18, 19, 20, 20, 21, 22, 23, 23, 24],
	);
	assert.equal(a.movable.inMove, false); // node consumed with the remainder
	assert.equal(a.movable.hasPath, false);
});

test("DoStep zero speed holds position but keeps the path (Movable.cpp:330)", () => {
	const { game, map } = makeWorld(8);
	const a = actor(map, game, { x: 8, y: 6, movementRate: 0 });
	assert.equal(a.movable.walkTo({ x: 72, y: 6 }), true);
	game.advanceTicks(10);
	assert.equal(a.pos.x, 8);
	assert.equal(a.movable.hasPath, true);
	a.movementRate = 15; // a slow→normal effect (phase 6) would resume the walk
	game.advanceTicks(1);
	assert.equal(a.pos.x, 19);
});

test("collision lookahead: converging walkers hold, then the 15-tick retry re-issues", () => {
	const { game, map } = makeWorld(12);
	const a = actor(map, game, { x: 8, y: 6 }); // cell (0,0), walks east
	const b = actor(map, game, { x: 152, y: 6 }); // cell (9,0), walks west

	assert.equal(a.movable.walkTo({ x: 152, y: 6 }), true); // actor stamps don't block paths
	assert.equal(b.movable.walkTo({ x: 8, y: 6 }), true); // both moving: nobody gets bumped

	// Instrument walkTo to pin the PATH_RETRY_TICKS re-issue cadence.
	let walkToCalls = 0;
	const inner = a.movable.walkTo.bind(a.movable);
	a.movable.walkTo = (dest, goalDistancePx) => {
		walkToCalls++;
		return inner(dest, goalDistancePx);
	};

	// Drive until A converges against B's lookahead (collision hold → the path
	// is dropped and re-issued on the retry window; the stub for bump/backoff).
	let firstHold = null;
	let stable = 0;
	let lastX = a.pos.x;
	for (let t = 0; t < 200 && stable < 16; t++) {
		game.advanceTicks(1);
		assert.ok(b.pos.x - a.pos.x > 12, "actors must never touch");
		if (a.movable.pathAbandoned && !a.movable.hasPath && firstHold === null)
			firstHold = game.gameTime;
		stable = a.pos.x === lastX ? stable + 1 : 0;
		lastX = a.pos.x;
	}
	assert.ok(firstHold !== null, "A must be held by the collision lookahead");
	assert.ok(a.pos.x > 8, "A must have walked toward B before being held");

	// Hold phase: A stands still and re-issues exactly once per 15-tick window.
	while (game.gameTime % PATH_RETRY_TICKS !== 0) game.advanceTicks(1);
	walkToCalls = 0;
	game.advanceTicks(PATH_RETRY_TICKS);
	assert.equal(game.gameTime % PATH_RETRY_TICKS, 0);
	assert.equal(walkToCalls, 1, "the lost path is re-issued exactly once per window");
	assert.equal(a.pos.x, lastX, "the re-issued path is held again at once");

	// Neither moving actor may be bumped aside (MoveAway only pushes idle NPCs).
	const bAtHold = b.pos.x;
	assert.ok(bAtHold < 152 && bAtHold - a.pos.x > 12, "B held face-to-face, nobody shoved");

	// B leaves the area: stamp cleared, actor dead (blockingActorAt skips dead).
	b.movable.unstamp();
	b.internalFlags = IF_REALLYDIED;
	const u = game.gameTime;
	lastX = a.pos.x;
	while (a.pos.x === lastX) game.advanceTicks(1);
	const resume = game.gameTime;
	// walkTo can only fire on a multiple of 15, and it returns before the first
	// step → the actor moves on the tick after the next window boundary. When
	// the death lands exactly on a boundary, that boundary's re-issue already
	// finds the way clear, so resume - 1 may equal u but never predates it.
	assert.equal((resume - 1) % PATH_RETRY_TICKS, 0);
	assert.ok(resume - 1 >= u);
	for (let t = 0; t < 100 && a.movable.hasPath; t++) game.advanceTicks(1);
	assert.equal(a.pos.x, 152); // walks in to B's abandoned spot exactly
	assert.equal(a.movable.inMove, false);
});

test("MoveAway stand-in: an idle NPC parked on the path is bumped aside", () => {
	const { game, map } = makeWorld(12);
	const a = actor(map, game, { x: 8, y: 6 }); // cell (0,0), walks east
	const b = actor(map, game, { x: 152, y: 6 }); // cell (9,0), parked (no path, not moving)

	assert.equal(a.movable.walkTo({ x: 152, y: 6 }), true);
	const bStartX = b.pos.x;

	// A walks in; each time the lookahead finds B ahead, MoveAway nudges B one
	// search-cell along the corridor (GemRB: Actor::MoveAway / bump choreography).
	for (let t = 0; t < 300 && a.movable.inMove; t++) {
		game.advanceTicks(1);
		assert.ok(b.pos.x - a.pos.x > 12, "actors must never touch");
	}
	assert.ok(b.pos.x !== bStartX, "B must have been bumped aside");
	assert.ok(b.movable.hasPath === false, "B was never given a walk of its own");
	assert.equal(a.pos.x, 152, "A walks in to the parked spot");
	assert.equal(a.movable.inMove, false);

	// The bump preserves stamp bookkeeping: B still blocks terrain behind it.
	assert.ok(map.blockingActorAt(b.pos.x, b.pos.y, a) === b, "B stays stamped in place");
});

test("MoveAway never bumps: PC blockers, walkers, and ghosts hold", () => {
	const { game, map } = makeWorld(12);
	const a = actor(map, game, { x: 8, y: 6 });
	const pc = actor(map, game, { x: 152, y: 6 });
	pc.isPC = true; // the player is never pushed

	assert.equal(a.movable.walkTo({ x: 152, y: 6 }), true);
	// Hold against the PC that refuses to move (bumpAway must not push the PC).
	while (!a.movable.pathAbandoned) game.advanceTicks(1);
	assert.ok(game.gameTime > 1, "the hold must not be immediate");
	assert.equal(pc.pos.x, 152, "PC blocker stays put");
	assert.ok(a.pos.x < 152, "A never walks through the PC");
});
