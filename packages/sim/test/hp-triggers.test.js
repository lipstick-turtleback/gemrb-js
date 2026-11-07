// HPEQ / HPGT / HPLT (Triggers.cpp HitPoints*) against the core trigger
// registry with synthetic ids (TRIGGER.ids values with the TF_CONDITION
// bit stripped: 0x4010/0x4011/0x4012 → 16/17/18).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { bindTriggerIds, evaluateTrigger, registerCoreTriggers } from "../src/index.js";

const registry = {
	triggersByName: new Map(),
	triggersById: new Map(),
	actionsByName: new Map(),
	actionsById: new Map(),
};
registerCoreTriggers(registry);
const ids = {
	symbolToValue: new Map([
		["HPEQ(O:OBJECT*,I:HIT POINTS*)", 0x4010],
		["HPGT(O:OBJECT*,I:HIT POINTS*)", 0x4011],
		["HPLT(O:OBJECT*,I:HIT POINTS*)", 0x4012],
	]),
};
bindTriggerIds(registry, ids);

// Pass-through resolver: object references in this test are actors directly.
const world = { scriptRegistry: registry, resolveObject: (o) => o ?? null };
const alive = { hp: 27, hpMax: 27 };
const dead = { hp: 27, hpMax: 27, internalFlags: 0x1 };

const run = (name, object, int0, owner) =>
	evaluateTrigger(
		{ id: ids.symbolToValue.get(name) & 0x3fff, object, int0 },
		owner ?? alive,
		world,
	);

test("HP triggers compare the target's current HP", () => {
	assert.equal(run("HPEQ(O:OBJECT*,I:HIT POINTS*)", null, 27), 1);
	assert.equal(run("HPEQ(O:OBJECT*,I:HIT POINTS*)", null, 26), 0);
	assert.equal(run("HPGT(O:OBJECT*,I:HIT POINTS*)", null, 26), 1);
	assert.equal(run("HPGT(O:OBJECT*,I:HIT POINTS*)", null, 27), 0);
	assert.equal(run("HPLT(O:OBJECT*,I:HIT POINTS*)", null, 28), 1);
	assert.equal(run("HPLT(O:OBJECT*,I:HIT POINTS*)", null, 27), 0);
});

test("a dead actor reads as 0 HP (HPEQ 0 is the scripted death check)", () => {
	assert.equal(run("HPEQ(O:OBJECT*,I:HIT POINTS*)", dead, 0, alive), 1);
	assert.equal(run("HPGT(O:OBJECT*,I:HIT POINTS*)", dead, 0, alive), 0);
	assert.equal(run("HPEQ(O:OBJECT*,I:HIT POINTS*)", dead, 27, alive), 0);
});

test("objects without an HP stat compare as 0; no HP self-comparison works", () => {
	const area = {};
	assert.equal(run("HPEQ(O:OBJECT*,I:HIT POINTS*)", area, 0, alive), 1);
	assert.equal(run("HPLT(O:OBJECT*,I:HIT POINTS*)", area, 1, alive), 1);
});
