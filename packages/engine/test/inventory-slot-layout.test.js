// GemRB inventory slot statics (Inventory.cpp:27–37) persist for the whole
// process and are only reset by Inventory::Init (Inventory.cpp:70–79), which
// deliberately does NOT clear SLOT_HEAD/SLOT_INV. The layout assertions need a
// fresh process, so they live in their own test file.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, GameData, Inventory, SLOT, SLOT_EFFECT, Table } from "../src/index.js";

test("the slot table keeps PST alias rows and initializes the game inventory layout", () => {
	const game = new Game({
		gameData: new GameData({
			loadTable: (name) =>
				name === "slottype"
					? new Table(`2DA V1.0
*
   TYPE ID RESREF TIP EFFECT FLAGS
4   256 10 WEP 100 4 1
3   512 11 QUIVER 101 5 1
0   0   -1 FIST 0 2 0
1   4   12 SHIELD 102 6 0
2   1   13 HEAD 103 7 0
3   512 15 ALTQUIVER 105 100 3
99  4   99 INVALID 999 6 1
7   0   -1 MAGIC 0 3 0
8   2048 17 QUICK 107 0 0
9   -1  18 PACK 108 0 0
10  2   19 ARMOR 109 1 0`)
					: null,
		}),
	});
	const slots = game.slotTable;
	assert.equal(slots.findSlot(3), 1);
	assert.equal(slots.findSlot(0), 2);
	assert.equal(slots.findSlot(99), 0);
	assert.equal(slots.querySlot(1), 3);
	assert.equal(slots.querySlot(5), 3);
	assert.equal(slots.querySlot(6), 0);
	assert.equal(slots.querySlotType(3), SLOT.QUIVER);
	assert.equal(slots.querySlotID(3), 11);
	assert.equal(slots.querySlotTip(3), 101);
	assert.equal(slots.querySlotFlags(3), 1);
	assert.equal(slots.querySlotResRef(3), "QUIVER");
	assert.equal(slots.querySlotEffects(3), SLOT_EFFECT.MISSILE);
	assert.equal(slots.querySlotID(5), 15);
	assert.equal(slots.querySlotTip(5), 105);
	assert.equal(slots.querySlotFlags(5), 3);
	assert.equal(slots.querySlotResRef(5), "ALTQUIVE");
	assert.equal(slots.querySlotEffects(5), SLOT_EFFECT.ALIAS);
	assert.equal(slots.querySlotID(0), 0xffffffff);
	assert.equal(slots.querySlotEffects(99), 0);
	assert.equal(slots.querySlotResRef(-1), "");
	assert.equal(Inventory.getWeaponSlot(), 4);
	assert.equal(Inventory.getRangedSlot(), 3);
	assert.equal(Inventory.getFistSlot(), 0);
	assert.equal(Inventory.getHeadSlot(), 2);
	assert.equal(Inventory.getShieldSlotStatic(), 1);
	assert.equal(Inventory.getMagicSlot(), 7);
	assert.equal(Inventory.getQuickSlot(), 8);
	assert.equal(Inventory.getInventorySlot(), 9);
	assert.equal(Inventory.getArmorSlot(), 10);
});
