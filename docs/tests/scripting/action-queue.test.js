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
