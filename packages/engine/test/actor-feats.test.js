// Synthetic pin for Actor::ApplyFeats (GUI LUCommon ApplyFeats dispatch; no GUI -> noop),
// Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("ApplyFeats: no GUI -> noop; party member -> LUCommon ApplyFeats", () => {
	assert.equal(
		Actor.prototype.applyFeats.call({ services: { getGUIScriptEngine: () => null } }),
		undefined,
	);
	const calls = [];
	const ctx = {
		InParty: 2,
		services: { getGUIScriptEngine: () => ({ runFunction: (...a) => calls.push(a) }) },
	};
	Actor.prototype.applyFeats.call(ctx);
	assert.deepEqual(calls, [["LUCommon", "ApplyFeats", 2, true]]);
});
