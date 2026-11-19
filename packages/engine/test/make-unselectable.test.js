// SPDX-License-Identifier: GPL-2.0-or-later
// MakeUnselectable (Actions.cpp:3802–3819): timer + type on the sender, and for actors a quiet
// deselect (when the duration is non-zero) followed by SetCircleSize.
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Actor } from "../src/index.js";

const handler = actionLinksBatch.find(([n]) => n === "makeunselectable")[1];

function setup() {
	const a = new Actor({});
	a.activate();
	const calls = [];
	a.setCircleSize = () => calls.push("circle");
	const game = {
		time: { defaultTicksPerSec: 15 },
		selectActor: (actor, select, flags) => calls.push(["select", actor === a, select, flags]),
	};
	return { a, calls, rt: { matching: { game } } };
}

test("MakeUnselectable sets the timer in ticks, deselects quietly and refreshes the circle", () => {
	const { a, calls, rt } = setup();
	handler(a, { int0Parameter: 4, int1Parameter: 1 }, rt);
	assert.equal(a.UnselectableTimer, 60);
	assert.equal(a.UnselectableType, 1);
	assert.deepEqual(calls, [["select", true, false, 2 /* SELECT_QUIET */], "circle"]);
});

test("MakeUnselectable(0) clears the timer, keeps the selection, still refreshes the circle", () => {
	const { a, calls, rt } = setup();
	handler(a, { int0Parameter: 0, int1Parameter: 0 }, rt);
	assert.equal(a.UnselectableTimer, 0);
	assert.deepEqual(calls, ["circle"]);
});
