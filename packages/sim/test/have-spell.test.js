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
