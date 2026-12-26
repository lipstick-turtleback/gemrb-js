// r1449 — pin Movable::WalkTo's guard arms (Movable.cpp:783–849), slice-verified this
// round against upstream: FindPathScheduled skip, the Moving+prevTicks+2 rate limit,
// the PathSearchFailed one-shot for the same destination (files nothing, drops to
// NoMovement), the same-cell SAME-CELL STOP (clears path, HEAD_TURN), and the
// pathAbandoned refusal (clears path, no stance change).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ScriptableType } from "../src/core/Core.js";
import { FindPathRequestType } from "../src/core/PathFinderRequest.js";
import { IE_ANI, Movable, MovementState } from "../src/core/Scriptable/Movable.js";

const mkMovable = () => {
	const mv = new Movable(ScriptableType.ST_ACTOR, {});
	mv.playArmorSound = () => {};
	mv.blocksSearchMap = () => false;
	mv.validTarget = () => false;
	mv.getScriptName = () => "stub";
	mv.SMPos = { x: -1, y: -1, equals: (p) => p.x === -1 && p.y === -1 };
	mv.Pos = new Point(10, 20);
	mv.Destination = new Point(0, 0);
	mv.Ticks = 100;
	mv.filed = [];
	mv.scheduleFindPath = (type, from, dest, min) => {
		mv.filed.push({ type, dest, min });
		mv.setMovementState(MovementState.FindPathScheduled);
	};
	mv.clearPath = () => {
		mv.path = [];
		mv.cleared = (mv.cleared ?? 0) + 1;
	};
	mv.stanceSet = [];
	mv.setStance = (s) => mv.stanceSet.push(s);
	return mv;
};

test("r1449 WalkTo: FindPathScheduled in-flight request is skipped (Movable.cpp:795-799)", () => {
	const mv = mkMovable();
	mv.setMovementState(MovementState.FindPathScheduled);
	mv.walkTo(new Point(50, 60));
	assert.equal(mv.filed.length, 0, "no new request filed");
	assert.deepEqual(mv.Destination, new Point(0, 0), "destination untouched");
});

test("r1449 WalkTo: Moving within 2 ticks of prevTicks is rate-limited (:804-807)", () => {
	const mv = mkMovable();
	mv.setMovementState(MovementState.Moving);
	mv.prevTicks = 99;
	mv.Ticks = 100; // 100 < 99 + 2
	mv.walkTo(new Point(50, 60));
	assert.equal(mv.filed.length, 0);
	mv.Ticks = 101; // 101 >= 99 + 2 → allowed
	mv.walkTo(new Point(50, 60), 7, true);
	assert.equal(mv.filed.length, 1, "reissued once the window passed");
	assert.equal(
		mv.filed[0].type,
		FindPathRequestType.WalkToFromNewPath,
		"repath=true maps to WalkToFromNewPath",
	);
	assert.equal(mv.filed[0].min, 7);
});

test("r1449 WalkTo: PathSearchFailed same-destination is a one-shot no-file (Movable.cpp:818-826)", () => {
	const mv = mkMovable();
	mv.setMovementState(MovementState.PathSearchFailed);
	mv.lastFailedDestination = new Point(50, 60);
	mv.walkTo(new Point(50, 60));
	assert.equal(mv.filed.length, 0, "nothing filed for the failed destination");
	assert.equal(mv.movementState, MovementState.NoMovement, "state consumed (one-shot)");
	assert.deepEqual(mv.Destination, new Point(50, 60));
	// a different destination falls through to a real search
	mv.setMovementState(MovementState.PathSearchFailed);
	mv.walkTo(new Point(70, 80));
	assert.equal(mv.filed.length, 1, "different destination gets a fresh search");
});

test("r1449 WalkTo: same-cell stop clears the path and turns the head (Movable.cpp:838-844)", () => {
	const mv = mkMovable();
	// SMPos is in searchmap tile units: Point(50,60) → tile (3,5) (16x12 tiles)
	mv.SMPos = { x: 3, y: 5, equals: (p) => p.x === 3 && p.y === 5 };
	mv.walkTo(new Point(50, 60));
	assert.equal(mv.filed.length, 0);
	assert.equal(mv.cleared, 1);
	assert.deepEqual(mv.stanceSet, [IE_ANI.HEAD_TURN]);
});

test("r1449 WalkTo: pathAbandoned refuses and clears without a stance change (Movable.cpp:829-836)", () => {
	const mv = mkMovable();
	mv.pathAbandoned = true;
	mv.walkTo(new Point(50, 60));
	assert.equal(mv.filed.length, 0);
	assert.equal(mv.cleared, 1);
	assert.deepEqual(mv.stanceSet, [], "no HEAD_TURN on the abandoned arm");
});
