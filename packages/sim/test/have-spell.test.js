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

test("HaveSpell respects depletion: a spent memorized copy fails until recharged", () => {
	const caster = { cre: { memorizedSpells: [{ resRef: "SPWI112", flags: 1 }] } };
	assert.equal(run(caster, 2112, empty), 1, "usable copy");
	caster.cre.memorizedSpells[0].flags = 0; // spent
	assert.equal(run(caster, 2112, empty), 0, "spent copy fails");
	caster.cre.memorizedSpells[0].flags = 1; // rest recharges
	assert.equal(run(caster, 2112, empty), 1, "recharged");
	// a known-only arcane spell (not innate, not memorized) is not castable
	const arcane = { cre: { knownSpells: [{ resRef: "SPWI112" }] } };
	assert.equal(run(arcane, 2112, empty), 0);
});

test("See hides an invisible target; Detect sees through it", () => {
	const map = { isVisibleLOS: () => true };
	const mk = (invisible, seeInvis) => ({
		type: 0,
		map,
		pos: { x: 100, y: 100 },
		stats: {
			getStat: (s) => (s === 81 ? seeInvis : 28), // SEEINVISIBLE=81, VISUALRANGE=28
			stateGet: (m) => (invisible ? m : 0),
		},
	});
	const see = (object, owner) =>
		registry.triggersByName.get("see")({ trigger: { object, int0: 0 }, owner, world });
	const detect = (object, owner) =>
		registry.triggersByName.get("detect")({ trigger: { object, int0: 0 }, owner, world });
	const watcher = mk(false, 0);
	const hidden = mk(true, 0);
	assert.equal(see(hidden, watcher), 0); // invisible → not seen
	assert.equal(detect(hidden, watcher), 1); // detect sees through
	assert.equal(see(hidden, mk(false, 1)), 1); // SEEINVISIBLE observer sees
	assert.equal(see(mk(false, 0), watcher), 1); // visible target seen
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
