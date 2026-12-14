// SPDX-License-Identifier: GPL-2.0-or-later
// Spec: docs/engine/mechanics/scripting/action-queue.md
import assert from "node:assert/strict";
import test from "node:test";
import {
	ACF_OVERRIDE,
	AF_IWD2_OVERRIDE,
} from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { Scriptable, ScriptableType, ScriptRuntime } from "../../../packages/engine/src/index.js";

test("clear modes retain the protected suffix independently of current state", () => {
	const runtime = new ScriptRuntime({ actionFlags: { 400: AF_IWD2_OVERRIDE } });
	const make = (protectedAction) => ({
		actionID: protectedAction ? 400 : 83,
		flags: protectedAction ? ACF_OVERRIDE : 0,
		objects: [null, null, null],
	});
	for (const mode of [0, 1, 2, 3, 4]) {
		for (let mask = 0; mask < 8; mask++) {
			for (const protect of [true, false]) {
				const actor = new Scriptable(ScriptableType.ST_ACTOR, { scriptRuntime: runtime });
				let resets = 0;
				actor.resetAttackProjectile = () => resets++;
				actor.CurrentAction = make(protect);
				actor.CurrentActionInterruptible = !protect;
				actor.WaitCounter = 7;
				actor.objects.LastTarget = 9;
				const pending = [1, 2, 4].map((bit) => make(Boolean(mask & bit)));
				actor.actionQueue = pending.slice();
				actor.clearActions(mode);
				const keep = protect && [1, 2, 3].includes(mode);
				const first = mode === 1 || mode === 2 ? pending.findIndex((a) => a.flags) : -1;
				const expected = first === -1 ? [] : pending.slice(first);
				const label = JSON.stringify({ mode, mask, protect });
				assert.equal(Boolean(actor.CurrentAction), keep, label);
				assert.deepEqual(
					actor.actionQueue.map((a) => pending.indexOf(a)),
					expected.map((a) => pending.indexOf(a)),
					label,
				);
				assert.equal(actor.WaitCounter, keep ? 7 : 0, label);
				assert.equal(actor.objects.LastTarget, keep ? 9 : 0, label);
				assert.equal(resets, keep || mode === 4 ? 0 : 1, label);
			}
		}
	}
});

test("the action queue is unbounded: append and front-insert never drop a record", () => {
	// Scriptable.cpp:377–421 — AddAction ends in push_back (:410) and AddActionInFront in
	// push_front (:420); neither tests a length and nothing trims the deque. The port mirrors
	// it, so the only rule-21 bound is the per-visit dispatch cap (ProcessActions), not growth.
	const runtime = new ScriptRuntime({ actionFlags: {} });
	const actor = new Scriptable(ScriptableType.ST_ACTOR, { scriptRuntime: runtime });
	const record = (id) => ({ actionID: id, flags: 0, objects: [null, null, null] });
	const N = 5000;
	for (let i = 0; i < N; i++) actor.addAction(record(63));
	assert.equal(actor.actionQueue.length, N);
	assert.equal(actor.actionQueue[0].actionID, 63);
	assert.equal(actor.actionQueue.at(-1).actionID, 63);
	// A front insertion still lands at the front of the same unbounded deque.
	actor.addActionInFront(record(83));
	assert.equal(actor.actionQueue.length, N + 1);
	assert.equal(actor.actionQueue[0].actionID, 83);
	assert.equal(actor.actionQueue[1].actionID, 63);
	// A null never reaches the deque (the warning path, Actor.cpp's AA/AAIF messages).
	actor.addAction(null);
	actor.addActionInFront(null);
	assert.equal(actor.actionQueue.length, N + 1);
});
