// SPDX-License-Identifier: GPL-2.0-or-later
// r1595 — Movable movement-cluster verification pins:
// WalkTo (Movable.cpp:768–830), OnPathCalculated (:699–779), DoStep (:319–546),
// RandomWalk (:855–928). Audited branch-for-branch against upstream; these tests
// pin the laws: rate-limit/failed-search one-shot/pathAbandoned/same-cell guards,
// the four OnPathCalculated request types, DoStep's scheduler pickup, zero-delta,
// near-goal, bump/backoff, wall and normal-step laws, and RandomWalk's wait/spin/
// counter/home laws.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { FindPathRequestType, NULL_PATH_REQUEST_ID } from "../src/core/PathFinderRequest.js";
import { IE_ANI, Movable, MovementState } from "../src/core/Scriptable/Movable.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";

const mk = (over = {}) => {
	const calls = {
		scheduled: [],
		clearPath: [],
		stance: [],
		ankheg: [],
		released: 0,
		front: [],
		wait: [],
		bumpBack: 0,
		walkTo: [],
		onPathCalculated: [],
	};
	const mv = new Movable(ScriptableType.ST_ACTOR, { rand: (a) => a });
	mv.svc = () => ({
		rand: (a, b) => (b === undefined ? 0 : a),
		defaultTicksPerSec: 15,
		getGameTicks: () => mv.Ticks,
	});
	mv.playArmorSound = () => {};
	mv.getInternalFlag = () => mv.InternalFlags ?? 0;
	mv.getScriptName = () => "stub";
	mv.validTarget = () => false;
	mv.blocksSearchMap = () => false;
	mv.isInExtendedParty = () => false;
	mv.handleAnkhegStance = (b) => calls.ankheg.push(b);
	mv.scheduleFindPath = (type, source, dest, minDistance) =>
		calls.scheduled.push({ type, source, dest, minDistance });
	mv.releaseCurrentAction = () => calls.released++;
	mv.addActionInFront = (a) => calls.front.push(a);
	mv.setWait = (t) => calls.wait.push(t);
	mv.bumpBack = () => calls.bumpBack++;
	mv.onPathCalculated = (p, r) => calls.onPathCalculated.push([p, r]);
	mv.setStanceDirect = (s) => calls.stance.push(s);
	Object.assign(mv, over);
	mv._calls = calls;
	return mv;
};

const node = (x, y, orient = 0) => ({ point: new Point(x, y), orient, waypoint: false });

test("r1595 WalkTo: FindPathScheduled in flight → no reissue (:793–797)", () => {
	const mv = mk();
	mv.movementState = MovementState.FindPathScheduled;
	mv.Ticks = 50;
	mv.walkTo(new Point(500, 500), 16);
	assert.equal(mv._calls.scheduled.length, 0);
	assert.equal(mv.Destination.x, 0, "destination untouched");
});

test("r1595 WalkTo: Moving rate-limit Ticks < prevTicks+2, else reissue (:800–805)", () => {
	const mv = mk();
	mv.movementState = MovementState.Moving;
	mv.prevTicks = 100;
	mv.Ticks = 101;
	mv.walkTo(new Point(500, 500));
	assert.equal(mv._calls.scheduled.length, 0, "rate-limited one tick later");
	mv.Ticks = 102;
	mv.walkTo(new Point(500, 500));
	assert.equal(mv._calls.scheduled.length, 1, "reissued at +2 ticks");
	assert.equal(mv.prevTicks, 102);
	assert.deepEqual([mv.Destination.x, mv.Destination.y], [500, 500]);
});

test("r1595 WalkTo: PathSearchFailed one-shot for same dest, fresh search otherwise (:808–824)", () => {
	const mv = mk();
	mv.movementState = MovementState.PathSearchFailed;
	mv.lastFailedDestination = new Point(300, 300);
	mv.Ticks = 10;
	mv.walkTo(new Point(300, 300));
	assert.equal(mv.movementState, MovementState.NoMovement, "consumed → NoMovement");
	assert.deepEqual([mv.Destination.x, mv.Destination.y], [300, 300]);
	assert.equal(mv._calls.scheduled.length, 0, "nothing filed for the failed dest");
	mv.walkTo(new Point(400, 400));
	assert.equal(mv._calls.scheduled.length, 1, "different dest files a real search");
	assert.equal(mv._calls.scheduled[0].type, FindPathRequestType.WalkTo);
});

test("r1595 WalkTo: pathAbandoned → ClearPath(true), no stance, no file (:826–838); same-cell → HEAD_TURN (:840–845)", () => {
	const mv = mk();
	mv.Ticks = 5;
	mv.pathAbandoned = true;
	const cleared = [];
	mv.clearPath = (b) => cleared.push(b);
	mv.walkTo(new Point(200, 200));
	assert.deepEqual(cleared, [true], "ClearPath(true) on abandoned path");
	assert.equal(mv._calls.scheduled.length, 0);
	assert.equal(mv._calls.stance.length, 0, "no HEAD_TURN for the abandoned case");

	const mv2 = mk();
	mv2.Ticks = 5;
	mv2.Pos = new Point(160, 96); // navmap → SM cell (10, 8)
	mv2.SMPos = new SearchmapPoint(mv2.Pos);
	mv2.clearPath = (b) => cleared.push(b);
	mv2.setStance = (s) => mv2._calls.stance.push(s);
	mv2.walkTo(new Point(165, 100)); // same searchmap cell (10, 8)
	assert.deepEqual(cleared, [true, true]);
	assert.deepEqual(mv2._calls.stance, [IE_ANI.HEAD_TURN], "same-cell stop spins head");
	assert.equal(mv2._calls.scheduled.length, 0);
});

test("r1595 WalkTo: normal files WalkTo / WalkToFromNewPath with minDistance (:847)", () => {
	const mv = mk();
	mv.Ticks = 42;
	mv.Pos = new Point(10, 10);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.walkTo(new Point(900, 900), 24);
	assert.equal(mv._calls.scheduled.length, 1);
	assert.equal(mv._calls.scheduled[0].type, FindPathRequestType.WalkTo);
	assert.deepEqual([mv._calls.scheduled[0].dest.x, mv._calls.scheduled[0].dest.y], [900, 900]);
	assert.equal(mv._calls.scheduled[0].minDistance, 24);
	assert.deepEqual([mv._calls.scheduled[0].source.x, mv._calls.scheduled[0].source.y], [10, 10]);
	mv.walkTo(new Point(800, 800), 8, true);
	assert.equal(mv._calls.scheduled[1].type, FindPathRequestType.WalkToFromNewPath);
});

const req = (type, minDistance = 0, source = new Point(0, 0), destination = new Point(0, 0)) => ({
	requestType: type,
	minDistance,
	source,
	destination,
});

test("r1595 OnPathCalculated WalkTo success: replace path, distance floor, goal range, Moving (:718–732)", () => {
	const mv = mk();
	mv.circleSize = 2;
	mv.Pos = new Point(0, 0);
	const cleared = [];
	mv.clearPath = (b) => cleared.push(b);
	const fresh = [node(10, 0), node(20, 0)];
	mv.onPathCalculated = Movable.prototype.onPathCalculated;
	mv.onPathCalculated(
		fresh,
		req(FindPathRequestType.WalkTo, 48, new Point(0, 0), new Point(20, 0)),
	);
	assert.deepEqual(cleared, [false], "ClearPath(false) — keep destination");
	assert.equal(mv.path.length, 2);
	assert.equal(mv.pathfindingDistance, 48, "max(circleSize, minDistance)");
	assert.equal(mv.requestedGoalDistance, 48, "WalkTo carries the order range");
	assert.equal(mv.movementState, MovementState.Moving);
	assert.deepEqual(mv._calls.ankheg, [false]);
	assert.equal(mv.pathRequestId, NULL_PATH_REQUEST_ID);
});

test("r1595 OnPathCalculated WalkTo failure: PathSearchFailed + lastFailedDestination; repath counts tries (:734–747)", () => {
	const mv = mk();
	mv.Pos = new Point(0, 0);
	mv.onPathCalculated = Movable.prototype.onPathCalculated;
	mv.onPathCalculated([], req(FindPathRequestType.WalkTo, 0, new Point(0, 0), new Point(77, 77)));
	assert.equal(mv.movementState, MovementState.PathSearchFailed);
	assert.deepEqual([mv.lastFailedDestination.x, mv.lastFailedDestination.y], [77, 77]);
	assert.equal(mv.pathTries, 0, "plain WalkTo does not count tries");
	mv.onPathCalculated(
		[],
		req(FindPathRequestType.WalkToFromNewPath, 0, new Point(0, 0), new Point(88, 88)),
	);
	assert.equal(mv.pathTries, 1, "WalkToFromNewPath counts (MAX_PATH_TRIES cap)");

	const mv2 = mk();
	mv2.Pos = new Point(0, 0);
	mv2.path = [node(5, 5)];
	mv2.movementState = MovementState.Moving;
	mv2.onPathCalculated = Movable.prototype.onPathCalculated;
	mv2.onPathCalculated([], req(FindPathRequestType.WalkTo, 0, new Point(0, 0), new Point(9, 9)));
	assert.equal(mv2.movementState, MovementState.Moving, "old path kept → Moving");
	assert.equal(mv2.path.length, 1, "old path survives a failed re-search");
});

test("r1595 OnPathCalculated AddWaypoint: mark last old step, append, carry range (:749–764)", () => {
	const mv = mk();
	mv.Pos = new Point(0, 0);
	mv.path = [node(5, 5), node(10, 10)];
	mv.onPathCalculated = Movable.prototype.onPathCalculated;
	mv.onPathCalculated(
		[node(15, 15)],
		req(FindPathRequestType.AddWaypoint, 32, new Point(10, 10), new Point(15, 15)),
	);
	assert.equal(mv.path[1].waypoint, true, "last old step becomes the waypoint");
	assert.equal(mv.path.length, 3);
	assert.deepEqual([mv.path[2].point.x, mv.path[2].point.y], [15, 15]);
	assert.equal(mv.requestedGoalDistance, 32);
	assert.equal(mv.movementState, MovementState.Moving);

	const mv2 = mk();
	mv2.Pos = new Point(0, 0);
	mv2.path = [node(5, 5)];
	mv2.onPathCalculated = Movable.prototype.onPathCalculated;
	mv2.onPathCalculated(
		[],
		req(FindPathRequestType.AddWaypoint, 0, new Point(5, 5), new Point(9, 9)),
	);
	assert.equal(
		mv2.movementState,
		MovementState.Moving,
		"empty waypoint keeps the held path Moving",
	);
	assert.equal(mv2.path.length, 1);
});

test("r1595 OnPathCalculated RunAway: path replaced, range zeroed (:766–772)", () => {
	const mv = mk();
	mv.Pos = new Point(0, 0);
	mv.requestedGoalDistance = 99;
	mv.onPathCalculated = Movable.prototype.onPathCalculated;
	mv.onPathCalculated(
		[node(50, 50)],
		req(FindPathRequestType.RunAway, 0, new Point(0, 0), new Point(50, 50)),
	);
	assert.equal(mv.path.length, 1);
	assert.equal(mv.requestedGoalDistance, 0);
	assert.equal(mv.movementState, MovementState.Moving);
	assert.deepEqual(mv._calls.ankheg, [false]);
	mv.onPathCalculated([], req(FindPathRequestType.RunAway, 0, new Point(0, 0), new Point(0, 0)));
	assert.equal(mv.movementState, MovementState.NoMovement, "empty run-away path → NoMovement");
});

const mkArea = (over = {}) => {
	const area = {
		services: { gameControl: { inCutSceneMode: () => false, inCutscene: () => false } },
		game: null,
		tileProps: { size: { w: 200, h: 200 }, paintSearchMap: () => {} },
		getStepTime: () => 16,
		getBlocked: () => 0,
		getActorAt: () => null,
		clearSearchMapFor: () => {},
		randomWalkStep: () => null,
		getPathFinderScheduler: () => ({
			isPathCalculated: () => false,
			isRequestLive: () => false,
		}),
		isWalkableTo: () => true,
		getCurrentArea: () => area,
		...over,
	};
	return area;
};

test("r1595 DoStep: no movement in progress → bump-back only when bumped (:321–327)", () => {
	const mv = mk();
	mv.movementState = MovementState.NoMovement;
	mv.bumped = true;
	mv.doStep(1, 100, { Ticks: 100 });
	assert.equal(mv._calls.bumpBack, 1);
	mv.bumped = false;
	mv.doStep(1, 101, { Ticks: 101 });
	assert.equal(mv._calls.bumpBack, 1, "not bumped → no BumpBack");
});

test("r1595 DoStep: zero walkScale → READY stance + timeStartStep (:330–335); time gate (:337–339)", () => {
	const mv = mk({ movementState: MovementState.Moving, path: [node(50, 50)] });
	mv.doStep(0, 100, { Ticks: 100 });
	assert.deepEqual(mv._calls.stance, [IE_ANI.READY]);
	assert.equal(mv.timeStartStep, 100);
	const mv2 = mk({ movementState: MovementState.Moving, path: [node(50, 50)] });
	mv2.Pos = new Point(10, 10);
	mv2.timeStartStep = 100;
	mv2.doStep(1, 100, { Ticks: 100 });
	assert.deepEqual([mv2.Pos.x, mv2.Pos.y], [10, 10], "time <= timeStartStep → parked");
});

test("r1595 DoStep: FindPathScheduled picks up calculated path, or resolves vanished request (:341–366)", () => {
	const area = mkArea();
	const taken = { path: [node(9, 9)], request: req(FindPathRequestType.WalkTo) };
	area.getPathFinderScheduler = () => ({
		isPathCalculated: () => true,
		takeCalculatedPath: () => taken.path,
		takeCompletedRequest: () => taken.request,
		isRequestLive: () => true,
	});
	const mv = mk({ movementState: MovementState.FindPathScheduled });
	mv.area = area;
	mv.pathRequestId = 77;
	mv.pathRequestMap = area;
	mv.doStep(1, 100, { Ticks: 100 });
	assert.equal(mv._calls.onPathCalculated.length, 1);
	assert.equal(mv._calls.onPathCalculated[0][0], taken.path);

	const area2 = mkArea();
	const mv2 = mk({ movementState: MovementState.FindPathScheduled });
	mv2.area = area2;
	mv2.pathRequestId = 88;
	mv2.pathRequestMap = area2;
	mv2.Pos = new Point(3, 3);
	mv2.path = [node(3, 3)];
	mv2.doStep(1, 100, { Ticks: 100 });
	assert.equal(mv2.pathRequestId, NULL_PATH_REQUEST_ID, "vanished request resolved by hand");
	assert.equal(mv2._calls.onPathCalculated.length, 0, "no result to consume");
	// the held path keeps the actor Moving until the skip-loop consumes the node
	// (AdvancePastReachedStep → ClearPath(true) → NoMovement), same as upstream.
});

test("r1595 DoStep: normal step moves Pos by the scaled delta, sets stance/orientation/time (:455–543)", () => {
	const area = mkArea({ getStepTime: () => 16 });
	const mv = mk({ movementState: MovementState.Moving });
	mv.area = area;
	mv.Pos = new Point(100, 100);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.path = [node(200, 100, 2)];
	mv.blocksSearchMap = () => true;
	let painted = 0;
	area.tileProps.paintSearchMap = () => painted++;
	mv.doStep(1, 100, { Ticks: 100 });
	// remaining=(100,0); scale=min((2/16)/(100/16)*16, 1)=min(3.2,1)=1 → dx=100... clamped by leg: full leg
	assert.ok(mv.Pos.x > 100, "moved toward the step");
	assert.equal(mv.Pos.y, 100);
	assert.equal(mv.timeStartStep, 100);
	assert.equal(mv.Orientation, 2, "SetOrientation(step.orient, false)");
	assert.ok(painted > 0, "search map repainted for a blocking mover");
	assert.ok(
		mv._calls.stance.includes(IE_ANI.WALK) || mv._calls.stance.includes(IE_ANI.RUN),
		"walk/run stance set",
	);
});

test("r1595 DoStep: partial leg keeps the sub-pixel fraction in stepFraction (:381–397)", () => {
	const area = mkArea({ getStepTime: () => 4 }); // factor 4 → scale = (0.125/6.25)*4 = 0.08
	const mv = mk({ movementState: MovementState.Moving });
	mv.area = area;
	mv.Pos = new Point(100, 100);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.path = [node(200, 100, 0)];
	mv.doStep(1, 100, { Ticks: 100 });
	// dx = 100 * 0.08 = 8 exactly → Pos.x = 108, fraction 0
	assert.equal(mv.Pos.x, 108);
	assert.equal(mv.stepFractionX, 0);
	assert.equal(mv.movementState, MovementState.Moving, "path not exhausted → still Moving");
});

test("r1595 DoStep: zero-delta abandon (stepTime 0) → ClearPath + pathAbandoned (:400–411)", () => {
	const area = mkArea({ getStepTime: () => 0 });
	const mv = mk({ movementState: MovementState.Moving });
	mv.area = area;
	mv.Pos = new Point(100, 100);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.path = [node(200, 100, 0)];
	const cleared = [];
	mv.clearPath = (b) => cleared.push(b);
	mv.doStep(1, 100, { Ticks: 100 });
	assert.deepEqual(cleared, [true]);
	assert.equal(mv.pathAbandoned, true);
	assert.deepEqual([mv.Pos.x, mv.Pos.y], [100, 100], "no movement on zero delta");
});

test("r1595 DoStep: near-goal abandon on the last node within range (:440–478)", () => {
	const blocker = {
		Pos: new Point(112, 100),
		circleSize: 2,
		blocksSearchMap: () => true,
		validTarget: () => true,
		bumpAway: () => {},
	};
	const area = mkArea({
		getStepTime: () => 16,
		getActorAt: () => blocker,
	});
	const mv = mk({ movementState: MovementState.Moving });
	mv.area = area;
	mv.Pos = new Point(100, 100);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.circleSize = 1;
	mv.path = [node(110, 100, 0)]; // 10px away ≤ 1 foot (16px) cutoff
	mv.requestedGoalDistance = 0;
	mv.blocksSearchMap = () => true;
	const cleared = [];
	mv.clearPath = (b) => cleared.push(b);
	mv.doStep(1, 100, { Ticks: 100 });
	assert.deepEqual(cleared, [true], "close to goal on the last node → abandon");
	assert.equal(mv.pathAbandoned, true);
	assert.equal(mv.NewOrientation, mv.Orientation);
});

test("r1595 DoStep: bump when both bumpable, backoff otherwise (:480–503)", () => {
	const bumped = [];
	const blocker = {
		Pos: new Point(112, 100),
		circleSize: 2,
		blocksSearchMap: () => true,
		validTarget: (f) => f === GA.ONLY_BUMPABLE,
		bumpAway: (from, dx, dy) => bumped.push([dx, dy]),
	};
	const area = mkArea({ getStepTime: () => 16, getActorAt: () => blocker });
	const mv = mk({ movementState: MovementState.Moving });
	mv.area = area;
	mv.Pos = new Point(100, 100);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.circleSize = 1;
	mv.path = [node(110, 100, 0), node(200, 100, 0)]; // not the last node → no near-goal abandon
	mv.blocksSearchMap = () => true;
	mv.validTarget = (f) => f === GA.CAN_BUMP;
	mv.doStep(1, 100, { Ticks: 100 });
	assert.equal(bumped.length, 1, "CAN_BUMP + ONLY_BUMPABLE → BumpAway");
	assert.equal(
		mv.Pos.x,
		110,
		"upstream falls through to the move after BumpAway (no return, :497)",
	);

	const mv2 = mk({ movementState: MovementState.Moving });
	mv2.area = area;
	mv2.Pos = new Point(100, 100);
	mv2.SMPos = new SearchmapPoint(mv2.Pos);
	mv2.circleSize = 1;
	mv2.path = [node(110, 100, 0), node(200, 100, 0)];
	mv2.blocksSearchMap = () => true;
	mv2.validTarget = () => false; // cannot bump
	mv2.doStep(1, 100, { Ticks: 100 });
	assert.equal(bumped.length, 1, "no second bump");
	assert.ok(mv2.randomBackoff > 0, "backoff() rolled a wait");
	assert.deepEqual(mv2._calls.stance, [IE_ANI.READY], "backoff parks in READY");
});

test("SCENEWEDGE-1: in a cut scene nobody waits for a creature that stands still and cannot be pushed", () => {
	const step = (scene, blockerMoves) => {
		const keg = {
			Pos: new Point(112, 100),
			circleSize: 2,
			blocksSearchMap: () => true,
			validTarget: () => false,
			hasMovementInProgress: () => blockerMoves,
		};
		const area = mkArea({ getStepTime: () => 16, getActorAt: () => keg });
		area.services = { ...area.services, gameControl: { inCutscene: () => scene } };
		const mv = mk({ movementState: MovementState.Moving });
		mv.area = area;
		mv.Pos = new Point(100, 100);
		mv.SMPos = new SearchmapPoint(mv.Pos);
		mv.circleSize = 1;
		mv.path = [node(110, 100, 0), node(200, 100, 0)];
		mv.blocksSearchMap = () => true;
		mv.validTarget = () => false;
		mv.doStep(1, 100, { Ticks: 100 });
		return mv.Pos.x;
	};
	assert.equal(step(false, false), 100, "in the game it waits");
	assert.equal(step(true, false), 110, "in a scene it goes on");
	assert.equal(step(true, true), 100, "who walks by is let past");
});

test("WEDGE-1: a step that the route leaves free is not refused by the rounder shape of the creature beside it", () => {
	// Kylie of the save and the kegs of Shaengarne: her route east brushed the circle of the keg above her.
	const step = ({ from, to, moves = false }) => {
		const keg = {
			Pos: new Point(997, 1024),
			circleSize: 2,
			blocksSearchMap: () => true,
			validTarget: () => false,
			hasMovementInProgress: () => moves,
		};
		const area = mkArea({ getStepTime: () => 16, getActorAt: () => keg });
		const mv = mk({ movementState: MovementState.Moving });
		mv.area = area;
		mv.Pos = new Point(...from);
		mv.SMPos = new SearchmapPoint(mv.Pos);
		mv.circleSize = 2;
		mv.path = [node(...to, 0), node(1300, 1036, 0)];
		mv.blocksSearchMap = () => true;
		mv.validTarget = () => false;
		mv.doStep(1, 100, { Ticks: 100 });
		return [mv.Pos.x, mv.Pos.y];
	};
	assert.deepEqual(step({ from: [990, 1037], to: [1000, 1036] }), [1000, 1036], "past the keg");
	assert.deepEqual(
		step({ from: [990, 1037], to: [1000, 1036], moves: true }),
		[990, 1037],
		"not past who walks",
	);
	assert.deepEqual(
		step({ from: [990, 1030], to: [984, 1036] }),
		[984, 1036],
		"out of its tiles again",
	);
	assert.deepEqual(
		step({ from: [975, 1050], to: [992, 1027] }),
		[975, 1050],
		"never into its own tiles",
	);
});

test("r1595 DoStep: wall abandon releases the current action (:505–527)", () => {
	const area = mkArea({
		getStepTime: () => 16,
		getBlocked: () => PATH_MAP_FLAGS.SIDEWALL, // all four probe pixels are wall
	});
	const mv = mk({ movementState: MovementState.Moving });
	mv.area = area;
	mv.Pos = new Point(100, 100);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.circleSize = 1;
	mv.path = [node(200, 100, 0), node(300, 100, 0)];
	mv.blocksSearchMap = () => true;
	const cleared = [];
	mv.clearPath = (b) => cleared.push(b);
	mv.doStep(1, 100, { Ticks: 100 });
	assert.deepEqual(cleared, [true], "inside a wall → ClearPath(true)");
	assert.equal(mv._calls.released, 1, "ReleaseCurrentAction so MoveToPoint does not loop");
	assert.deepEqual([mv.Pos.x, mv.Pos.y], [100, 100]);
});

test("r1595 RandomWalk: offscreen canStop → wait, no move (:863–867)", () => {
	const area = mkArea();
	area.services.gameControl = { viewport: () => ({ pointInside: () => false }) };
	const mv = mk({ movementState: MovementState.NoMovement });
	mv.area = area;
	mv.Pos = new Point(10, 10);
	mv.CurrentAction = { int0Parameter: 0, int1Parameter: 0 };
	mv.randomWalk(true, false, { rand: (a, b) => a }); // rand(1,40) → 1
	assert.deepEqual(mv._calls.wait, [15 * 1], "SetWait(defaultTicksPerSec * Roll(1,40,0))");
	assert.equal(mv.movementState, MovementState.NoMovement);
});

test("r1595 RandomWalk: coin flip queues RandomTurn(3) in front of the held action (:868–881)", () => {
	const area = mkArea();
	area.services.gameControl = { viewport: () => ({ pointInside: () => true }) };
	const mv = mk({ movementState: MovementState.NoMovement });
	mv.area = area;
	mv.Pos = new Point(10, 10);
	mv.CurrentAction = { int0Parameter: 5, int1Parameter: 0 };
	const turn = { int0Parameter: 0 };
	const runtime = { rand: (a, b) => (b === undefined ? 1 : 1), generateAction: () => turn };
	mv.randomWalk(true, false, runtime); // RandomFlip true
	assert.equal(turn.int0Parameter, 3, "spin once");
	assert.equal(mv._calls.released, 1);
	assert.equal(mv._calls.front.length, 2, "held action re-added, then the turn");
	assert.equal(mv._calls.front[1], turn);
	assert.equal(mv._calls.front[0].int0Parameter, 5, "copy of the held action first");
});

test("r1595 RandomWalk: step found → prepend, range 0, Moving; counter/home laws (:899–927)", () => {
	const area = mkArea({ randomWalkStep: () => node(14, 10, 5) });
	const mv = mk({ movementState: MovementState.NoMovement });
	mv.area = area;
	mv.Pos = new Point(10, 10);
	mv.SMPos = new SearchmapPoint(mv.Pos);
	mv.CurrentAction = { int0Parameter: 0, int1Parameter: 0 };
	mv.randomWalk(false, true, { rand: (a) => a });
	assert.equal(mv.path.length, 1);
	assert.deepEqual([mv.path[0].point.x, mv.path[0].point.y], [14, 10]);
	assert.deepEqual([mv.Destination.x, mv.Destination.y], [14, 10]);
	assert.equal(mv.requestedGoalDistance, 0);
	assert.equal(mv.movementState, MovementState.Moving);
	assert.ok(mv.InternalFlags & IF.RUNNING, "run=true sets IF_RUNNING");
	assert.equal(mv.randomWalkCounter, 1);

	const mv2 = mk({ movementState: MovementState.NoMovement });
	mv2.area = mkArea({ randomWalkStep: () => null });
	mv2.Pos = new Point(10, 10);
	mv2.SMPos = new SearchmapPoint(mv2.Pos);
	mv2.HomeLocation = new Point(100, 100);
	mv2.CurrentAction = { int0Parameter: 0, int1Parameter: 0 };
	mv2.randomWalk(false, false, { rand: (a) => a });
	assert.equal(mv2.randomWalkCounter, 0, "no step → counter reset");
	assert.deepEqual([mv2.Destination.x, mv2.Destination.y], [100, 100], "walk home (Destination)");
	assert.equal(mv2._calls.scheduled.length, 1, "walk home filed a search");

	const mv3 = mk({ movementState: MovementState.NoMovement });
	mv3.area = mkArea({ randomWalkStep: () => node(1, 1) });
	mv3.Pos = new Point(10, 10);
	mv3.SMPos = new SearchmapPoint(mv3.Pos);
	mv3.HomeLocation = new Point(200, 200);
	mv3.randomWalkCounter = 10; // MAX_RAND_WALK
	mv3.CurrentAction = { int0Parameter: 0, int1Parameter: 0 };
	mv3.randomWalk(false, false, { rand: (a) => a });
	assert.equal(mv3.randomWalkCounter, 0, "counter over MAX → reset");
	assert.deepEqual([mv3.Destination.x, mv3.Destination.y], [200, 200], "over MAX → walk home");
});
