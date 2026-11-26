// Synthetic pin for EscapeAreaCore (GSUtils.cpp:1007–1042): Destroy flag queues
// DestroySelf; otherwise MoveBetweenAreas; wait sets the speaker wait.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { escapeAreaCore } from "../src/core/GameScript/ActionLinks.js";

function mkSender() {
	return {
		CurrentActionTicks: 200, // skip the approach gate
		CurrentActionInterruptible: true,
		Pos: { x: 0, y: 0 },
		Type: 0,
		getCurrentArea: () => null,
		released: false,
		queued: null,
		wait: 0,
		releaseCurrentAction() {
			this.released = true;
		},
		addActionInFront(a) {
			this.queued = a;
		},
		setWait(w) {
			this.wait = w;
		},
	};
}

test("EscapeAreaCore: Destroy flag queues DestroySelf", () => {
	const s = mkSender();
	const runtime = { generateAction: (t) => ({ text: t }), maxOperatingDistance: 40 };
	escapeAreaCore(s, { x: -1, y: -1 }, "AR0602", { x: 0, y: 0 }, 1, 0, runtime);
	assert.ok(s.released);
	assert.equal(s.queued.text, "DestroySelf()");
});

test("EscapeAreaCore: normal escape queues MoveBetweenAreas", () => {
	const s = mkSender();
	const runtime = { generateAction: (t) => ({ text: t }), maxOperatingDistance: 40 };
	escapeAreaCore(s, { x: -1, y: -1 }, "AR0603", { x: 10, y: 20 }, 0, 0, runtime);
	assert.ok(s.queued.text.startsWith('MoveBetweenAreas("AR0603"'));
	assert.ok(s.queued.text.includes("[10.20]"));
});

test("EscapeAreaCore: wait sets speaker wait", () => {
	const s = mkSender();
	const runtime = { generateAction: (t) => ({ text: t }), maxOperatingDistance: 40 };
	escapeAreaCore(s, { x: -1, y: -1 }, "AR0603", { x: 0, y: 0 }, 0, 5, runtime);
	assert.equal(s.wait, 5);
});

// The approach gate (GSUtils.cpp:1009–1021): within 100 ticks a far escape point
// first walks nearer; MoveNearerTo's MNT result decides whether the escape is
// blocked (still moving, not near an edge) or proceeds (target unreachable).
function mkMovingActor({ moving, ticks = 50 }) {
	const s = mkSender(); // Type 0 = ST_ACTOR
	s.CurrentActionTicks = ticks;
	s.circleSize2Radius = () => 0;
	s.SMPos = { x: 0, y: 0 };
	s.Destination = { x: 0, y: 0, equals: (p) => p.x === s.Destination.x && p.y === s.Destination.y };
	s.getCurrentArea = () => ({ getBlockedTile: () => 0 });
	s.inMove = () => moving;
	s.walkTo = (p) => {
		s.Destination = { x: p.x, y: p.y, equals: s.Destination.equals };
	};
	return s;
}

test("approach gate blocks while the actor is moving toward the point (GSUtils.cpp:1012–1020)", () => {
	const s = mkMovingActor({ moving: true });
	const logs = [];
	const runtime = {
		generateAction: (t) => ({ text: t }),
		maxOperatingDistance: 40,
		log: (level, msg, owner = "GameScript") => logs.push([level, msg, owner]),
	};
	escapeAreaCore(s, { x: 500, y: 500 }, "AR0602", { x: 0, y: 0 }, 1, 0, runtime);
	assert.equal(s.released, false, "escape deferred until arrival");
	assert.equal(s.queued, null);
	assert.equal(s.CurrentActionInterruptible, false, "#253: action stays non-interruptible");
	assert.deepEqual(logs, [], "no escape executed yet");
});

test("approach gate proceeds when the point is unreachable (MNT flags result)", () => {
	const s = mkMovingActor({ moving: false });
	const logs = [];
	const runtime = {
		generateAction: (t) => ({ text: t }),
		maxOperatingDistance: 40,
		log: (level, msg, owner = "GameScript") => logs.push([level, msg, owner]),
	};
	escapeAreaCore(s, { x: 500, y: 500 }, "AR0602", { x: 0, y: 0 }, 1, 0, runtime);
	assert.ok(s.released);
	assert.equal(s.queued.text, "DestroySelf()");
	assert.deepEqual(
		logs.map((l) => l[1]),
		["Executing DestroySelf() in EscapeAreaCore"],
		"MESSAGE trace names the queued action (GSUtils.cpp:1032)",
	);
});

test("non-actor escape beyond range logs the actor error and blocks (GSUtils.cpp:1652–1656, 1016–1019)", () => {
	const s = mkSender();
	s.Type = 2; // ST_TRIGGER — MoveNearerTo rejects non-actors
	s.CurrentActionTicks = 50;
	s.SMPos = { x: 0, y: 0 };
	s.getCurrentArea = () => ({ getBlockedTile: () => 0 });
	const logs = [];
	const runtime = {
		generateAction: (t) => ({ text: t }),
		maxOperatingDistance: 40,
		log: (level, msg, owner = "GameScript") => logs.push([level, msg, owner]),
	};
	escapeAreaCore(s, { x: 500, y: 500 }, "AR0602", { x: 0, y: 0 }, 1, 0, runtime);
	assert.equal(s.released, true, "MoveNearerTo released the action for a non-actor");
	assert.equal(s.queued, null, "blocked: no DestroySelf queued");
	assert.deepEqual(logs, [
		["error", "MoveNearerTo only works with actors", "GameScript"],
		["warning", "At least it said so...", "GSUtils"],
	]);
});

test("wait logs the upstream warning before setting it (GSUtils.cpp:1036–1039)", () => {
	const s = mkSender();
	const logs = [];
	const runtime = {
		generateAction: (t) => ({ text: t }),
		maxOperatingDistance: 40,
		log: (level, msg, owner = "GameScript") => logs.push([level, msg, owner]),
	};
	escapeAreaCore(s, { x: -1, y: -1 }, "AR0603", { x: 0, y: 0 }, 0, 5, runtime);
	assert.equal(s.wait, 5);
	assert.deepEqual(logs, [
		["message", 'Executing MoveBetweenAreas("AR0603",[0.0],0) in EscapeAreaCore', "GSUtils"],
		["warning", "But wait a bit... (5)", "GSUtils"],
	]);
});

test("the EscapeArea action finds the escape point and destroys the sender (Actions.cpp:6235–6258)", async () => {
	// the handler built a Point it never imported: it threw a ReferenceError on first use
	const { actionLinksBatch } = await import("../src/core/GameScript/ActionLinks.js");
	const handler = actionLinksBatch.find(([n]) => n === "escapearea")[1];
	const s = mkSender();
	s.Pos = { x: 10, y: 10 };
	s.getCurrentArea = () => ({ getTileMap: () => ({ adjustNearestTravel: () => null }) });
	const runtime = { generateAction: (t) => ({ text: t }), maxOperatingDistance: 40 };
	handler(s, { resref0Parameter: "", int0Parameter: 0 }, runtime);
	assert.equal(s.queued.text, "DestroySelf()");
});

test("SavePlace (SaveLocation) stores under LOCALSsavedlocation when no variable is named (Actions.cpp:979–985)", async () => {
	// the handler wrote a non-existent `action.variable0`, so the default never applied
	const { actionLinksBatch } = await import("../src/core/GameScript/ActionLinks.js");
	const { defineStringUnion } = await import("../src/core/GameScript/ActionParams.js");
	const handler = actionLinksBatch.find(([n]) => n === "saveplace")[1];
	const saved = [];
	const runtime = {
		variables: { setPointVariable: (_s, name, p) => saved.push([name, p.x, p.y]) },
	};
	const action = defineStringUnion({ string0Parameter: "", pointParameter: { x: 3, y: 4 } });
	handler(mkSender(), action, runtime);
	assert.deepEqual(saved, [["LOCALSsavedlocation", 3, 4]]);
});
