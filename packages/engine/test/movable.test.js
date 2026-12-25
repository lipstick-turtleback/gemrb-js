// Wave-2 faithful port pins: core/Orientation.h + Selectable + Movable state
// slice (round 322). Orientation math, selection/ground-circle hit-test, and
// the movement state machine.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Color,
	clampToOrientation,
	flipOrientation,
	getNextFace,
	getOrient,
	IE_ANI,
	IF,
	MAX_ANIMS,
	MAX_ORIENT,
	Movable,
	MovementState,
	nextOrientation,
	Orient,
	orientedOffset,
	Point,
	prevOrientation,
	reduceToHalf,
	reflectOrientation,
	ScriptableType,
	Selectable,
	SixteenToNine,
	seedInstance,
} from "../src/index.js";

/** In GemRB, an ST_ACTOR object is always a full Actor (Movable.cpp:69 casts As<Actor>),
 * so a bare-Movable stub must carry Actor::PlayArmorSound (Actor.cpp:11800). */
function movableActor(services = {}) {
	const m = new Movable(ScriptableType.ST_ACTOR, services);
	m.playArmorSound = () => {};
	return m;
}

test("orientation helpers (Orientation.h)", () => {
	assert.equal(Orient.S, 0);
	assert.equal(Orient.N, 8);
	assert.equal(Orient.E, 12);
	assert.equal(MAX_ORIENT, 16);
	assert.equal(nextOrientation(Orient.S, 1), Orient.SSW);
	assert.equal(prevOrientation(Orient.S, 1), Orient.SSE);
	assert.equal(clampToOrientation(17), 1);
	assert.equal(reflectOrientation(Orient.S), Orient.N);
	assert.equal(flipOrientation(Orient.S), 16);
	assert.equal(reduceToHalf(Orient.SSW), Orient.S);
	assert.equal(SixteenToNine[Orient.N], 8);
	assert.equal(SixteenToNine[Orient.E], 4);
});

test("getOrient cardinal directions (Orientation.h:107–120)", () => {
	const o = new Point(0, 0);
	assert.equal(getOrient(o, new Point(0, 10)), Orient.S, "south (+y)");
	assert.equal(getOrient(o, new Point(0, -10)), Orient.N, "north (-y)");
	assert.equal(getOrient(o, new Point(10, 0)), Orient.E, "east (+x)");
	assert.equal(getOrient(o, new Point(-10, 0)), Orient.W, "west (-x)");
});

test("getNextFace slow turn + orientedOffset (Orientation.h:122–153)", () => {
	assert.equal(getNextFace(Orient.S, Orient.S), Orient.S, "no turn");
	assert.equal(getNextFace(Orient.S, Orient.SSW), Orient.SSW, "one step clockwise");
	assert.equal(getNextFace(Orient.S, Orient.N), Orient.SSW, "half turn picks clockwise");
	assert.deepEqual(orientedOffset(Orient.S, 5), new Point(0, 5));
	assert.deepEqual(orientedOffset(Orient.N, 5), new Point(0, -5));
	assert.deepEqual(orientedOffset(Orient.E, 5), new Point(5, 0));
	assert.deepEqual(orientedOffset(Orient.W, 5), new Point(-5, 0));
});

test("Selectable CircleSize2Radius + hit-test (Selectable.cpp:18–84)", () => {
	assert.equal(Selectable.circleSize2Radius(1), 3, "size 1 → 3");
	assert.equal(Selectable.circleSize2Radius(2), 4, "size 2 → 4");
	assert.equal(Selectable.circleSize2Radius(3), 8, "size 3 → 8");
	const s = new Selectable(ScriptableType.ST_ACTOR);
	s.circleSize = 1;
	// small circle: exactly its search map tile, -8…7 by -6…5 (TILEEDGE-1)
	const over = (x, y) => Selectable.isOverCircle(new Point(x, y), new Point(0, 0), 1);
	assert.deepEqual([over(-9, 0), over(-8, 0), over(7, 0), over(8, 0)], [false, true, true, false]);
	assert.deepEqual([over(0, -7), over(0, -6), over(0, 5), over(0, 6)], [false, true, true, false]);
	// large circle: ellipse
	assert.ok(Selectable.isOverCircle(new Point(16, 0), new Point(0, 0), 2));
	assert.ok(!Selectable.isOverCircle(new Point(16, 12), new Point(0, 0), 2));
});

test("Selectable select/unselectable + SetCircle (Selectable.cpp:86–115)", () => {
	const s = new Selectable(ScriptableType.ST_ACTOR);
	s.select(1);
	assert.ok(s.isSelected());
	s.select(0x80);
	assert.equal(s.Selected, 0x80);
	s.select(1);
	assert.equal(s.Selected, 0x80, "unselectable guard blocks reselect");
	s.setCircle(2, 1.0, new Color(100, 80, 60, 255));
	assert.equal(s.circleSize, 2);
	assert.equal(s.overColor.r, 50, "halved");
	assert.equal(s.overColor.g, 40);
	assert.equal(s.overColor.a, 255, "alpha unchanged");
});

test("Movable movement state machine (Movable.h:53–107)", () => {
	const m = movableActor();
	assert.equal(m.getMovementState(), MovementState.NoMovement);
	assert.ok(!m.hasMovementInProgress());
	m.setMovementState(MovementState.FindPathScheduled);
	assert.ok(m.hasMovementInProgress(), "scheduled counts as in-progress");
	m.setMovementState(MovementState.Moving);
	assert.ok(m.hasMovementInProgress());
	m.setMovementState(MovementState.PathSearchFailed);
	assert.ok(!m.hasMovementInProgress(), "failed is idle");
});

test("Movable SetStance: death guard, invalid, random attack (Movable.cpp:49–93)", () => {
	seedInstance(1);
	const m = movableActor({ rand: () => 0 });
	m.setStance(IE_ANI.AWAKE);
	assert.equal(m.getStance(), IE_ANI.AWAKE);
	m.setStance(99);
	assert.equal(m.getStance(), IE_ANI.AWAKE, "invalid → AWAKE");
	// death guard
	m.setStanceDirect(IE_ANI.DIE);
	m.setInternalFlag(IF.REALLYDIED, 0);
	m.InternalFlags |= IF.REALLYDIED;
	m.setStance(IE_ANI.AWAKE);
	assert.equal(m.getStance(), IE_ANI.DIE, "dead stance not overridden");
	// random attack: rand 0 < AttackMovements[0]=100 → BACKSLASH
	const m2 = movableActor({ rand: () => 0 });
	m2.setStance(IE_ANI.ATTACK);
	assert.equal(m2.getStance(), IE_ANI.ATTACK_BACKSLASH);
	const m3 = movableActor({ rand: () => 99 });
	m3.setAttackMoveChances([50, 30, 20]);
	m3.setStance(IE_ANI.ATTACK);
	assert.equal(m3.getStance(), IE_ANI.ATTACK_JAB, "99 >= 50+30 → JAB");
});

test("Movable orientation (Movable.cpp:95–110) + ClearPath (Movable.cpp:949–976) + Stop (Movable.cpp:943–975)", () => {
	const m = movableActor();
	m.setOrientation(Orient.E, false);
	assert.equal(m.getOrientation(), Orient.E);
	m.setOrientation(Orient.W, true);
	assert.equal(m.getOrientation(), Orient.E, "slow keeps current");
	assert.equal(m.NewOrientation, Orient.W);
	m.setOrientationFromPoints(new Point(0, 0), new Point(0, 10), false);
	assert.equal(m.getOrientation(), Orient.S);
	// ClearPath resets destination + stance + state
	m.setStanceDirect(IE_ANI.WALK);
	m.path = [{ point: new Point(1, 1) }];
	m.setMovementState(MovementState.Moving);
	m.Destination = new Point(99, 99);
	m.clearPath(true);
	assert.equal(m.getMovementState(), MovementState.NoMovement);
	assert.equal(m.path.length, 0);
	assert.ok(m.Destination.equals(m.Pos), "destination reset to Pos");
	assert.equal(m.getStance(), IE_ANI.AWAKE, "walk stance → awake");
	// Stop clears path
	m.setMovementState(MovementState.Moving);
	m.stop(0);
	assert.equal(m.getMovementState(), MovementState.NoMovement);
});

test("Movable Backoff + GetMostLikelyPosition (Movable.cpp:26–42,154–162)", () => {
	seedInstance(5);
	const m = movableActor();
	m.backoff();
	assert.equal(m.getStance(), IE_ANI.READY);
	assert.ok(m.getRandomBackoff() >= 8 && m.getRandomBackoff() <= 16, "walk backoff range");
	m.decreaseBackoff();
	// most likely position: no path → Pos
	assert.ok(m.getMostLikelyPosition().equals(m.Pos));
	m.path = [
		{ point: new Point(10, 10) },
		{ point: new Point(20, 20) },
		{ point: new Point(30, 30) },
	];
	const ml = m.getMostLikelyPosition();
	assert.ok(ml.equals(new Point(28, 26)), "halfway node (20,20) + (8,6)");
	assert.equal(MAX_ANIMS, 19);
});
