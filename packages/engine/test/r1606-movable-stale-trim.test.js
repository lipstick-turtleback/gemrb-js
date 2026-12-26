// SPDX-License-Identifier: GPL-2.0-or-later
// r1606 — Movable::TrimStaleLeadingSteps pinned through the public
// OnPathCalculated entry (Movable.cpp:752–779, trim at :765–776): when the
// request source differs from Pos, leading path nodes that lie behind the
// actor (dot(towardFirst, onward) < 0) and whose successor is walkable are
// dropped, and the new first leg's orientation is recomputed from Pos.
// Also pins the no-trim laws: source == Pos, and no stale nodes.

import assert from "node:assert/strict";
import test from "node:test";
import { getOrient } from "@gemrb-js/formats/core/Orientation.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ScriptableType } from "../src/core/Core.js";
import { FindPathRequestType } from "../src/core/PathFinderRequest.js";
import { Movable, MovementState } from "../src/core/Scriptable/Movable.js";

const mk = () => {
	const mv = new Movable(ScriptableType.ST_ACTOR, { rand: (a) => a });
	mv.svc = () => ({
		rand: (a, b) => (b === undefined ? 0 : a),
		defaultTicksPerSec: 15,
		getGameTicks: () => mv.Ticks,
	});
	mv.handleAnkhegStance = () => {};
	mv.setMovementState = (s) => {
		mv.movementState = s;
	};
	mv.getCurrentArea = () => ({ isWalkableTo: () => true });
	mv.Pos = new Point(100, 100);
	mv.circleSize = 2;
	mv.path = [];
	mv.currentStep = 0;
	return mv;
};

const node = (x, y, orient = 0) => ({ point: new Point(x, y), orient, waypoint: false });

const request = (source, minDistance = 0) => ({
	requestType: FindPathRequestType.WalkTo,
	minDistance,
	source,
	destination: new Point(120, 100),
});

test("r1606 OnPathCalculated drops stale leading nodes behind Pos and reorients the new first leg (Movable.cpp:765–776)", () => {
	const mv = mk();
	// first node (90,100) is behind Pos (100,100): dot((90-100),(110-90)) = -200 < 0 → drop;
	// then (110,100)→(120,100): dot = 10*10 ≥ 0 → stop
	const next = [node(90, 100), node(110, 100), node(120, 100)];
	mv.onPathCalculated(next, request(new Point(0, 0), 16));
	assert.equal(mv.path.length, 2, "one stale node dropped");
	assert.deepEqual([mv.path[0].point.x, mv.path[0].point.y], [110, 100]);
	assert.equal(
		mv.path[0].orient,
		getOrient(new Point(100, 100), new Point(110, 100)),
		"new first leg orientation recomputed from Pos (:777–778)",
	);
	assert.equal(mv.movementState, MovementState.Moving);
	assert.equal(mv.pathfindingDistance, Math.max(2, 16), "max(circleSize, minDistance)");
	assert.equal(mv.requestedGoalDistance, 16, "WalkTo keeps minDistance as goal distance");
});

test("r1606 TrimStaleLeadingSteps (Movable.cpp:585–615) no-ops when source == Pos", () => {
	const mv = mk();
	const next = [node(90, 100), node(110, 100)];
	mv.onPathCalculated(next, request(new Point(100, 100)));
	assert.equal(mv.path.length, 2, "untouched");
	assert.deepEqual([mv.path[0].point.x, mv.path[0].point.y], [90, 100]);
});

test("r1606 TrimStaleLeadingSteps keeps forward nodes and stops at an unwalkable successor (Movable.cpp:769–774)", () => {
	const mv = mk();
	// all nodes ahead: dot ≥ 0 → no drop at all
	mv.onPathCalculated([node(110, 100), node(120, 100)], request(new Point(0, 0)));
	assert.equal(mv.path.length, 2);
	assert.deepEqual([mv.path[0].point.x, mv.path[0].point.y], [110, 100]);

	// behind node whose successor is NOT walkable → break, keep everything
	const mv2 = mk();
	mv2.getCurrentArea = () => ({ isWalkableTo: (from, to) => !(to.x === 110 && to.y === 100) });
	mv2.onPathCalculated([node(90, 100), node(110, 100), node(120, 100)], request(new Point(0, 0)));
	assert.equal(mv2.path.length, 3, "unwalkable second node stops the trim");

	// a 2-node path still trims (loop guard is Size - dropped >= 2, :771)
	const mv3 = mk();
	mv3.onPathCalculated([node(90, 100), node(110, 100)], request(new Point(0, 0)));
	assert.equal(mv3.path.length, 1, "2-node path trims its stale head");
	assert.deepEqual([mv3.path[0].point.x, mv3.path[0].point.y], [110, 100]);
});
