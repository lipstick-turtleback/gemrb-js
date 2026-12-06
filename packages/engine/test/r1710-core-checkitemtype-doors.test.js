// r1710 — core->CheckItemType for non-Actor scriptables.
// TryUnlock (Highlightable.cpp:118) and the container inventory's bag search
// (Inventory.cpp:286) read GemRB's *core global* CheckItemType, not a per-object
// service. Doors/containers are not Actors, so no services bundle ever carried the
// seam: in the live game the key check always refused and logged
// "TryUnlock MISC4B: missing gameData/checkItemType" — AR0602 Cell01's cell door
// never opened for a player holding the key.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { setItemTypeTable } from "../src/core/Interface.js";
import { SLOT } from "../src/core/Inventory.js";
import { AreaMap } from "../src/core/Map.js";
import { Container } from "../src/core/Scriptable/Container.js";
import { DOOR_KEY, DOOR_LOCKED, Door } from "../src/core/Scriptable/Door.js";

// Interface::InitItemTypes' matrix (Interface.cpp:2676–2701): an item TYPE's slot mask.
const itemTypes = { checkItemType: (item, slotType) => (item.ItemType & slotType) >>> 0 };

/** The live door/container bundle: gameData + game, and deliberately NO checkItemType. */
function liveServices(over = {}) {
	return {
		gameData: { getItem: () => ({ ItemType: 0 }), freeItem: () => {} },
		hasFeature: () => false,
		...over,
	};
}

function keyInventory(removed) {
	return {
		hasItem: (ref) => ref === "MISC4B",
		getSlotCount: () => 1,
		getSlotItem: () => ({ ItemResRef: "MISC4B" }),
		removeItemByRef: (ref) => {
			removed.push(ref);
			return { slot: 0 };
		},
		removeItem: () => {},
		countItems: (ref) => (ref === "MISC4B" ? 1 : 0),
	};
}

test("Door::TryUnlock reads core->CheckItemType, not a services seam (Highlightable.cpp:118)", () => {
	setItemTypeTable(itemTypes);
	try {
		const door = new Door(liveServices()); // exactly what AREImporter hands a door
		door.KeyResRef = "MISC4B";
		door.Flags = DOOR_LOCKED | DOOR_KEY;
		const removed = [];
		const actor = { InParty: 0, inventory: keyInventory(removed) };
		assert.equal(door.tryUnlock(actor), true, "the key in the inventory unlocks the door");
		assert.deepEqual(removed, ["MISC4B"], "Door.cpp:274 — DOOR_KEY removes the key");
		door.Flags = DOOR_LOCKED;
		assert.equal(door.tryUnlock(actor), true, "DOOR_KEY clear: unlock without consuming");
	} finally {
		setItemTypeTable(null);
	}
});

test("Container::TryUnlock keeps its key (Container.cpp:168 removeKey=false)", () => {
	setItemTypeTable(itemTypes);
	try {
		const c = new Container(liveServices());
		c.KeyResRef = "MISC4B";
		c.Flags = 1; // CONT_LOCKED
		const removed = [];
		const actor = { InParty: 0, inventory: keyInventory(removed) };
		assert.equal(c.tryUnlock(actor), true);
		assert.deepEqual(removed, [], "a container never consumes the key");
	} finally {
		setItemTypeTable(null);
	}
});

test("Map::AddContainer hands the container inventory core->CheckItemType (Inventory.cpp:286)", () => {
	setItemTypeTable(itemTypes);
	try {
		const map = new AreaMap("test");
		const c = map.addContainer("heap_1.2", 4, null);
		assert.equal(
			c.inventory.svc().checkItemType({ ItemType: SLOT.ARMOUR }, SLOT.ARMOUR),
			SLOT.ARMOUR,
			"the heap's bag test is the Interface matrix, not the silent `() => 0` default",
		);
	} finally {
		setItemTypeTable(null);
	}
});
