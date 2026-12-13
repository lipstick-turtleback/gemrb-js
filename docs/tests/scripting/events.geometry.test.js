// SPDX-License-Identifier: GPL-2.0-or-later
// The two broadcast shapes of docs/engine/mechanics/scripting/events.md §"Broadcast
// geometry": Map's 15-foot *radius* over actors (Core.cpp:170–181 WithinRange with the
// 16:12 directional threshold) and its 480×360 *rectangle* over doors/containers/info
// points (Map.cpp:1899–1920). Same objects the engine uses, no host shim.

import assert from "node:assert/strict";
import test from "node:test";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { GA } from "../../../packages/engine/src/includes/ie_stats.js";

test("the broadcast rectangle and radius are two different shapes, and the rectangle's corners are exact", () => {
	const at = (x, y, w = 2, h = 2) => ({ BBox: new Region(x, y, w, h) });
	const rects = {
		doors: [at(239, 179), at(240, 0), at(0, 0)],
		containers: [at(-239, -179)],
		infoPoints: [at(-240, -180)],
	};
	const map = new AreaMap(
		"AR0000",
		{
			getDoors: () => rects.doors,
			getContainers: () => rects.containers,
			getInfoPoints: () => rects.infoPoints,
			getMapSize: () => new Region(0, 0, 640, 480).size,
		},
		{},
	);
	// Map.cpp:1899–1920: rect(p, 0) expanded by Feet2Pixels(15,0)=240, then y+60, h-120.
	const found = map.getScriptablesInRect(new Point(0, 0), 15);
	assert.deepEqual(
		[
			found.filter((s) => rects.doors.includes(s)).map((s) => rects.doors.indexOf(s)),
			found.filter((s) => rects.containers.includes(s)).length,
			found.filter((s) => rects.infoPoints.includes(s)).length,
		],
		// Doors first, then containers, then info points (Map.cpp:1907–1919); a box that starts
		// exactly on the rectangle's own edge still overlaps it, one past it does not.
		[[0, 2], 1, 1],
	);
	// The radius query is a different shape: 15 ft at 16:12 slopes, not the 480×360 box.
	const actorCalls = [];
	const actors = [
		{ name: "east", Pos: new Point(200, 0), validTarget: () => true },
		{ name: "corner", Pos: new Point(239, 179), validTarget: () => true },
		{ name: "unscheduled", Pos: new Point(10, 0), validTarget: () => false },
	];
	const radiusMap = new AreaMap(
		"AR0000",
		{ getMapSize: () => new Region(0, 0, 640, 480).size },
		{},
	);
	radiusMap.actors = actors;
	radiusMap.isVisibleLOS = (from, to) => {
		actorCalls.push([from.x, from.y, to.x, to.y]);
		return from.x !== 10; // the unscheduled actor is filtered before LOS anyway
	};
	assert.deepEqual(
		radiusMap.getAllActorsInRadius(new Point(0, 0), GA.NO_DEAD | GA.NO_LOS, 15).map((a) => a.name),
		["east"],
		// (239,179) is 299 px away, past the 212 px threshold at that angle; GA_NO_LOS skips the test.
	);
	assert.deepEqual(actorCalls, []);
	assert.deepEqual(
		radiusMap.getAllActorsInRadius(new Point(0, 0), GA.NO_DEAD, 15).map((a) => a.name),
		["east"],
	);
	assert.equal(actorCalls.length, 1, "without GA_NO_LOS the LOS seam is consulted");
});
