// SPDX-License-Identifier: GPL-2.0-or-later
// r1607 — two small ported-but-untested laws, audited 1:1 this round and pinned:
//   - Scriptable::LeftDialog (Scriptable.cpp:1338–1341): adds the
//     trigger_wasindialog (0xa5) trigger entry.
//   - Inventory::TryEquipAll (Inventory.cpp:658–675): walks SLOT_INV..LAST_INV,
//     nulls each occupied slot, moves the first item that fits the target slot
//     (ASI_SUCCESS → return), otherwise re-stuffs it into its own slot.

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { ASI, Inventory, ieInventoryType } from "../src/core/Inventory.js";
import { Scriptable, TRIGGER, TriggerEntry } from "../src/core/Scriptable/Scriptable.js";

// InitItemTypes (Interface.js:122) seeds the slot-range statics from
// slottype.2da rows: first INVENTORY row sets SLOT_INV, last sets LAST_INV.
Inventory.setInventorySlot(16);
Inventory.setInventorySlot(34);

test("r1607 LeftDialog adds trigger_wasindialog (Scriptable.cpp:1338–1341)", () => {
	const s = new Scriptable(ScriptableType.ST_ACTOR, {});
	const added = [];
	s.addTrigger = (t) => added.push(t);
	s.leftDialog();
	assert.equal(added.length, 1);
	assert.ok(added[0] instanceof TriggerEntry);
	assert.equal(added[0].triggerID, TRIGGER.wasindialog);
	assert.equal(added[0].triggerID, 0xa5);
});

test("r1607 TryEquipAll moves the first fitting item and re-stuffs the rest (Inventory.cpp:658–675)", () => {
	const inv = new Inventory();
	inv.setInventoryType(ieInventoryType.CREATURE);
	inv.setSlotCount(39);
	const calls = [];
	// only "FIT" fits the target slot 10; everything else fails there but fits back home
	inv.addSlotItem = (item, slot) => {
		calls.push([item.name, slot]);
		if (slot === 10 && item.name === "FIT") return ASI.SUCCESS;
		if (slot === 10) return ASI.FAILED;
		return ASI.SUCCESS; // back into its own slot always works
	};
	const invSlots = inv.Slots;
	// occupy three slots inside the real SLOT_INV..LAST_INV range
	const start = Inventory.getInventorySlot();
	assert.ok(
		start >= 0 && start + 2 <= invSlots.length,
		`SLOT_INV=${start} within ${invSlots.length} slots`,
	);
	invSlots[start] = { name: "A" };
	invSlots[start + 1] = { name: "FIT" };
	invSlots[start + 2] = { name: "B" };
	inv.tryEquipAll(10);
	assert.equal(invSlots[start + 1], null, "moved item's slot cleared");
	// A tried target (failed), re-stuffed home; FIT succeeded → return before B
	assert.deepEqual(
		calls.map((c) => c[0]),
		["A", "A", "FIT"],
		"A: target fail + home ok; FIT: target success → stop",
	);
	assert.deepEqual(
		calls.map((c) => c[1]),
		[10, start, 10],
	);
	assert.equal(invSlots[start + 2].name, "B", "B never touched after early return");
});

test("r1607 TryEquipAll with nothing fitting re-stuffs every item in place", () => {
	const inv = new Inventory();
	inv.setInventoryType(ieInventoryType.CREATURE);
	inv.setSlotCount(39);
	const calls = [];
	inv.addSlotItem = (item, slot) => {
		calls.push([item.name, slot]);
		return slot === 10 ? ASI.FAILED : ASI.SUCCESS;
	};
	const start = Inventory.getInventorySlot();
	inv.Slots[start] = { name: "X" };
	inv.Slots[start + 1] = { name: "Y" };
	inv.tryEquipAll(10);
	assert.equal(inv.Slots[start], null, "X's slot cleared before the move attempt");
	assert.deepEqual(
		calls,
		[
			["X", 10],
			["X", start],
			["Y", 10],
			["Y", start + 1],
		],
		"each item: target attempt, then re-stuff home; no early return",
	);
});
