// HaveSpell(O:OBJECT*,I:SPELL*) — the largest unbound BCS condition (audit),
// now bound: true when the resolved actor knows/memorizes the spell number.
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
	symbolToValue: new Map([["HaveSpell(O:OBJECT*,I:SPELL*)", 0x4013]]),
};
bindTriggerIds(registry, ids);
const world = { scriptRegistry: registry, resolveObject: (o) => o ?? null };

const mage = { cre: { knownSpells: [{ resRef: "SPIN938", level: 0 }] } };
const empty = { cre: { knownSpells: [] } };

const run = (object, int0, owner) =>
	evaluateTrigger({ id: 0x4013 & 0x3fff, object, int0 }, owner ?? mage, world);

test("HaveSpell is true for a known spell number, false otherwise", () => {
	assert.equal(run(null, 3938), 1); // SPIN938
	assert.equal(run(null, 3939), 0);
	assert.equal(run(null, 3938, empty), 0);
});

test("HaveSpell resolves an object operand and reads memorized spells", () => {
	const other = { cre: { memorizedSpells: [{ resRef: "SPWI112" }] } };
	assert.equal(run(other, 2112, empty), 1); // SPWI112 memorized
	assert.equal(run(other, 3938, empty), 0);
});

test("HasItemEquipped is true only for a worn slot, not the backpack", () => {
	const eq = (object, str0) =>
		registry.triggersByName.get("hasitemequipped")({
			trigger: { object, str0 },
			owner: mage,
			world,
		});
	const wearer = {
		type: 0,
		inv: {
			items: [
				{ resref: "SW1H01", location: 0 },
				{ resref: "POTN08", location: -1 },
			],
		},
	};
	assert.equal(eq(wearer, "SW1H01"), 1); // worn
	assert.equal(eq(wearer, "POTN08"), 0); // backpack
	assert.equal(eq(wearer, "AX1H01"), 0); // absent
});

test("OpenState compares door open / container lock state to int0", () => {
	const open = (object, int0) =>
		registry.triggersByName.get("openstate")({ trigger: { object, int0 }, owner: mage, world });
	const doorOpen = { type: 4, isDoorOpen: () => true };
	const doorClosed = { type: 4, isDoorOpen: () => false };
	const contLocked = { type: 5, isLocked: () => true };
	const contOpen = { type: 5, isLocked: () => false };
	assert.equal(open(doorOpen, 1), 1);
	assert.equal(open(doorOpen, 0), 0);
	assert.equal(open(doorClosed, 0), 1);
	assert.equal(open(contLocked, 1), 1);
	assert.equal(open(contOpen, 0), 1);
	assert.equal(open(mage, 1), 0); // not a door/container
});
