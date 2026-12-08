// Batch 19 wave-6 Particles (round 395): the spark/particle simulation —
// AddNew slot allocation, AddParticles spawning, the per-path Update physics
// (30 FPS gate, fall/rain/expl/fount), and Draw dispatch. Game/VideoDriver/
// time are injected; RAND is seeded for determinism.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	P_EMPTY,
	P_FADE,
	P_GROW,
	Particles,
	Point,
	SP_PATH,
	SP_SPAWN,
	SP_TYPE,
	seedInstance,
} from "../src/index.js";

const make = (s, opts = {}) =>
	new Particles(s, { getMilliseconds: () => opts.now ?? 1000, game: { GameTime: 0 }, ...opts });

// ── construction / setters ──────────────────────────────────────────────────

test("Particles construction + setters (Particles.h, .cpp:51–67)", () => {
	const p = make(5);
	assert.equal(p.size, 5);
	assert.equal(p.getPhase(), P_FADE);
	p.setRegion(10, 20, 100, 200);
	assert.equal(p.getHeight(), 220, "pos.y + pos.h");
	assert.equal(p.matchPos(new Point(10, 20)), true);
	p.setType(SP_TYPE.CIRCLE, SP_PATH.RAIN, SP_SPAWN.SOME);
	assert.equal(p.type, SP_TYPE.CIRCLE);
	assert.equal(p.path, SP_PATH.RAIN);
	p.setPhase(P_GROW);
	assert.equal(p.getPhase(), P_GROW);
});

// ── AddNew ──────────────────────────────────────────────────────────────────

test("AddNew fills a free slot, true when full (Particles.cpp:79–121)", () => {
	const p = make(1);
	p.setRegion(0, 0, 100, 100);
	assert.equal(p.addNew(new Point(10, 10)), false, "first slot filled");
	assert.equal(p.addNew(new Point(20, 20)), true, "no free slot");
});

test("AddNew FALL state encodes height (Particles.cpp:96–98)", () => {
	const p = make(3);
	p.setRegion(0, 0, 100, 50);
	p.addNew(new Point(5, 5));
	// FALL: st = (MAX_SPARK_PHASE + pos.h) << 4 = (5 + 50) << 4
	const filled = p.points.find((e) => e.state !== -1);
	assert.equal(filled.state, (5 + 50) << 4);
	assert.deepEqual([filled.pos.x, filled.pos.y], [5, 5]);
});

// ── AddParticles ────────────────────────────────────────────────────────────

test("AddParticles spawns sparks (Particles.cpp:188–218)", () => {
	seedInstance(1);
	const p = make(10);
	p.setRegion(0, 0, 100, 100);
	p.addParticles(5);
	const active = p.points.filter((e) => e.state !== -1).length;
	assert.equal(active, 5);
});

// ── Update ──────────────────────────────────────────────────────────────────

test("Update (Particles.cpp:237–328) gates at 30 FPS", () => {
	let now = 0;
	const p = make(3, { now: 0, getMilliseconds: () => now });
	p.setRegion(0, 0, 100, 100);
	p.addNew(new Point(10, 10));
	assert.equal(p.update(), false, "first call within 33ms gate");
	now = 100;
	assert.equal(p.update(), true, "past the gate, a spark draws");
});

test("Update FALL advances y and wraps (Particles.cpp:281–284)", () => {
	const p = make(3, { now: 1000 });
	p.setRegion(0, 0, 100, 100);
	p.addNew(new Point(10, 10));
	const idx = p.points.findIndex((e) => e.state !== -1);
	const before = p.points[idx].pos.y;
	p.update();
	assert.ok(p.points[idx].pos.y > before, "y advances");
	assert.ok(p.points[idx].pos.y < 100, "wrapped within height");
});

test("Update with no sparks goes P_EMPTY (Particles.cpp:325–327)", () => {
	const p = make(3, { now: 1000 });
	p.setRegion(0, 0, 100, 100);
	assert.equal(p.update(), false);
	assert.equal(p.getPhase(), P_EMPTY);
});

test("Update (Particles.cpp:237–328): FULL spawn fills then switches to SP_SPAWN_NONE", () => {
	seedInstance(2);
	const p = make(10, { now: 1000 });
	p.setRegion(0, 0, 100, 100);
	p.spawn_type = SP_SPAWN.FULL;
	p.phase = P_GROW;
	p.update();
	assert.equal(p.spawn_type, SP_SPAWN.NONE);
	assert.ok(
		p.points.some((e) => e.state !== -1),
		"sparks spawned",
	);
});

// ── Draw ────────────────────────────────────────────────────────────────────

test("Draw POINT dispatches to the video driver (Particles.cpp:178–181)", () => {
	const drawn = [];
	const p = make(3, { now: 1000, videoDriver: { drawPoint: (pt, clr) => drawn.push([pt, clr]) } });
	p.setRegion(0, 0, 100, 100);
	p.addNew(new Point(10, 10));
	p.draw(new Point(0, 0));
	assert.equal(drawn.length, 1);
	assert.deepEqual([drawn[0][0].x, drawn[0][0].y], [10, 10]);
});

test("Draw CIRCLE dispatches drawCircle (Particles.cpp:172–174)", () => {
	const drawn = [];
	const p = make(3, { now: 1000, videoDriver: { drawCircle: (...a) => drawn.push(a) } });
	p.setRegion(0, 0, 100, 100);
	p.setType(SP_TYPE.CIRCLE);
	p.addNew(new Point(10, 10));
	p.draw(new Point(0, 0));
	assert.equal(drawn.length, 1);
	assert.equal(drawn[0][1], 2, "radius 2");
});
