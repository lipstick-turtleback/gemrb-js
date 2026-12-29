// r2228 — the Movable trace sites: ported, and gated by DebugMode.PATHFINDER like upstream.
//
// `LogDebugPathfinder` (PathFinder.h:33–39) is a *gated* DEBUG channel: the whole point of the
// template is that a plain debug build does not spam per-request output, so the call sites
// in `Movable.cpp` only speak when `DebugMode::PATHFINDER` is on. The port had the helper and two
// traces (Movable.cpp:347–355, r1783); the rest of the file's diagnostics were simply absent, so a
// pathfinder hunt had to guess which state the actor was in.
//
// The traces landed here are the ones whose every argument already exists in the JS branch:
// WalkTo's four refusals (:796, :816, :829, :839 — which means splitting the old
// `pathAbandoned || SMPos == Des` merge into upstream's two branches), TrimStaleLeadingSteps (:609),
// ScheduleFindPath (:694), OnPathCalculated (:701), ClearPath (:952), DoStep's already-on-node
// (:370), ZERO-DELTA (:404) and bumping-away (:483), and BumpAway/BumpBack (:265, :301).
//
// Two behaviours are pinned here, not just the strings: the lines appear when the bit is on, and
// **nothing** appears when it is off (an ungated trace is the bug this round could have introduced).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { DebugMode, getDebugModes, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { ScriptableType } from "../src/core/Core.js";
import { Movable, MovementState } from "../src/core/Scriptable/Movable.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";

const cell = (x, y) => new SearchmapPoint(x, y).toNavmapCenter();

/** A Movable with the fake area the bump/search branches read. */
const mk = () => {
	const mv = new Movable(ScriptableType.ST_ACTOR, { rand: (a) => a });
	mv.SMPos = new SearchmapPoint(5, 5);
	mv.Pos = cell(5, 5);
	mv.circleSize = 2;
	const area = {
		clearSearchMapFor: () => {},
		blockSearchMapFor: () => {},
		getBlocked: () => 0,
		getBlockedInRadius: () => 0,
		isWalkableTo: () => true,
		getPathFinderScheduler: () => ({ requestPath: () => 42, cancelPath: () => {} }),
	};
	mv.getCurrentArea = () => area;
	mv.blocksSearchMap = () => false;
	// SetStance's tail (Movable.cpp:49–93) plays the armor sound; a bare Movable has no avatar
	mv.playArmorSound = () => {};
	// ScheduleFindPath's privilege probe is an Actor method (Movable.cpp:673); a bare
	// Movable is not one, so the fixture answers "may not bump"
	mv.validTarget = () => false;
	return mv;
};

/** Collect the engine's log messages while `fn` runs (rule 12 capture idiom). */
function capture(fn) {
	const lines = [];
	toggleLogging(true);
	const writer = { writeLogMessage: (m) => lines.push(String(m.message ?? "")), flush() {} };
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

const before = getDebugModes();
after(() => {
	setDebugMode(before, BitOp.SET);
});

beforeEach(() => {
	setDebugMode(DebugMode.PATHFINDER, BitOp.SET);
});

test("the WalkTo refusals all speak through the gated pathfinder channel", () => {
	const lines = capture(() => {
		// Movable.cpp:781 — a request already in flight
		const inflight = mk();
		inflight.movementState = MovementState.FindPathScheduled;
		inflight.pathRequestId = 7;
		inflight.walkTo(cell(9, 9));

		// Movable.cpp:824 — already standing on the destination cell
		const sameCell = mk();
		sameCell.walkTo(cell(5, 5));

		// Movable.cpp:814 — the path was abandoned by the previous step
		const abandoned = mk();
		abandoned.pathAbandoned = true;
		abandoned.requestedGoalDistance = 4;
		abandoned.walkTo(cell(6, 5), 2);

		// Movable.cpp:801 — the same destination already came back empty
		const failed = mk();
		failed.movementState = MovementState.PathSearchFailed;
		failed.lastFailedDestination = cell(7, 7);
		failed.walkTo(cell(7, 7));
	});
	const text = lines.join("\n");
	assert.match(text, /: skipped, request 7 still in flight \(dest=\(/);
	assert.match(text, /: SAME-CELL STOP, already on dest=\(/);
	assert.match(text, /: refusing dest=\(.* minDist=2, path was abandoned last step \(at /);
	assert.match(text, /Path was just abandoned/);
	assert.match(text, /: reporting earlier search failure for dest=\(.*\), filing nothing/);
});

test("ClearPath, ScheduleFindPath, OnPathCalculated and the stale-node drop all speak", () => {
	const lines = capture(() => {
		// Movable.cpp:937 — only a path in progress is worth a line
		const moving = mk();
		moving.movementState = MovementState.Moving;
		moving.path = [{ point: cell(6, 6), orient: 0 }];
		moving.currentStep = 0;
		moving.pathRequestId = 11;
		moving.clearPath(true);

		// Movable.cpp:679 — the request was filed
		const filer = mk();
		filer.scheduleFindPath(0, cell(5, 5), cell(6, 5), 3);

		// Movable.cpp:686 — and came back
		const back = mk();
		back.pathRequestId = 12;
		back.onPathCalculated([{ point: cell(6, 5), orient: 0 }], {
			requestType: 0,
			minDistance: 0,
			source: cell(5, 5),
			destination: cell(6, 5),
		});

		// Movable.cpp:594 — the returned path led behind the actor
		const stale = mk();
		stale.Pos = cell(4, 5);
		stale.onPathCalculated(
			[
				{ point: cell(3, 5), orient: 0 },
				{ point: cell(5, 5), orient: 0 },
			],
			{ requestType: 0, minDistance: 0, source: cell(3, 5), destination: cell(5, 5) },
		);
	});
	const text = lines.join("\n");
	assert.match(
		text,
		/: dropping movement \(state=3, 1 path nodes left, request ID=11, at \(.*\) heading for \(/,
	);
	assert.match(
		text,
		/: filed request ID=42 type=0 from \(.*\) to \(.*\) minDist=3 flags=-?\d+ canRepathIgnoringActors=(true|false)/,
	);
	assert.match(
		text,
		/: request ID=12 type=0 came back with 1 nodes \(first=\(.*\), last=\(.*\)\), I'm at \(.*\), requested source=\(.*\) dest=\(/,
	);
	assert.match(
		text,
		/: dropping \d+ stale leading node\(s\) behind me \(first was \(.*\), now \(.*\)\), I'm at \(.*\), requested source=\(/,
	);
});

test("the traces are silent when DebugMode.PATHFINDER is off (upstream's gate)", () => {
	// BitOp.SET replaces the whole DebugModes word (Debug.cpp:19–22 / globals.h setBits)
	setDebugMode(0, BitOp.SET);
	const lines = capture(() => {
		const inflight = mk();
		inflight.movementState = MovementState.FindPathScheduled;
		inflight.pathRequestId = 7;
		inflight.walkTo(cell(9, 9));
		const sameCell = mk();
		sameCell.walkTo(cell(5, 5));
		const moving = mk();
		moving.movementState = MovementState.Moving;
		moving.path = [{ point: cell(6, 6), orient: 0 }];
		moving.clearPath(true);
		mk().scheduleFindPath(0, cell(5, 5), cell(6, 5), 3);
	});
	const text = lines.join("\n");
	assert.doesNotMatch(text, /still in flight/);
	assert.doesNotMatch(text, /SAME-CELL STOP/);
	assert.doesNotMatch(text, /dropping movement/);
	assert.doesNotMatch(text, /filed request ID=/);
});

function collisionStep(requestedDistance, areaOverrides = {}) {
	const mover = mk();
	const area = mover.getCurrentArea();
	Object.assign(
		area,
		{
			services: { gameControl: { inCutSceneMode: () => false } },
			getStepTime: () => 4,
			getActorAt: () => null,
		},
		areaOverrides,
	);
	mover.setScriptName("mover");
	mover.setPos(new Point(100, 100));
	mover.circleSize = 1;
	mover.Destination = new Point(120, 100);
	mover.requestedGoalDistance = requestedDistance;
	mover.path = [{ point: new Point(110, 100), orient: 0 }];
	mover.movementState = MovementState.Moving;
	mover.blocksSearchMap = () => true;
	mover.CurrentAction = { actionID: 42 };
	return mover;
}

function collisionBlocker() {
	const blocker = mk();
	blocker.setScriptName("blocker");
	blocker.setPos(new Point(108, 100));
	blocker.blocksSearchMap = () => true;
	blocker.validTarget = () => true;
	return blocker;
}

test("REF096-1: the only collision probe includes carry from the previous frame", () => {
	const probes = [];
	const mover = collisionStep(0, {
		getActorAt(point) {
			probes.push([point.x, point.y]);
			return null;
		},
	});
	mover.stepFractionX = 0.75;
	mover.doStep(16, 100); // 2 * 4 / 16 = half a pixel
	assert.deepEqual(probes, [[101, 100]]);
	assert.equal(mover.stepFractionX, 0.25);
	assert.equal(mover.Pos.x, 101);
});

test("a near step outside requested range backs off, while reaching the range abandons the path", () => {
	const blocker = collisionBlocker();
	const probes = [];
	const getActorAt = (point) => {
		probes.push([point.x, point.y]);
		return blocker;
	};
	const outside = collisionStep(19, { getActorAt });
	const inRange = collisionStep(20, { getActorAt });
	const text = capture(() => {
		outside.doStep(1, 100);
		inRange.doStep(1, 100);
	}).join("\n");

	assert.deepEqual(
		probes,
		[
			[108, 100],
			[108, 100],
		],
		"one probe at the next pixel per step",
	);
	assert.equal(outside.randomBackoff, 8);
	assert.equal(outside.movementState, MovementState.Moving);
	assert.equal(outside.pathAbandoned, false);
	assert.equal(inRange.movementState, MovementState.NoMovement);
	assert.equal(inRange.pathAbandoned, true);
	assert.equal(inRange.CurrentAction.actionID, 42, "keep the action which requested movement");
	assert.match(
		text,
		/mover: NEAR-GOAL HELD .*distToDest=20 > requestedDist=19 stepPersonalDist=0 cutoff=16\.0 blocker=blocker at \(108,100\)/,
	);
	assert.match(
		text,
		/mover: backing off for 8 ticks, blocker at \(108,100\).*iCanBump=false blockerBumpable=true lastNode=true nearStep=true/,
	);
	assert.match(
		text,
		/mover: NEAR-GOAL ABANDON .*requestedDist=20 \(withinRequested=true\).*myRadius=12 blocker=blocker at \(108,100\) blockerRadius=16 rawDistToBlocker=8/,
	);
});

test("wall abandon traces the floor position and released action only with pathfinder debug on", () => {
	for (const enabled of [true, false]) {
		setDebugMode(enabled ? DebugMode.PATHFINDER : 0, BitOp.SET);
		const radiusProbes = [];
		const mover = collisionStep(0, {
			getBlocked: () => PATH_MAP_FLAGS.SIDEWALL,
			getBlockedInRadius: (point, size) => {
				radiusProbes.push([point.x, point.y, size]);
				return PATH_MAP_FLAGS.SIDEWALL;
			},
		});
		const text = capture(() => mover.doStep(1, 100)).join("\n");
		assert.equal(mover.CurrentAction, null);
		assert.equal(mover.movementState, MovementState.NoMovement);
		assert.deepEqual(radiusProbes, enabled ? [[108, 100, 1]] : []);
		if (enabled) {
			assert.match(
				text,
				/mover: WALL ABANDON at Pos=\(100,100\).*probe=\(108,100\) probeFlags=8 stepTarget=\(110,100\).*probeRadiusFlags=8.*releasingActionID=42/,
			);
		} else {
			assert.doesNotMatch(text, /WALL ABANDON/);
		}
	}
});

test("bump-back reports abandonment only when recovery clears the path", () => {
	for (const [destinationX, abandonsPath] of [
		[131, true],
		[132, false],
	]) {
		const mover = collisionStep(0, { getBlocked: () => PATH_MAP_FLAGS.SIDEWALL });
		mover.Destination = new Point(destinationX, 100);
		mover.oldPos = new Point(90, 100);
		mover.bumped = true;
		mover.bumpBackTries = 16;
		mover.getStat = () => 2; // IE_EA below EA_GOODCUTOFF

		const text = capture(() => mover.bumpBack()).join("\n");
		assert.equal(mover.bumped, false);
		assert.equal(mover.path.length, abandonsPath ? 0 : 1);
		if (abandonsPath) {
			assert.match(text, /BUMP-BACK ABANDON after 16 tries .*dist=31 < cutoff=32/);
		} else {
			assert.doesNotMatch(text, /BUMP-BACK ABANDON/);
		}
	}
});
