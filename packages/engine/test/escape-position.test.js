// Synthetic pin for FindEscapePosition (Actions.cpp:6214–6231) + NearEdge
// (GSUtils.cpp:1002–1005).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { findEscapePosition } from "../src/core/GameScript/ActionLinks.js";
import { nearEdge } from "../src/core/GameScript/GSUtils.js";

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
	const pos = { x: 10, y: 10 };
	const escapee = {
		getCurrentArea: () => ({ getTileMap: () => ({ adjustNearestTravel: () => false }) }),
	};
	const runtime = {
		gameControl: {
			getViewport: () => ({ pointInside: () => true, intercept: () => ({ x: 0, y: 10 }) }),
		},
	};
	assert.equal(findEscapePosition(pos, escapee, runtime), true);
	assert.equal(pos.x, 0, "intercepted to edge");
});

test("NearEdge: TRAVEL flag on SMPos tile", () => {
	const mk = (flags) => ({
		getCurrentArea: () => ({ getBlockedTile: () => flags }),
		SMPos: { x: 0, y: 0 },
	});
	assert.equal(nearEdge(mk(2)), true, "TRAVEL set"); // PATH_MAP_FLAGS.TRAVEL=2
	assert.equal(nearEdge(mk(0)), false, "no TRAVEL");
});
