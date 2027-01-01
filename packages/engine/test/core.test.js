// Wave-0 faithful port pins: core/Core.cpp + includes/ie_stats.h (round 310).
// Distance family (hypot truncation, circle factors 4/14), Feet2Pixels iso
// ellipse, the pseudoAtan2-based range checks, EARelation matrix, Schedule's
// half-hour offset, TimeStruct, and the 486-constant ie_stats registry.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	defaultTimeStruct,
	distance,
	EARelationResult,
	eaRelation,
	feet2Pixels,
	GFFlags,
	IE,
	Point,
	personalDistance,
	personalDistanceScriptables,
	personalLineDistance,
	ScriptableType,
	schedule,
	squaredDistance,
	squaredPersonalDistance,
	squaredPersonalDistanceScriptables,
	withinAudibleRange,
	withinPersonalRange,
	withinRange,
} from "../src/index.js";

const actor = (x, y, radius = 0, ea = IE.EA_PC, visual = 28) => ({
	Pos: new Point(x, y),
	Type: ScriptableType.ST_ACTOR,
	circleSize2Radius: () => radius,
	getVisualRange: () => visual,
	getStat: (id) => (id === IE.IE_EA ? ea : 0),
});
const prop = (x, y) => ({ Pos: new Point(x, y), Type: ScriptableType.ST_DOOR });

test("Distance is truncated hypot (Core.cpp:36–42,70–76)", () => {
	assert.equal(distance(new Point(0, 0), actor(3, 4)), 5);
	assert.equal(distance(new Point(0, 0), actor(1, 1)), 1, "sqrt2 truncates");
	assert.equal(distance(actor(0, 0), actor(3, 4)), 5);
	assert.equal(squaredDistance(actor(0, 0), actor(3, 4)), 25);
});

test("PersonalDistance subtracts radius×4, floors at 0 (Core.cpp:44–56)", () => {
	assert.equal(personalDistance(new Point(10, 0), actor(0, 0, 2)), 2, "10 − 2×4");
	assert.equal(personalDistance(new Point(5, 0), actor(0, 0, 2)), 0, "5 − 8 < 0 → 0");
	assert.equal(personalDistance(new Point(10, 0), prop(0, 0)), 10, "non-actor: no circle");
});

test("SquaredPersonalDistance subtracts radius×14 (Core.cpp:58–69)", () => {
	assert.equal(squaredPersonalDistance(new Point(10, 0), actor(0, 0, 2)), 100 - 28);
	assert.equal(squaredPersonalDistance(new Point(3, 0), actor(0, 0, 2)), 0, "9 − 28 < 0 → 0");
});

test("scriptable-scriptable personal distances subtract BOTH circles (Core.cpp:83–113)", () => {
	assert.equal(personalDistanceScriptables(actor(20, 0, 2), actor(0, 0, 3)), 20 - 8 - 12);
	assert.equal(personalDistanceScriptables(actor(5, 0, 2), actor(0, 0, 3)), 0);
	assert.equal(squaredPersonalDistanceScriptables(actor(10, 0, 1), actor(0, 0, 1)), 100 - 14 - 14);
});

test("PersonalLineDistance projection + clamping (Core.cpp:115–146)", () => {
	const s = actor(5, 5);
	const mid = personalLineDistance(new Point(0, 0), new Point(10, 0), s);
	assert.equal(mid.distance, 5);
	assert.ok(Math.abs(mid.proj - 0.5) < 1e-9);
	const beyondV = personalLineDistance(new Point(0, 0), new Point(10, 0), actor(-5, 0));
	assert.equal(beyondV.distance, 5, "clamped to v");
	assert.ok(beyondV.proj < 0);
	const beyondW = personalLineDistance(new Point(0, 0), new Point(10, 0), actor(20, 0));
	assert.equal(beyondW.distance, 10, "clamped to w");
	assert.ok(beyondW.proj > 1);
	const degenerate = personalLineDistance(new Point(3, 3), new Point(3, 3), actor(3, 7));
	assert.equal(degenerate.distance, 4);
	assert.equal(degenerate.proj, 0);
});

test("Feet2Pixels iso ellipse: 16 horizontal, 12 vertical (Core.cpp:175–181)", () => {
	assert.ok(Math.abs(feet2Pixels(1, 0) - 16) < 1e-4);
	assert.ok(Math.abs(feet2Pixels(1, Math.PI / 2) - 12) < 1e-4);
	assert.ok(Math.abs(feet2Pixels(2, 0) - 32) < 1e-4);
	// 45°: sqrt(1/(cos²/256 + sin²/144)) ≈ 13.71
	const d = feet2Pixels(1, Math.PI / 4);
	assert.ok(d > 13 && d < 14, `45° radius ${d}`);
});

test("WithinRange rides the ellipse (Core.cpp:201–205)", () => {
	const a = actor(0, 0);
	assert.ok(
		withinRange(a, new Point(16, 0), 1),
		"1 foot horizontal = 16px (1/256 exact in float32)",
	);
	assert.ok(!withinRange(a, new Point(17, 0), 1));
	// float32 quirk kept: 1/144 is inexact, so Feet2Pixels(1, 3π/2) = 11.999999
	// and the vertical boundary is EXCLUSIVE at exactly 12px (upstream too).
	assert.ok(!withinRange(a, new Point(0, 12), 1), "vertical 12px misses by float32 rounding");
	assert.ok(withinRange(a, new Point(0, 11), 1));
	assert.ok(!withinRange(a, new Point(0, 13), 1));
	assert.ok(withinRange(a, new Point(448, 0), 28), "visual range 28 feet = 448px");
});

test("WithinPersonalRange compensates the circle (Core.cpp:207–217)", () => {
	const a = actor(0, 0, 2);
	assert.ok(withinPersonalRange(a, new Point(24, 0), 1), "24 − 8 = 16 ≤ 16");
	assert.ok(!withinPersonalRange(a, new Point(25, 0), 1));
	const b = actor(24, 0, 2);
	assert.ok(withinPersonalRange(a, b, 1), "both circles: 24 − 8 − 8 = 8 ≤ 16");
});

test("WithinAudibleRange per-game laws (Core.cpp:188–199)", () => {
	const a = actor(0, 0, 0, IE.EA_PC, 28);
	const bg2 = { hasFeature: (f) => f === GFFlags.BETTER_OF_HEARING };
	assert.ok(withinAudibleRange(a, new Point(42 * 16, 0), bg2), "1.5 × 28 = 42 feet");
	assert.ok(!withinAudibleRange(a, new Point(43 * 16, 0), bg2));
	const bg1 = { hasFeature: () => false };
	assert.ok(withinAudibleRange(a, new Point(28 * 16, 0), bg1), "fixed 28 feet");
	assert.ok(!withinAudibleRange(a, new Point(29 * 16, 0), bg1));
	const pst = { hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS };
	assert.ok(withinAudibleRange(a, new Point(28 * 16, 0), pst), "visual range");
	// int division: visual 27 → 3*27/2 = 40 (not 40.5)
	const odd = actor(0, 0, 0, IE.EA_PC, 27);
	assert.ok(withinAudibleRange(odd, new Point(40 * 16, 0), bg2));
	assert.ok(!withinAudibleRange(odd, new Point(41 * 16, 0), bg2));
});

test("EARelation matrix; non-actors are enemies (Core.cpp:221–252)", () => {
	const F = EARelationResult.EAR_FRIEND;
	const N = EARelationResult.EAR_NEUTRAL;
	const H = EARelationResult.EAR_HOSTILE;
	const pc = actor(0, 0, 0, IE.EA_PC);
	const enemy = actor(0, 0, 0, IE.EA_ENEMY);
	const neutral = actor(0, 0, 0, IE.EA_NEUTRAL);
	assert.equal(eaRelation(pc, pc), F);
	assert.equal(eaRelation(pc, enemy), H);
	assert.equal(eaRelation(pc, neutral), N);
	assert.equal(eaRelation(enemy, pc), H);
	assert.equal(eaRelation(enemy, enemy), F);
	assert.equal(eaRelation(enemy, neutral), N);
	assert.equal(eaRelation(neutral, pc), N);
	assert.equal(eaRelation(neutral, enemy), N);
	assert.equal(eaRelation(prop(0, 0), pc), H, "non-actor owner = EA_ENEMY");
	// cutoff edges: 30 is still good, 200 is evil
	assert.equal(eaRelation(actor(0, 0, 0, 30), actor(0, 0, 0, 30)), F);
	assert.equal(eaRelation(actor(0, 0, 0, 200), actor(0, 0, 0, 200)), F);
	assert.equal(eaRelation(actor(0, 0, 0, 31), actor(0, 0, 0, 199)), N);
});

test("TimeStruct BG2 values + GetHour/Ticks2Ms (Interface.h:101–119, Interface.cpp:895–915)", () => {
	const t = defaultTimeStruct();
	assert.equal(t.round_sec, 6);
	assert.equal(t.turn_sec, 60);
	assert.equal(t.round_size, 90);
	assert.equal(t.rounds_per_turn, 10);
	assert.equal(t.attack_round_size, 100);
	assert.equal(t.hour_sec, 300);
	assert.equal(t.hour_size, 4500);
	assert.equal(t.day_sec, 7200);
	assert.equal(t.day_size, 108000);
	assert.equal(t.fade_reset, 150);
	assert.equal(t.getHour(0), 0);
	assert.equal(t.getHour(4500), 1, "one game hour = 4500 ticks");
	assert.equal(t.getHour(108000), 0, "day wrap");
	assert.equal(t.ticks2Ms(15), 1000);
	assert.equal(t.ticks2Ms(1), 66, "int division");
});

test("Schedule half-hour offset: bit 0 = 00:30–01:29 (Core.cpp:254–260, globals.h:150)", () => {
	const t = defaultTimeStruct();
	// game clock HH:MM → ticks = (HH*60+MM)*5*15
	const ticks = (h, m) => (h * 60 + m) * 5 * 15;
	assert.ok(schedule(1 << 0, ticks(0, 30), t), "00:30 → bit 0");
	assert.ok(schedule(1 << 0, ticks(1, 29), t), "01:29 → bit 0");
	assert.ok(!schedule(1 << 0, ticks(1, 30), t), "01:30 → bit 1");
	assert.ok(schedule(1 << 1, ticks(1, 30), t));
	assert.ok(schedule(1 << 4, ticks(0, 0), t), "00:00 wraps to bit 4 (unsigned GetHour input)");
	assert.ok(!schedule(1 << 0, ticks(0, 0), t));
	assert.ok(!schedule(1 << 0, ticks(2, 0), t));
	assert.ok(schedule(0xffffffff, ticks(13, 37), t), "all-day schedule");
	assert.ok(!schedule(0, ticks(13, 37), t));
});

test("ie_stats registry spot checks (includes/ie_stats.h)", () => {
	assert.equal(IE.IE_EA, 234);
	assert.equal(IE.EA_GOODCUTOFF, 30);
	assert.equal(IE.EA_EVILCUTOFF, 200);
	assert.equal(IE.EA_ENEMY, 255);
	assert.equal(IE.EA_PC, 2);
	assert.equal(IE.IE_HITPOINTS, 0);
	assert.equal(IE.IE_MINHITPOINTS, 83);
	assert.equal(IE.STATE_DEAD, 0x800);
	assert.equal(IE.STATE_EXPLODING, 0x100);
	// composites stay unsigned (>>> 0 law)
	assert.equal(IE.STATE_CANTMOVE, 0x180fe9);
	assert.equal(IE._DEAD_STATES, 0x0fc0);
	assert.ok(IE.STATE_MINDLESS > 0, "0x80102025 must not go negative");
	assert.equal(IE.STATE_MINDLESS, 0x80102025);
	assert.equal(IE.AL_TRUE_NEUTRAL, IE.AL_LC_NEUTRAL | IE.AL_GE_NEUTRAL);
	assert.equal(Object.isFrozen(IE), true);
});

test("the distance helpers call methods the real Actor has (Shout crashed on GetVisualRange)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	for (const m of ["circleSize2Radius", "getVisualRange", "getStat"])
		assert.equal(typeof Actor.prototype[m], "function", m);
});

test("the class-level accessors are GetClassLevel by ISCLASS index (Actor.h:1010–1021)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const a = new Actor({});
	const asked = [];
	a.getClassLevel = (i) => (asked.push(i), 7);
	const order = ["Fighter", "Mage", "Thief", "Barbarian", "Bard", "Cleric", "Druid", "Monk"];
	for (const n of order) assert.equal(a[`get${n}Level`](), 7, n);
	assert.deepEqual(asked, [0, 1, 2, 3, 4, 5, 6, 7]);
});
