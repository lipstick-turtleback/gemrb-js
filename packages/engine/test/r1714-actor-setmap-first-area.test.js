// SPDX-License-Identifier: GPL-2.0-or-later
// Actor::SetMap's first-area block (Actor.cpp:5080–5136): ApplyFeats + ApplyExtraSettings run
// for every game — the port had skipped them behind a `third` gate upstream does not have
// (wave-13 S3-02), so a first-area actor never got its feats or persistent feat spells.

import assert from "node:assert/strict";
import test from "node:test";
import { setGuiScriptEngine } from "../src/core/Interface.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";

function fakeMap() {
	const map = {
		blockSearchMapFor() {},
		clearSearchMapFor() {},
		// Scriptable::SetMap (:401) requires a map that points to itself.
		getCurrentArea() {
			return map;
		},
	};
	return map;
}

test("the first area runs ApplyFeats and ApplyExtraSettings, the second does not", (t) => {
	const calls = [];
	const applied = [];
	setGuiScriptEngine({
		runFunction: (module, func, id, ...rest) => calls.push([module, func, id, ...rest]),
	});
	t.after(() => setGuiScriptEngine(null));
	const actor = new Actor({
		// mdfeats.2da row 0 = a real feat spell, row 1 = "****" (skipped), row 2 = unset.
		featSpells: ["SPIN101", "****", ""],
		applySpell: (...args) => applied.push(args),
		querySlotEffects: () => 0,
	});
	actor.PCStats = {
		ExtraSettings: [3, 4, 5],
		// SetEquippedQuickSlot (:9325–9334) walks the memorised quick-weapon slots
		QuickWeaponSlots: new Array(8).fill(0),
		QuickWeaponHeaders: new Array(8).fill(0),
	};
	actor.setPos?.({ x: 0, y: 0 });
	actor.setMap(fakeMap());
	assert.equal(actor.InternalFlags & IF.GOTAREA, IF.GOTAREA);
	// ApplyFeats: not in a party → the global id (Actor.cpp:6219–6221)
	assert.deepEqual(calls, [["LUCommon", "ApplyFeats", [actor.getGlobalID()], true]]);
	assert.deepEqual(applied, [["SPIN101", actor, actor, 3]], "only the wired, non-star feat spell");
	// a second area does not repeat the block (:5103)
	actor.setMap(fakeMap());
	assert.equal(calls.length, 1);
	assert.equal(applied.length, 1);
});

test("an in-party actor passes InParty as the feat id (Actor.cpp:6218–6220)", (t) => {
	const calls = [];
	setGuiScriptEngine({ runFunction: (...args) => calls.push(args) });
	t.after(() => setGuiScriptEngine(null));
	const actor = new Actor({ InParty: 2, querySlotEffects: () => 0 });
	actor.setMap(fakeMap());
	assert.deepEqual(calls, [["LUCommon", "ApplyFeats", [2], true]]);
});
