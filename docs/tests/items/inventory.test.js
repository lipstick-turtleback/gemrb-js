// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/items/inventory.md — the slot domain, the explicit-slot rule
// and the "a zero usage counter is not an empty slot" law.
//
// The table below is GemRB's own `unhardcoded/bg2ee/slottype.2da` verbatim: BG2:EE ships
// no SLOTTYPE.2DA in its KEY (the game hardcodes the layout), so GemRB supplies the table
// per game and `core/Interface.cpp:2730–2734` throws without it. Its row names are the
// game's slot ids; `Interface.cpp:2737–2800` turns them into Inventory's statics.
// `packages/engine/test/inventory.test.js` already pins add/remove/merge/weight/depletion;
// this file pins what the page states beyond that.
import assert from "node:assert/strict";
import test from "node:test";
import { SlotTable } from "../../../packages/engine/src/core/Interface.js";
import {
	ASI,
	CREItem,
	IE_INV_ITEM,
	Inventory,
	SLOT,
	SLOT_EFFECT,
	SLOT_ONLYINVENTORY,
} from "../../../packages/engine/src/core/Inventory.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { HCStrings } from "../../../packages/engine/src/includes/strrefs.js";

const SLOTTYPE_BG2EE = `2DA V1.0
*
           SLOTTYPE   ID         RESREF     TOOLTIP    EFFECT   FLAGS  SAVEORDER
10         0          0          *          0          2        0      -1
6          1          13         STONHELM   11999      7        0      0
1          2          11         STONARM    11997      1        0      1
9          260        26         STONSHIL   12006      6        0      2
5          8          12         STONGLET   11998      1        0      3
7          16         22         STONRING   12002      1        1      4
8          16         23         STONRING   12003      1        1      5
0          32         14         STONAMUL   12000      1        1      6
2          64         21         STONBELT   12001      1        0      7
3          128        25         STONBOOT   12005      1        0      8
35         256        1          STONWEAP   12010      4        1      10
36         256        2          STONWEAP   12010      4        1      11
37         256        3          STONWEAP   12010      4        1      12
38         256        4          STONWEAP   12010      4        1      13
11         512        15         STONQUIV   12009      5        1      14
12         512        16         STONQUIV   12009      5        1      15
13         512        17         STONQUIV   12009      5        1      16
14         512        0          STONQUIV   12009      5        1      17
4          1024       24         STONCLOK   12004      1        0      9
15         2048       5          STONITEM   12012      0        1      18
16         2048       6          STONITEM   12012      0        1      19
17         2048       7          STONITEM   12012      0        1      20
18         -1         30         *          12013      0        1      21
19         -1         31         *          12013      0        1      22
20         -1         32         *          12013      0        1      23
21         -1         33         *          12013      0        1      24
22         -1         34         *          12013      0        1      25
23         -1         35         *          12013      0        1      26
24         -1         36         *          12013      0        1      27
25         -1         37         *          12013      0        1      28
26         -1         38         *          12013      0        1      29
27         -1         39         *          12013      0        1      30
28         -1         40         *          12013      0        1      31
29         -1         41         *          12013      0        1      32
30         -1         42         *          12013      0        1      33
31         -1         43         *          12013      0        1      34
32         -1         44         *          12013      0        1      35
33         -1         45         *          12013      0        1      36
34         0          0          *          0          3        0      37
`;

const cre = (o) => Object.assign(new CREItem(), o);

test("bg2ee slot domain: fist 10, off hand 9, quiver 11–14, quick 15–17, pack 18–33, magic 34, weapons 35–38", () => {
	const table = new SlotTable(new Table(SLOTTYPE_BG2EE, "SLOTTYPE"), () => false);
	// SlotTypes is the file's row count (Interface.cpp:2737)
	assert.equal(table.slots.length, 39);
	// the specials, by the effect column (Interface.cpp:2780–2800)
	assert.equal(Inventory.getFistSlot(), 10);
	assert.equal(Inventory.getMagicSlot(), 34);
	assert.equal(Inventory.getShieldSlotStatic(), 9);
	assert.equal(Inventory.getHeadSlot(), 6);
	assert.equal(Inventory.getArmorSlot(), 1);
	// the bands, by the SLOTTYPE bit column
	assert.equal(Inventory.getRangedSlot(), 11);
	for (let i = 11; i <= 14; i++) {
		assert.equal(table.slots[i].type & SLOT.QUIVER, SLOT.QUIVER, `quiver ${i}`);
	}
	assert.equal(Inventory.getQuickSlot(), 15);
	for (let i = 15; i <= 17; i++) {
		assert.equal(table.slots[i].type & SLOT.ITEM, SLOT.ITEM, `quick item ${i}`);
		assert.equal(table.slots[i].type & SLOT.INVENTORY, 0, `quick item ${i} is not backpack`);
	}
	assert.equal(Inventory.getInventorySlot(), 18);
	for (let i = 18; i <= 33; i++) {
		assert.equal(table.slots[i].effects, SLOT_EFFECT.NONE, `pack slot ${i} has no effect`);
	}
	assert.equal(table.slots[34].effects, SLOT_EFFECT.MAGIC);
	assert.equal(Inventory.getWeaponSlot(), 35);
	for (let i = 35; i <= 38; i++) {
		assert.equal(table.slots[i].type & SLOT.WEAPON, SLOT.WEAPON, `weapon ${i}`);
	}
	assert.equal(Inventory.getWeaponQuickSlot(37), 2, "weapon 37 is quick weapon 3");
	assert.equal(table.slots[9].effects, SLOT_EFFECT.LEFT, "9 is the off hand");
});

test("an explicit slot: an incompatible placement changes nothing, an empty one acquires", () => {
	const equips = [];
	let refusal = HCStrings.TwohandedUsed; // anything but HCStrings.count refuses
	const inv = new Inventory({
		getItem: () => ({ Weight: 0 }),
		whyCantEquip: () => refusal,
		equipItem: (slot) => equips.push(slot),
	});
	inv.setSlotCount(39);
	const item = cre({ ItemResRef: "SW1H01", Usages: [0, 0, 0] });

	assert.equal(inv.addSlotItem(item, 35), ASI.FAILED);
	assert.equal(inv.getSlotItem(35), null, "the slot is untouched");
	assert.equal(item.Flags & IE_INV_ITEM.ACQUIRED, 0, "ownership did not change");
	assert.deepEqual(equips, [], "no equip processing ran");

	refusal = HCStrings.count; // hcYes — nothing to object to
	assert.equal(inv.addSlotItem(item, 35), ASI.SUCCESS);
	assert.equal(inv.getSlotItem(35), item);
	assert.equal(item.Flags & IE_INV_ITEM.ACQUIRED, IE_INV_ITEM.ACQUIRED);
	assert.deepEqual(equips, [35], "an empty slot runs equip processing once");
});

test("a heap with a negative slot accepts directly, whatever the placement rules say", () => {
	const inv = new Inventory({
		getItem: () => ({ Weight: 0 }),
		whyCantEquip: () => HCStrings.WrongItemType,
	});
	const item = cre({ ItemResRef: "MISC7Y", Usages: [0, 0, 0] });
	assert.equal(inv.getSlotCount(), 0);
	assert.equal(inv.addSlotItem(item, SLOT_ONLYINVENTORY), ASI.SUCCESS);
	assert.equal(inv.getSlotItem(0), item);
});

test("a zero usage counter is not an empty slot: the item still transfers", () => {
	const inv = new Inventory({ getItem: () => ({ Weight: 0 }) });
	inv.setSlotCount(39);
	const item = cre({ ItemResRef: "MISC7Y", Usages: [0, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE });
	inv.setSlotItem(item, 20);

	assert.equal(inv.isSlotEmpty(20), false);
	assert.equal(
		inv.hasItemInSlot("MISC7Y", 20),
		true,
		"the resref, not the usage counter, is the identity",
	);
	assert.equal(inv.countItems("MISC7Y", false), 1);
	const taken = inv.removeItem(20);
	assert.equal(taken, item, "taking it hands the same instance over");
	assert.equal(inv.isSlotEmpty(20), true);
});
