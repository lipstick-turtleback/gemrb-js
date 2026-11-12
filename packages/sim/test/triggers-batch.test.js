// Trigger census batch (round 213): HP (Triggers.cpp:1928), InMyArea (:2921),
// GlobalTimerExact (:809), Died (:1878 → MatchTriggerWithObject trigger_died).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { buildScriptRegistry, TRIGGER_DIED } from "@grb/sim";

const reg = buildScriptRegistry({ actionIdsText: "", triggerIdsText: "" });
const fire = (name, trigger, owner, world) =>
	reg.triggersByName.get(name.toLowerCase())({ trigger, owner, world });

test("HP: signed base-HP equality (Triggers.cpp:1928)", () => {
	const owner = { map: {}, hp: 99 };
	const target = { hp: 10 };
	const sel = { fields: [1] };
	const world = { resolveObject: () => target };
	assert.equal(fire("HP", { object: sel, int0: 10 }, owner, world), 1);
	assert.equal(fire("HP", { object: sel, int0: 9 }, owner, world), 0);
	// empty object defaults to the sender
	assert.equal(fire("HP", { object: null, int0: 99 }, owner, world), 1);
	// unresolvable named object → false
	const w2 = { resolveObject: () => null };
	assert.equal(fire("HP", { object: sel, int0: 10 }, owner, w2), 0);
});

test("InMyArea: sender and target share an area (Triggers.cpp:2921)", () => {
	const mapA = {};
	const mapB = {};
	const owner = { map: mapA };
	const here = { map: mapA };
	const elsewhere = { map: mapB };
	const sel = { fields: [1] };
	assert.equal(fire("InMyArea", { object: sel }, owner, { resolveObject: () => here }), 1);
	assert.equal(fire("InMyArea", { object: sel }, owner, { resolveObject: () => elsewhere }), 0);
	assert.equal(fire("InMyArea", { object: sel }, { map: null }, { resolveObject: () => here }), 0);
});

test("GlobalTimerExact: variable == GameTime (Triggers.cpp:809)", () => {
	const owner = {};
	const world = (gameTime, value) => ({
		gameTime,
		getVariable: () => value,
	});
	const trig = { str0: "MYTIMER", str1: "GLOBAL" };
	assert.equal(fire("GlobalTimerExact", trig, owner, world(100, 100)), 1);
	assert.equal(fire("GlobalTimerExact", trig, owner, world(100, 99)), 0);
	assert.equal(fire("GlobalTimerExact", trig, owner, world(100, 101)), 0);
});

test("Died: matches a stored death event by object (Triggers.cpp:1878)", () => {
	const dead = { globalId: 42 };
	const owner = { triggers: [{ id: TRIGGER_DIED, param1: 42 }] };
	const world = { resolveObject: () => dead };
	assert.equal(fire("Died", { object: { fields: [1] } }, owner, world), 1);
	// null selector matches any death
	assert.equal(fire("Died", { object: null }, owner, {}), 1);
	// a different object does not match
	const other = { globalId: 99 };
	assert.equal(fire("Died", { object: { fields: [1] } }, owner, { resolveObject: () => other }), 0);
	// no death event stored
	assert.equal(fire("Died", { object: null }, { triggers: [] }, {}), 0);
});
