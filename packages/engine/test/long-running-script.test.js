// SPDX-License-Identifier: GPL-2.0-or-later
// Long-running, mock-driven script/boot tests grounded in the C++ oracle. They
// drive the ported action loop / timers for many ticks and assert the exact
// temporal law of GemRB (Scriptable::ProcessActions, Actions::Wait,
// Scriptable::StartTimer/TimerExpired), so a drift in per-tick ordering or
// off-by-one timing fails here rather than in gameplay.

import assert from "node:assert/strict";
import { test } from "node:test";
import { AF_BLOCKING } from "../src/core/GameScript/ScriptFlags.js";
import { actionLinks } from "../src/core/GameScript/ScriptLinks.js";
import { Actor, ScriptRuntime } from "../src/index.js";

const TPS = 15; // core->Time.defaultTicksPerSec
const act = (actionID, extra = {}) => ({
	actionID,
	flags: 0,
	objects: [null, null, null],
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	...extra,
});

const makeActor = (services = {}) => {
	const a = new Actor({ defaultTicksPerSec: TPS, ...services });
	a.activate();
	a.interrupt();
	return a;
};

// real Wait handler (Actions.cpp:6777 area) pulled from the ported link table
const waitEntry = actionLinks.find(([n]) => n === "wait");
const realWait = waitEntry[1];
const waitFlags = waitEntry[2];

test("long-run: nonblocking actions chain in one tick; Wait(N) blocks N*TPS ticks (ProcessActions/Wait)", () => {
	const log = [];
	let tick = 0;
	const rec = (tag) => (sender) => {
		log.push([tag, tick]);
	};
	const runtime = new ScriptRuntime({
		actions: { 1: rec("A"), 2: realWait, 3: rec("B"), 4: rec("C") },
		actionFlags: { 1: 0, 2: waitFlags, 3: 0, 4: 0 },
	});
	const actor = makeActor({ scriptRuntime: runtime });
	// A, Wait(1), B, Wait(1), C
	actor.addAction(act(1));
	actor.addAction(act(2, { int0Parameter: 1 }));
	actor.addAction(act(3));
	actor.addAction(act(2, { int0Parameter: 1 }));
	actor.addAction(act(4));

	for (tick = 0; tick < 60; tick++) actor.processActions(runtime);

	// A runs immediately (nonblocking). Wait(1) sets state=15 on first dispatch,
	// then decrements once per tick, releasing on tick 15; B then runs the same
	// tick, second Wait releases at 30, C at 30.
	assert.deepEqual(log, [
		["A", 0],
		["B", TPS],
		["C", 2 * TPS],
	]);
	assert.equal(actor.CurrentAction, null, "queue drained");
});

test("long-run: Wait(0) releases immediately and does not stall the queue", () => {
	const log = [];
	let tick = 0;
	const runtime = new ScriptRuntime({
		actions: { 1: () => log.push(["A", tick]), 2: realWait, 3: () => log.push(["B", tick]) },
		actionFlags: { 1: 0, 2: waitFlags, 3: 0 },
	});
	const actor = makeActor({ scriptRuntime: runtime });
	actor.addAction(act(1));
	actor.addAction(act(2, { int0Parameter: 0 }));
	actor.addAction(act(3));
	for (tick = 0; tick < 5; tick++) actor.processActions(runtime);
	// Wait(0): first dispatch sets state=0 -> releases immediately, so A and B
	// both run on tick 0 (C++ Wait: if !state set N*TPS=0, then !state -> release).
	assert.deepEqual(log, [
		["A", 0],
		["B", 0],
	]);
});

test("long-run: global timer expires at GameTime + N*TPS and then stays inactive (StartTimer/TimerExpired)", () => {
	let now = 0;
	const actor = makeActor({ getGameTime: () => now });
	actor.startTimer(7, 3); // 3 seconds -> 45 ticks
	for (now = 0; now < 45; now++) {
		assert.equal(actor.timerExpired(7), false, `not expired at ${now}`);
		assert.equal(actor.timerActive(7), true);
	}
	assert.equal(actor.timerExpired(7), true, "expires exactly at 45");
	assert.equal(actor.timerActive(7), false, "expired timer is removed");
	assert.equal(actor.timerExpired(7), false, "second expiry read is false");
});
