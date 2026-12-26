// SPDX-License-Identifier: GPL-2.0-or-later
// r1832 (plan §7.1 step 2): StatTriggerLinks' four stat-comparison families carried bare
// `verified, unit-tested` markers. Oracles: Internal/GT/LT (Triggers.cpp:3145–3188),
// ClassLevel/LevelInClass + GT/LT (:2698–2787, opposite operand orders), UnselectableVariable
// family (:2789–2814, non-actors allowed), MovementRate family (:4341–4384, immobile → 0) and
// CombatCounter GT/LT (:3292–3305, unsigned).

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

/** An actor whose internal stats live in a map keyed by IE_INTERNAL_0 + index. */
function mkActor({ internal = {}, movementRate = 0, immobile = false, classLevels = {} } = {}) {
	return {
		Type: ScriptableType.ST_ACTOR,
		getStat: (stat) => internal[stat - IE.IE_INTERNAL_0] ?? 0,
		getBase: (stat) => (stat === IE.IE_MOVEMENTRATE ? movementRate : 0),
		immobile: () => immobile,
		getLevelInClass: (classID) => classLevels[classID] ?? 0,
		getGlobalID: () => 7,
	};
}

const rt = (target, game = {}) => ({
	matching: { getScriptableFromObject: () => target, game },
});

const trig = (int0Parameter = 0, int1Parameter = 0) => ({ int0Parameter, int1Parameter });

test("Internal/GT/LT compare a signed internal stat and bound the index at 15 (Triggers.cpp:3145–3188)", () => {
	const actor = mkActor({ internal: { 3: 42 } });
	const r = rt(actor);
	assert.equal(handlers.internal(null, trig(3, 42), r), 1);
	assert.equal(handlers.internal(null, trig(3, 41), r), 0);
	assert.equal(handlers.internalgt(null, trig(3, 41), r), 1, "42 > 41");
	assert.equal(handlers.internalgt(null, trig(3, 42), r), 0, "strictly greater");
	assert.equal(handlers.internallt(null, trig(3, 43), r), 1, "42 < 43");
	assert.equal(handlers.internallt(null, trig(3, 42), r), 0, "strictly less");
	// int0 is unsigned: 16 (and anything larger) is refused before the stat is read.
	assert.equal(handlers.internal(null, trig(16, 0), r), 0, "index 16 is out of range");
	assert.equal(handlers.internal(null, trig(-1, 0), r), 0, "int0 >>> 0 makes -1 a huge index");
});

test("ClassLevel keeps class in int0/value in int1; LevelInClass swaps them (Triggers.cpp:2698–2787)", () => {
	const actor = mkActor({ classLevels: { 2: 7 } }); // class 2 at level 7
	const r = rt(actor);
	assert.equal(handlers.classlevel(null, trig(2, 7), r), 1);
	assert.equal(handlers.classlevel(null, trig(7, 2), r), 0, "operands are not interchangeable");
	assert.equal(handlers.classlevelgt(null, trig(2, 6), r), 1, "7 > 6");
	assert.equal(handlers.classlevellt(null, trig(2, 8), r), 1, "7 < 8");
	// LevelInClass(Myself,10,CLERIC): value in int0, class in int1.
	assert.equal(handlers.levelinclass(null, trig(7, 2), r), 1);
	assert.equal(handlers.levelinclass(null, trig(2, 7), r), 0);
	assert.equal(handlers.levelinclassgt(null, trig(6, 2), r), 1);
	assert.equal(handlers.levelinclasslt(null, trig(8, 2), r), 1);
	// A non-actor target answers 0 for all six.
	const box = { Type: ScriptableType.ST_CONTAINER };
	for (const name of [
		"classlevel",
		"classlevelgt",
		"classlevellt",
		"levelinclass",
		"levelinclassgt",
		"levelinclasslt",
	]) {
		assert.equal(handlers[name](null, trig(2, 7), rt(box)), 0, name);
	}
});

test("UnselectableVariable compares UnselectableTimer unsigned and accepts non-actors (Triggers.cpp:2789–2814)", () => {
	const trigger = { Type: ScriptableType.ST_TRIGGER, UnselectableTimer: 5 };
	const r = rt(trigger);
	assert.equal(handlers.unselectablevariable(null, trig(5), r), 1);
	assert.equal(handlers.unselectablevariable(null, trig(4), r), 0);
	assert.equal(handlers.unselectablevariablegt(null, trig(4), r), 1);
	assert.equal(handlers.unselectablevariablegt(null, trig(5), r), 0);
	assert.equal(handlers.unselectablevariablelt(null, trig(6), r), 1);
	assert.equal(handlers.unselectablevariablelt(null, trig(5), r), 0);
	assert.equal(handlers.unselectablevariable(null, trig(5), rt(null)), 0, "no target → 0");
});

test("MovementRate family reads the base stat and collapses to 0 when immobile (Triggers.cpp:4341–4384)", () => {
	assert.equal(handlers.movementrate(null, trig(9), rt(mkActor({ movementRate: 9 }))), 1);
	assert.equal(
		handlers.movementrate(null, trig(9), rt(mkActor({ movementRate: 9, immobile: true }))),
		0,
		"an immobile actor reads 0",
	);
	assert.equal(handlers.movementrategt(null, trig(8), rt(mkActor({ movementRate: 9 }))), 1);
	assert.equal(handlers.movementrategt(null, trig(9), rt(mkActor({ movementRate: 9 }))), 0);
	assert.equal(handlers.movementratelt(null, trig(10), rt(mkActor({ movementRate: 9 }))), 1);
	assert.equal(
		handlers.movementratelt(null, trig(10), rt(mkActor({ movementRate: 9, immobile: true }))),
		1,
		"0 < 10 through the immobile collapse",
	);
	assert.equal(handlers.movementrate(null, trig(0), rt({ Type: ScriptableType.ST_CONTAINER })), 0);
});

test("CombatCounter GT/LT compare the unsigned game counter (Triggers.cpp:3292–3305)", () => {
	const game = { combatCounter: 4 };
	assert.equal(handlers.combatcountergt(null, trig(3), rt(null, game)), 1);
	assert.equal(handlers.combatcountergt(null, trig(4), rt(null, game)), 0, "strictly greater");
	assert.equal(handlers.combatcounterlt(null, trig(5), rt(null, game)), 1);
	assert.equal(handlers.combatcounterlt(null, trig(4), rt(null, game)), 0, "strictly less");
	// int0 is read unsigned, so -1 is 0xFFFFFFFF and nothing exceeds it.
	assert.equal(handlers.combatcountergt(null, trig(-1), rt(null, game)), 0);
});
