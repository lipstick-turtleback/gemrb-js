// SPDX-License-Identifier: GPL-2.0-or-later
// Equip-cluster verification pins (round 937): Actor.SetupQuickSlot
// (Actor.cpp:6237–6243), Actor.SetEquippedQuickSlot (Actor.cpp:9365–9401),
// Inventory.EquipBestWeapon (Inventory.cpp:1784–1825).
import assert from "node:assert/strict";
import test from "node:test";
import { Inventory, IW_NO_EQUIPPED } from "../src/core/Inventory.js";
import { Actor, HCStrings } from "../src/index.js";

test("SetupQuickSlot: init PCStats quickslot + EF_ACTION (Actor.cpp:6237–6243)", () => {
	const calls = [];
	let flag = 0;
	const a = new Actor({ setEventFlag: (f) => (flag = f) });
	a.PCStats = { initQuickSlot: (w, s, h) => calls.push([w, s, h]) };
	a.setupQuickSlot(9, 3, 0);
	assert.deepEqual(calls, [[9, 3, 0]]);
	assert.equal(flag, 8 /* EF_ACTION */);
	// no PCStats -> no-op
	const b = new Actor({});
	b.setupQuickSlot(9, 3, 0); // must not throw
});

test("SetEquippedQuickSlot: no PCStats delegates to SetEquippedSlot (Actor.cpp:9367–9370)", () => {
	const a = new Actor({});
	let equipped = null;
	a.inventory = { setEquippedSlot: (s, h) => (equipped = [s, h]) };
	const r = a.setEquippedQuickSlot(2, -3);
	assert.deepEqual(equipped, [2, 0], "header clamped to >= 0");
	assert.equal(r, HCStrings.count);
});

test("EquipBestWeapon: magic weapon blocks without FORCE (Inventory.cpp:1793–1796)", () => {
	const inv = new Inventory({});
	inv.Owner = { weaponInfo: [{}, {}] };
	// Equipped == SLOT_MAGIC - SLOT_MELEE; without EQUIP_FORCE -> false
	inv.Equipped = inv.constructor.getMagicSlot?.() ?? 0;
	// set the magic-equipped code directly via the slot constants
	const SLOT_MAGIC = 35; // magic weapon slot index
	const SLOT_MELEE = 0;
	inv.Equipped = SLOT_MAGIC - SLOT_MELEE;
	assert.equal(inv.equipBestWeapon(1 /* EQUIP_MELEE */), false);
});
