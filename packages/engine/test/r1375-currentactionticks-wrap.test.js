// r1375 — Scriptable::ProcessActions increments CurrentActionTicks, an ieDword
// (Scriptable.h:272), so the C++ `CurrentActionTicks++` (Scriptable.cpp:523)
// wraps mod 2^32 at 0xffffffff.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("r1375 ProcessActions wraps CurrentActionTicks at 2^32 (Scriptable.cpp:523)", () => {
	const actor = new Actor({});
	actor.CurrentAction = { actionID: 99 };
	actor.CurrentActionTicks = 0xffffffff;
	const runtime = {
		executeAction: (sc) => {
			sc.CurrentAction = null;
		},
		isFading: () => false,
	};
	actor.processActions(runtime);
	assert.equal(actor.CurrentActionTicks, 0, "0xffffffff + 1 wraps to 0, not 0x100000000");
});

test("r1375 ProcessActions increments normally below the wrap", () => {
	const actor = new Actor({});
	actor.CurrentAction = { actionID: 99 };
	actor.CurrentActionTicks = 41;
	let seen = -1;
	const runtime = {
		executeAction: (sc) => {
			seen = sc.CurrentActionTicks; // observed after the increment
			sc.CurrentAction = null;
			sc.CurrentActionTicks = 0; // satisfy the stale-state check on the next loop pass
		},
		isFading: () => false,
	};
	actor.processActions(runtime);
	assert.equal(seen, 42, "41 + 1 = 42, no wrap below 2^32");
});
