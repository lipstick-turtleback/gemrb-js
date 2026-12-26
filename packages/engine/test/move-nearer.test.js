// SPDX-License-Identifier: GPL-2.0-or-later
// Pins MoveNearerTo's scriptable overload (GSUtils.cpp:1606–1645), now the single
// implementation BeginDialog, AttackCore and SpellCore share.

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ScriptableType } from "../src/core/Core.js";
import { MNT, moveNearerTo } from "../src/core/GameScript/GSUtils.js";

function mover(area) {
	const calls = [];
	return {
		calls,
		Type: ScriptableType.ST_ACTOR,
		Destination: new Point(),
		getCurrentArea: () => area,
		circleSize2Radius: () => 2,
		useExit: (id) => calls.push(["useExit", id]),
		walkTo: (p, flags, dist) => calls.push(["walkTo", p, dist]),
		inMove: () => calls.some((c) => c[0] === "walkTo"),
		releaseCurrentAction: () => calls.push(["release"]),
	};
}

const logger = () => {
	const logs = [];
	return { logs, runtime: { log: (level, msg) => logs.push([level, msg]) } };
};

test("MoveNearerTo: non-actor logs the upstream ERROR and releases (:1610–1614)", () => {
	const { logs, runtime } = logger();
	const sender = { Type: ScriptableType.ST_TRIGGER, released: 0 };
	sender.releaseCurrentAction = () => sender.released++;
	moveNearerTo(sender, { getCurrentArea: () => null }, 10, MNT.None, runtime);
	assert.deepEqual(logs, [["error", "MoveNearerTo only works with actors"]]);
	assert.equal(sender.released, 1);
});

test("MoveNearerTo: another area without an exit logs the WARNING (:1619–1625)", () => {
	const { logs, runtime } = logger();
	const here = { getTileMap: () => ({ getTravelTo: () => null }) };
	const actor = mover(here);
	const target = { getCurrentArea: () => ({ getScriptRef: () => "AR0200" }) };
	moveNearerTo(actor, target, 10, MNT.None, runtime);
	assert.deepEqual(logs, [["warning", "MoveNearerTo failed to find an exit"]]);
	assert.deepEqual(actor.calls, [["release"]]);
});

test("MoveNearerTo: exit routing and personal distance unless FinalDistance (:1626–1644)", () => {
	const { runtime } = logger();
	const exit = { Pos: new Point(7, 8), Type: ScriptableType.ST_TRAVEL, getGlobalID: () => 77 };
	const here = { getTileMap: () => ({ getTravelTo: (ref) => (ref === "AR0200" ? exit : null) }) };
	const actor = mover(here);
	const target = { getCurrentArea: () => ({ getScriptRef: () => "AR0200" }) };
	moveNearerTo(actor, target, 10, MNT.None, runtime);
	// mover radius 2 * 3 added; the exit is not an actor, so nothing else
	assert.deepEqual(actor.calls, [
		["useExit", 77],
		["walkTo", exit.Pos, 16],
	]);

	const same = mover(here);
	const buddy = {
		Type: ScriptableType.ST_ACTOR,
		Pos: new Point(1, 1),
		getCurrentArea: () => here,
		circleSize2Radius: () => 3,
	};
	moveNearerTo(same, buddy, 10, MNT.None, runtime);
	assert.deepEqual(same.calls, [
		["useExit", 0],
		["walkTo", buddy.Pos, 10 + 6 + 9],
	]);
	const final = mover(here);
	moveNearerTo(final, buddy, 10, MNT.FinalDistance, runtime);
	assert.equal(final.calls[1][2], 10);
});
