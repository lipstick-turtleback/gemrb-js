// SPDX-License-Identifier: GPL-2.0-or-later
// ACTION-REG-1 (r2187): GameScript.cpp:922 binds the `runfollow` action name to
// GameScript::RunAwayFrom; upstream's RunFollow body is registered nowhere. The port had
// bound that body. RunAwayFrom's first arm (Actions.cpp:2636–2639) counts the action
// state down and returns, a law the follow body never had.
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Actor } from "../src/index.js";

const link = (name) => actionLinksBatch.find((entry) => entry[0] === name);

test("ACTION-REG-1: runfollow runs RunAwayFrom's law, with RunAwayFrom's flags", () => {
	const runfollow = link("runfollow");
	const runawayfrom = link("runawayfrom");
	assert.ok(runfollow, "runfollow is bound");
	assert.equal(runfollow[2], runawayfrom[2], "AF_BLOCKING | AF_ALIVE, as GameScript.cpp:922");
	const actor = new Actor();
	actor.CurrentActionState = 2;
	const runtime = {
		matching: {
			getStoredActorFromObject: () => {
				throw new Error("the countdown arm returns before any target lookup");
			},
		},
	};
	runfollow[1](actor, { int0Parameter: 0, int1Parameter: 0 }, runtime);
	assert.equal(actor.CurrentActionState, 1);
});
