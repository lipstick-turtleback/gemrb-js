// SPDX-License-Identifier: GPL-2.0-or-later
// Pins RunAwayFromCore (GSUtils.cpp:2617–2679), now in its canonical GSUtils.js home.

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ScriptableType } from "../src/core/Core.js";
import { runAwayFromCore } from "../src/core/GameScript/GSUtils.js";
import { RunAway } from "../src/core/GameScript/ScriptFlags.js";
import { MOD_TYPE } from "../src/core/Scriptable/Actor.js";

function fakeActor({ area = null, speed = 2, gameData = null } = {}) {
	const calls = [];
	return {
		calls,
		Type: ScriptableType.ST_ACTOR,
		CurrentActionState: 0,
		CurrentActionTicks: 0,
		services: { gameData },
		getInternalFlag: () => 0,
		releaseCurrentAction: () => calls.push(["release"]),
		interrupt: () => calls.push(["interrupt"]),
		noInterrupt: () => calls.push(["noInterrupt"]),
		getSpeed: () => speed,
		getCurrentArea: () => area,
		runAwayFrom: (start, max, noBackAway) => calls.push(["runAwayFrom", start, max, noBackAway]),
		shouldModifyMorale: () => true,
		newBase: (stat, value, type) => calls.push(["newBase", stat, value, type]),
	};
}

const action = (over = {}) => ({
	int0Parameter: 10,
	int1Parameter: 0,
	pointParameter: new Point(5, 6),
	...over,
});

test("RunAwayFromCore: area-less actor takes the step time from gamedata (GSUtils.cpp:2662–2666)", () => {
	const actor = fakeActor({ speed: 3, gameData: { getStepTime: () => 100 } });
	runAwayFromCore(actor, action(), {}, RunAway.UsePoint);
	const run = actor.calls.find((c) => c[0] === "runAwayFrom");
	assert.deepEqual(run, ["runAwayFrom", new Point(5, 6), Math.trunc(1000 / 3), false]);
	assert.equal(actor.CurrentActionState, 10);
});

test("RunAwayFromCore: zero speed keeps int0 as the distance", () => {
	const actor = fakeActor({ speed: 0 });
	runAwayFromCore(actor, action(), {}, RunAway.UsePoint);
	assert.equal(actor.calls.find((c) => c[0] === "runAwayFrom")[2], 10);
});

test("RunAwayFromCore: pst int1 turns on NoInterrupt (GSUtils.cpp:2632–2634)", () => {
	const actor = fakeActor({ area: { getStepTime: () => 1 } });
	runAwayFromCore(actor, action({ int1Parameter: 1 }), {}, RunAway.UsePoint);
	assert.ok(actor.calls.some((c) => c[0] === "noInterrupt"));
	// the action-ticks arm interrupts under the same promoted flag
	const late = fakeActor();
	late.CurrentActionTicks = 3;
	runAwayFromCore(late, action({ int1Parameter: 1 }), {}, 0);
	assert.deepEqual(late.calls, [["interrupt"], ["release"]]);
});

test("RunAwayFromCore: missing stored target releases; LeaveArea resets morale absolutely", () => {
	const lost = fakeActor();
	const runtime = { matching: { getStoredActorFromObject: () => null } };
	runAwayFromCore(lost, action(), runtime, 0);
	assert.deepEqual(lost.calls, [["release"]]);

	const fleeing = fakeActor({ area: { getStepTime: () => 1 } });
	const threat = { Pos: new Point(9, 9) };
	runAwayFromCore(
		fleeing,
		action(),
		{ matching: { getStoredActorFromObject: () => threat } },
		RunAway.LeaveArea,
	);
	assert.equal(fleeing.calls.find((c) => c[0] === "runAwayFrom")[1], threat.Pos);
	const morale = fleeing.calls.find((c) => c[0] === "newBase");
	assert.equal(morale[2], 20);
	assert.equal(morale[3], MOD_TYPE.ABSOLUTE);
});
