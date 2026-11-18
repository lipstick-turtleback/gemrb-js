// Synthetic pin for MoveToObjectCore (GSUtils.cpp:1425–1483): within personal distance
// releases the action; far target walks; untilsee+visible releases with LastSeen.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { moveToObjectCore } from "../src/core/GameScript/ActionLinks.js";

function mkActor(pos) {
	return {
		Type: 0, // ST_ACTOR
		Pos: pos,
		Destination: { x: -1, y: -1 },
		objects: {},
		_inMove: false,
		inMove() {
			return this._inMove;
		},
		walkTo(dest) {
			this.walked = dest;
			this._inMove = true;
		},
		clearPath() {
			this.cleared = true;
		},
		interrupt() {
			this.interrupted = true;
		},
		getCurrentArea() {
			return "A";
		},
		getGlobalID() {
			return 1;
		},
		circleSize2Radius() {
			return 1;
		},
		releaseCurrentAction() {
			this.released = true;
		},
	};
}

test("MoveToObjectCore: near target releases", () => {
	const actor = mkActor({ x: 100, y: 100 });
	const target = {
		Type: 0,
		Pos: { x: 110, y: 100 },
		getCurrentArea: () => "A",
		getGlobalID: () => 2,
		circleSize2Radius: () => 1,
		getUsePoint: () => false,
	};
	const action = { pointParameter: { x: 0, y: 0 }, int0Parameter: 0 };
	const runtime = {
		matching: { getStoredActorFromObject: () => target },
		maxOperatingDistance: 40,
		hasFeature: () => false,
	};
	moveToObjectCore(actor, action, 0, false, runtime);
	assert.ok(actor.released, "near target releases");
	assert.ok(!actor.walked, "no walk when near");
});

test("MoveToObjectCore: far target walks", () => {
	const actor = mkActor({ x: 100, y: 100 });
	const target = {
		Type: 0,
		Pos: { x: 500, y: 100 },
		getCurrentArea: () => "A",
		getGlobalID: () => 2,
		circleSize2Radius: () => 1,
		getUsePoint: () => false,
	};
	const action = { pointParameter: { x: 0, y: 0 }, int0Parameter: 0 };
	const runtime = {
		matching: { getStoredActorFromObject: () => target },
		maxOperatingDistance: 40,
		hasFeature: () => false,
	};
	moveToObjectCore(actor, action, 0, false, runtime);
	assert.ok(actor.walked, "far target walks");
	assert.equal(actor.walked.x, 500);
	assert.ok(!actor.released, "still moving");
});

test("MoveToObjectCore: cross-area releases", () => {
	const actor = mkActor({ x: 100, y: 100 });
	const target = {
		Type: 0,
		Pos: { x: 500, y: 100 },
		getCurrentArea: () => "B",
		getGlobalID: () => 2,
	};
	const action = { pointParameter: { x: 0, y: 0 }, int0Parameter: 0 };
	const runtime = {
		matching: { getStoredActorFromObject: () => target },
		maxOperatingDistance: 40,
	};
	moveToObjectCore(actor, action, 0, false, runtime);
	assert.ok(actor.released, "cross-area releases");
});
