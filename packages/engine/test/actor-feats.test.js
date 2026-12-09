// Synthetic pin for Actor::ApplyFeats (GUI LUCommon ApplyFeats dispatch; no GUI -> noop),
// Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { setGuiScriptEngine } from "../src/core/Interface.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("ApplyFeats: no GUI -> logged noop; party member -> LUCommon ApplyFeats", () => {
	setGuiScriptEngine(null);
	assert.equal(Actor.prototype.applyFeats.call({ services: {} }), undefined);
	const calls = [];
	// core->GetGUIScriptEngine() (Actor.cpp:6213–6223)
	setGuiScriptEngine({ runFunction: (...a) => calls.push(a) });
	try {
		Actor.prototype.applyFeats.call({ InParty: 2, services: {} });
	} finally {
		setGuiScriptEngine(null);
	}
	assert.deepEqual(calls, [["LUCommon", "ApplyFeats", [2], true]]);
});
