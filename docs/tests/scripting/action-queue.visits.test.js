// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: docs/engine/mechanics/scripting/action-queue.md
//
// "Processing one visit" and "Blocking waits" are the state machine a script author works
// against: what one update does, how long a Wait really lasts, and what stops the loop. The
// existing chapter test pins the cancellation modes only, so a change to the visit walk, the
// N+1 wait law, the Wait/WaitSync scale split or the 1 000-action cap would leave the page
// reading exactly as it does today. This file pins those, plus the two script-facing controls
// (SetInterrupt) the page's cancellation table relies on.
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinks } from "../../../packages/engine/src/core/GameScript/ScriptLinks.js";
import { IF, Scriptable, ScriptableType } from "../../../packages/engine/src/index.js";

const handlers = new Map(actionLinks);

/** A runtime that only executes actions, so the visit walk is what is under test. */
function runtime(execute, extra = {}) {
	return { actionFlags: {}, isFading: () => false, executeAction: execute, ...extra };
}

/** A sender whose queue holds actions tagged with a name (the fake runtime reads it). */
function sender(names, services = {}) {
	const s = new Scriptable(ScriptableType.ST_AREA, services);
	s.actionQueue = names.map((name) => ({
		actionID: 0,
		name,
		flags: 0,
		objects: [null, null, null],
	}));
	return s;
}

test("one visit: WaitCounter delays N visits, ticks count, an empty queue clears", () => {
	const seen = [];
	const rt = runtime((s, action) => {
		seen.push(action.name);
		s.releaseCurrentAction();
	});
	const s = sender(["a"]);
	s.WaitCounter = 2;
	s.processActions(rt);
	assert.deepEqual(seen, [], "a positive counter decrements and returns before dispatch");
	assert.equal(s.WaitCounter, 1);
	s.processActions(rt);
	assert.deepEqual(seen, ["a"], "the visit that takes the counter to zero dispatches");

	// A handler that keeps the action: every visit stops, and the tick counter advances.
	const held = [];
	const hold = runtime(() => held.push(1));
	const t = sender(["w"]);
	for (let visit = 1; visit <= 3; visit++) {
		t.processActions(hold);
		// The tick counter increments only when the holder was already current at the
		// top of the walk, so the visit that pops it leaves it at zero (the page's
		// SmallWait table: "visit 1 — state 2, ticks 0").
		assert.equal(t.CurrentActionTicks, visit - 1, `tick counter after visit ${visit}`);
	}
	assert.equal(held.length, 3, "a still-current action stops every visit");

	// Empty queue: ClearActions(4) runs — LastTarget and the stored position reset.
	const c = sender([]);
	c.objects.LastTarget = 9;
	c.objects.LastTargetPos.x = 5;
	c.objects.LastTargetPos.y = 6;
	c.processActions(runtime(() => assert.fail("nothing to dispatch")));
	assert.equal(c.objects.LastTarget, 0);
	assert.deepEqual(
		[c.objects.LastTargetPos.x, c.objects.LastTargetPos.y],
		[-1, -1],
		"the position is invalidated, not zeroed",
	);
});

test("one visit keeps going until a wait, a holder, a fade or movement", () => {
	const order = [];
	const rt = runtime((s, action) => {
		order.push(action.name);
		if (action.name === "waitish") s.WaitCounter = 1;
		s.releaseCurrentAction();
	});
	sender(["a", "waitish", "b"]).processActions(rt);
	assert.deepEqual(order, ["a", "waitish"], "the wait breaks the visit before b");

	const faded = [];
	const fadeRuntime = runtime(
		(s, action) => {
			faded.push(action.name);
			s.releaseCurrentAction();
		},
		{ isFading: () => faded.length > 0 },
	);
	const f = sender(["x", "y"]);
	f.processActions(fadeRuntime);
	assert.deepEqual(faded, ["x"], "a fade stops the visit after one action");
	assert.equal(f.actionQueue.length, 1, "y stays queued");
});

test("a Wait lasts N + 1 dispatches, and WaitSync reads ticksPerSec while Wait reads 15", () => {
	/** Visits until the action releases; returns how many times the handler ran. */
	const dispatches = (name, value, services) => {
		let count = 0;
		const rt = runtime((s, action) => {
			count++;
			handlers.get(name)(s, action, rt);
		});
		const s = sender([name], services);
		s.actionQueue[0].int0Parameter = value;
		for (let visit = 0; visit < 200 && (s.CurrentAction || s.actionQueue.length); visit++) {
			s.processActions(rt);
		}
		return count;
	};
	const base = { defaultTicksPerSec: 15 };
	assert.equal(dispatches("smallwait", 0, base), 1, "SmallWait(0) releases on its first dispatch");
	assert.equal(dispatches("smallwait", 2, base), 3, "SmallWait(2) takes 2 + 1 dispatches");
	assert.equal(dispatches("wait", 1, base), 16, "Wait(1) starts at 15 ticks, so 16 dispatches");
	assert.equal(
		dispatches("waitsync", 1, { defaultTicksPerSec: 15, ticksPerSec: 30 }),
		31,
		"WaitSync(1) at a tick rate of 30 starts at 30, so 31 dispatches",
	);
	assert.equal(
		dispatches("waitsync", 1, base),
		16,
		"without a host tick rate the handler falls back to the default scale",
	);
	// WSYNC-1: a live boot carries the global Time struct, not an actor-level
	// `ticksPerSec` key, so the handler must read `core->Time.ticksPerSec`
	// (Actions.cpp:1102, Interface.cpp:478) rather than fall back to 15.
	assert.equal(
		dispatches("waitsync", 1, { defaultTicksPerSec: 15, game: { time: { ticksPerSec: 30 } } }),
		31,
		"the global Time struct's tick rate is what WaitSync scales by",
	);
});

test("the 1 000-action cap stops the visit before the empty-queue cleanup", () => {
	let count = 0;
	const rt = runtime((s) => {
		count++;
		s.releaseCurrentAction();
	});
	const s = sender(Array.from({ length: 1001 }, (_, i) => `a${i}`));
	s.objects.LastTarget = 9;
	s.processActions(rt);
	assert.equal(count, 1000, "the 1001st iteration breaks before dispatching");
	assert.equal(s.actionQueue.length, 1, "the remaining holder stays queued");
	assert.equal(s.objects.LastTarget, 9, "ClearActions(4) did not run — the cleanup is postponed");
});

test("SetInterrupt: a zero operand sets IF_NOINT, any nonzero value clears it", () => {
	const s = sender([]);
	const setInterrupt = handlers.get("setinterrupt");
	setInterrupt(s, { int0Parameter: 0 }, {});
	assert.ok(s.InternalFlags & IF.NOINT, "SetInterrupt(0) sets IF_NOINT");
	setInterrupt(s, { int0Parameter: 5 }, {});
	assert.equal(s.InternalFlags & IF.NOINT, 0, "a nonzero operand clears IF_NOINT");
});
