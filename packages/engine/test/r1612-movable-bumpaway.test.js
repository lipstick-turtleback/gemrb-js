// SPDX-License-Identifier: GPL-2.0-or-later
// r1612 — Movable::BumpAway + FindBumpSpot + IsOutOfTheWayOf pinned through the
// public bumpAway entry (Movable.cpp:189–268, 752ff): the bumper's heading is
// normalized in tile space (W=16, H=12), candidate cells within reach 2 of
// SMPos are scored hypot(x,y) + max(ahead,0) (+0.25 when on the opposite side
// of the bumper), cells not out of the bumper's way (TileDistanceToSegment to
// any path leg or to Destination <= clearance = max(1, circleSize-1)) are
// vetoed, and a zero-length heading falls back to AdjustPosition + the current
// tile's navmap center.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, SearchmapPoint, Size } from "@gemrb-js/formats/core/Region.js";
import { ScriptableType } from "../src/core/Core.js";
import { Movable } from "../src/core/Scriptable/Movable.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";

const cell = (x, y) => new SearchmapPoint(x, y).toNavmapCenter();

const mk = (blocked = []) => {
	const mv = new Movable(ScriptableType.ST_ACTOR, { rand: (a) => a });
	mv.SMPos = new SearchmapPoint(5, 5);
	mv.Pos = cell(5, 5); // (88, 66)
	mv.circleSize = 2; // clearance = max(1, 2-1) = 1
	mv.bumped = false;
	const calls = { clear: 0, adjust: [], block: 0, setPos: [] };
	// the fake carries both reads the real Area answers: `getBlockedInRadius` for the spot
	// search (Movable.cpp:253) and `getBlocked` for the BumpAway trace (`:266`). A fake that
	// only has the one the production code happened to call is the R20-TEST-03 family.
	const blockedAt = (point) =>
		blocked.some(([bx, by]) => {
			const c = cell(bx, by);
			return c.x === point.x && c.y === point.y;
		})
			? 0
			: PATH_MAP_FLAGS.PASSABLE;
	mv.getCurrentArea = () => ({
		clearSearchMapFor: () => calls.clear++,
		getBlockedInRadius: blockedAt,
		getBlocked: blockedAt,
		isWalkableTo: () => true,
		adjustPosition: (tile, size) => calls.adjust.push([tile.x, tile.y, size.w, size.h]),
		blockSearchMapFor: () => calls.block++,
	});
	mv.blocksSearchMap = () => false;
	mv.setPos = (p) => calls.setPos.push([p.x, p.y]);
	mv._calls = calls;
	return mv;
};

const mkBumper = (destCell = [20, 20]) => ({
	Pos: cell(5, 5),
	path: [],
	currentStep: 0,
	Destination: cell(...destCell),
	getScriptName: () => "bumper",
});

test("r1612 BumpAway picks the lowest-scored free cell off the bumper's way (Movable.cpp:189–268)", () => {
	const mv = mk();
	const bumper = mkBumper(); // Destination far away → all cells out of the way
	mv.bumpAway(bumper, 16, 0); // heading due east in tile space (hx=1, hy=0)
	assert.equal(mv._calls.clear, 1, "search map cleared for the bumped actor");
	assert.equal(mv.bumped, true);
	assert.deepEqual([mv.oldPos.x, mv.oldPos.y], [88, 66], "oldPos saved on first bump");
	assert.equal(mv.bumpBackTries, 0);
	// scores: hypot(x,y) + max(x,0); side=0 so no side penalty; iteration y-then-x
	// first minimum is (x=0, y=-1) with score 1 → cell (5,4) center (88,54)
	assert.deepEqual(mv._calls.setPos, [[88, 54]]);
	assert.equal(mv._calls.block, 0, "blocksSearchMap false → no re-block");
});

test("r1612 FindBumpSpot vetoes cells within clearance of the bumper's Destination (IsOutOfTheWayOf tail, Movable.cpp:266–268)", () => {
	const mv = mk();
	const bumper = mkBumper([5, 4]); // Destination = candidate cell (5,4) center (88,54)
	mv.bumpAway(bumper, 16, 0);
	// (0,-1) is vetoed (distance 0 <= clearance 1); next best score 1 is (-1,0) → cell (4,5) = (72,66)
	assert.deepEqual(mv._calls.setPos, [[72, 66]]);
});

test("r1612 FindBumpSpot penalizes cells on the opposite side of the bumper (+0.25, Movable.cpp:259)", () => {
	const mv = mk([[4, 5]]); // block (-1,0) so the raw-score tie is between (0,-1) and (0,1)
	// bumper two cells ABOVE → side = +2 → cells with y < 0 get cellSide*side < 0 → +0.25
	const bumper = { ...mkBumper(), Pos: cell(5, 3) };
	mv.bumpAway(bumper, 16, 0); // heading east
	// raw tie at score 1: (0,-1) penalized to 1.25, (0,1) stays 1 → (0,1) wins → cell (5,6) = (88,78)
	// (without the penalty the earlier-iterated (0,-1) would win → (88,54))
	assert.deepEqual(mv._calls.setPos, [[88, 78]]);
});

test("r1612 FindBumpSpot skips non-passable cells (GetBlockedInRadius & PASSABLE, Movable.cpp:253)", () => {
	const mv = mk([[5, 4]]); // block the (0,-1) candidate
	const bumper = mkBumper();
	mv.bumpAway(bumper, 16, 0);
	// (0,-1) blocked → next score-1 candidate in iteration order is (-1,0) → cell (4,5) = (72,66)
	assert.deepEqual(mv._calls.setPos, [[72, 66]]);
});

test("r1612 BumpAway with a zero heading falls back to AdjustPosition + current tile center (Movable.cpp:247–252)", () => {
	const mv = mk();
	const bumper = mkBumper();
	mv.bumpAway(bumper, 0, 0); // hlen == 0 → findBumpSpot returns null
	assert.deepEqual(
		mv._calls.adjust,
		[[5, 5, 1, 1]],
		"AdjustPosition(tile, Size(1,1)) on the current cell",
	);
	assert.deepEqual(mv._calls.setPos, [[88, 66]], "setPos to the current tile's navmap center");
});
