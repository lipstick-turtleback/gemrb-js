// Synthetic pin for FindEscapePosition (Actions.cpp:6214–6231) + NearEdge
// (GSUtils.cpp:1002–1005).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { findEscapePosition } from "../src/core/GameScript/ActionLinks.js";
import { nearEdge } from "../src/core/GameScript/GSUtils.js";
import { AreaMap } from "../src/core/Map.js";
import { TileMap } from "../src/core/TileMap.js";

test("FindEscapePosition: no map -> false", () => {
	const escapee = { getCurrentArea: () => null };
	assert.equal(findEscapePosition({ x: 0, y: 0 }, escapee, {}), false);
});

test("FindEscapePosition: travel region found -> true, pos adjusted", () => {
	const pos = { x: 10, y: 10 };
	const escapee = {
		getCurrentArea: () => ({
			getTileMap: () => ({
				adjustNearestTravel: (p) => {
					p.x = 99;
					p.y = 99;
					return true;
				},
			}),
		}),
	};
	assert.equal(findEscapePosition(pos, escapee, {}), true);
	assert.equal(pos.x, 99);
});

test("FindEscapePosition: no travel + inside viewport -> intercept edge", () => {
	const viewport = new Region(0, 0, 640, 480);
	const map = new AreaMap("escape", new TileMap());
	const escapee = { getCurrentArea: () => map };
	const runtime = { gameControl: { getViewport: () => viewport } };
	const pos = new Point(84, 48);
	assert.equal(findEscapePosition(pos, escapee, runtime), true);
	assert.deepEqual(pos, new Point(24, 0), "the escape uses the float32 viewport intercept");

	const offscreen = new Point(650, 400);
	assert.equal(findEscapePosition(offscreen, escapee, runtime), true);
	assert.deepEqual(offscreen, new Point(650, 400), "an offscreen actor keeps its position");
});

test("NearEdge: TRAVEL flag on SMPos tile", () => {
	const mk = (flags) => ({
		getCurrentArea: () => ({ getBlockedTile: () => flags }),
		SMPos: { x: 0, y: 0 },
	});
	assert.equal(nearEdge(mk(2)), true, "TRAVEL set"); // PATH_MAP_FLAGS.TRAVEL=2
	assert.equal(nearEdge(mk(0)), false, "no TRAVEL");
});
