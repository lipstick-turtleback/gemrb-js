// Interface::itemTypeTable queries (Interface.cpp:2869–2922) over the canonical
// store: failures/penalties default 0, crit multiplier defaults 2, crit range
// defaults 20, and the fallbacks when the table isn't installed yet.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE_ITEM } from "@gemrb-js/formats/core/Item.js";
import {
	canUseItemType,
	checkItemType,
	getArmorFailure,
	getArmorPenalty,
	getCriticalMultiplier,
	getCriticalRange,
	getItemTypeTable,
	getShieldFailure,
	getShieldPenalty,
	ItemTypeTable,
	setItemTypeTable,
} from "../src/core/Interface.js";
import { SLOT } from "../src/core/Inventory.js";
import { Table } from "../src/core/Table.js";
import { HCStrings } from "../src/includes/strrefs.js";

test("queries fall back before InitItemTypes installs the table", () => {
	setItemTypeTable(null);
	assert.equal(getArmorFailure(1), 0);
	assert.equal(getCriticalMultiplier(1), 2); // :2906 default
	assert.equal(getCriticalRange(1), 20); // :2915 default
	assert.equal(canUseItemType(1, { ItemType: 1 }), 0);
	assert.equal(checkItemType({ ItemType: 1 }, 1), 0);
});

test("queries delegate to the canonical table (:2869–2922)", () => {
	const table = {
		getArmorFailure: (t) => t * 10,
		getShieldFailure: (t) => t * 11,
		getArmorPenalty: (t) => t * 12,
		getShieldPenalty: (t) => t * 13,
		getCriticalMultiplier: (t) => t * 2,
		getCriticalRange: (t) => t * 20,
		canUseItemType: (st, item, actor, feedback, equipped, say) => st | item.ItemType,
		checkItemType: (item, slot) => slot & item.ItemType,
	};
	setItemTypeTable(table);
	assert.equal(getItemTypeTable(), table);
	assert.equal(getArmorFailure(3), 30);
	assert.equal(getShieldFailure(3), 33);
	assert.equal(getArmorPenalty(3), 36);
	assert.equal(getShieldPenalty(3), 39);
	assert.equal(getCriticalMultiplier(4), 8);
	assert.equal(getCriticalRange(4), 80);
	assert.equal(
		canUseItemType(1, { ItemType: 2 }, null, false, false, () => {}),
		3,
	);
	assert.equal(checkItemType({ ItemType: 3 }, 2), 2);
	setItemTypeTable(null);
});

function itemTypeFixture(withData = false) {
	const header = Array.from({ length: 12 }, (_, i) => `C${i}`).join(" ");
	const row = (bits) => Array.from({ length: 12 }, (_, i) => (bits.includes(i) ? 1 : 0)).join(" ");
	const rules = new Table(
		`2DA V1.0\n0\n ${header}\nA ${row([])}\nB ${row([1])}\nC ${row([8])}\nD ${row([2])}\nE ${row([9])}\nF ${row([11])}\n`,
	);
	if (!withData) return new ItemTypeTable(rules);
	const data = new Table(
		"2DA V1.0\n0\n  TYPE FAIL RANGE MULTI SKILL\nX 1 15 17 3 4\nY 2 5 19 4 -2\nZ 3 12 18 5 6\nW 65537 1 16 2 1\nQ 99 77 77 7 7\n",
	);
	return new ItemTypeTable(rules, data);
}

test("InitItemTypes builds the slot matrix, defaults and IWD2 overrides (:2676–2727)", () => {
	const plain = itemTypeFixture();
	assert.equal(plain.slotmatrix[0], SLOT.INVENTORY);
	assert.equal(plain.slotmatrix[1], SLOT.ARMOUR | SLOT.INVENTORY);
	assert.equal(plain.slotmatrix[2], SLOT.WEAPON | SLOT.INVENTORY);
	assert.equal(plain.slotmatrix[3], SLOT.SHIELD | SLOT.INVENTORY);
	assert.equal(plain.getArmorFailure(1), 0);
	assert.equal(plain.getShieldFailure(3), 0);
	assert.equal(plain.getCriticalRange(2), 20);
	assert.equal(plain.getCriticalMultiplier(2), 2);
	assert.equal(plain.getArmorPenalty(1), 0);
	assert.equal(plain.getShieldPenalty(3), 0);

	const table = itemTypeFixture(true);
	assert.equal(table.getArmorFailure(1), 1, "uint16 item type wraps 65537 to 1");
	assert.equal(table.getArmorPenalty(1), 1);
	assert.equal(table.getShieldFailure(3), 12);
	assert.equal(table.getShieldPenalty(3), 6);
	assert.equal(table.getCriticalRange(2), 19);
	assert.equal(table.getCriticalMultiplier(2), 4);
	assert.equal(table.itemtypedata[2][0], 5, "data is stored even for a non-armor slot");
	assert.equal(table.getShieldFailure(2), 0, "the slot bit still gates the query");
	assert.equal(table.getCriticalRange(1), 20, "non-weapons keep the query fallback");
	assert.equal(table.getCriticalMultiplier(99), 2);
	assert.equal(table.getCriticalRange(99), 20);
	assert.equal(table.getArmorFailure(99), 0, "out-of-range itemdata row is ignored");
});

test("InitItemTypes caps slot columns at 32 and itemdata fields at four (:2684–2686,2721–2725)", () => {
	const header = Array.from({ length: 33 }, (_, i) => `C${i}`).join(" ");
	const values = Array.from({ length: 33 }, (_, i) => (i === 31 || i === 32 ? 1 : 0)).join(" ");
	const rules = new Table(`2DA V1.0\n0\n ${header}\nA ${values}\n`);
	const data = new Table("2DA V1.0\n0\n  TYPE FAIL RANGE MULTI SKILL EXTRA\nX 0 1 2 3 4 99\n");
	const table = new ItemTypeTable(rules, data);
	assert.equal(table.slotmatrix[0], (SLOT.INVENTORY | 0x80000000) >>> 0);
	assert.deepEqual(table.itemtypedata[0], [1, 2, 3, 4]);
});

test("CheckItemType reads the matrix including the forced inventory bit (:3019–3022)", () => {
	const table = itemTypeFixture();
	assert.equal(table.checkItemType({ ItemType: 1 }, SLOT.ARMOUR), SLOT.ARMOUR);
	assert.equal(table.checkItemType({ ItemType: 1 }, SLOT.INVENTORY), SLOT.INVENTORY);
	assert.equal(table.checkItemType({ ItemType: 1 }, SLOT.SHIELD), 0);
	assert.equal(table.checkItemType({ ItemType: 99 }, SLOT.ANY), 0);
});

function weapon(overrides = {}) {
	return {
		ItemType: 2,
		Flags: 0,
		Name: "SWORD",
		getWeaponHeader: () => null,
		getEquipmentHeaderNumber: () => 0xffff,
		...overrides,
	};
}

test("CanUseItemType handles inventory, two-handed slots and invalid types (:2926–2952)", () => {
	const table = itemTypeFixture();
	const messages = [];
	const say = (...args) => messages.push(args);
	assert.equal(table.canUseItemType(-1, { ItemType: 99 }, null, true, false, say), SLOT.INVENTORY);
	assert.equal(
		table.canUseItemType(
			SLOT.WEAPON | SLOT.SHIELD,
			weapon({ Flags: IE_ITEM.TWO_HANDED }),
			null,
			false,
			false,
			say,
		),
		SLOT.WEAPON,
	);
	assert.equal(
		table.canUseItemType(
			SLOT.SHIELD,
			weapon({ Flags: IE_ITEM.TWO_HANDED }),
			null,
			true,
			false,
			say,
		),
		0,
	);
	assert.equal(table.canUseItemType(SLOT.WEAPON, { ItemType: 99 }, null, true, false, say), 0);
	assert.deepEqual(messages, [[HCStrings.NotInOffhand], [HCStrings.WrongItemType]]);
});

test("CanUseItemType applies actor restrictions and the UMD marker (:2954–2986)", () => {
	const table = itemTypeFixture();
	const messages = [];
	const say = (...args) => messages.push(args);
	const calls = [];
	const item = weapon();
	const actor = {
		disabled: (name, type) => {
			calls.push(["disabled", name, type]);
			return 4242;
		},
		unusable: (value) => {
			calls.push(["unusable", value]);
			return HCStrings.count;
		},
		requiresUMD: (value) => {
			calls.push(["umd", value]);
			return true;
		},
	};
	assert.equal(table.canUseItemType(SLOT.WEAPON, item, actor, true, false, say), 0);
	assert.deepEqual(messages, [[4242, true]]);
	assert.equal(
		table.canUseItemType(SLOT.WEAPON, item, actor, false, true, say),
		SLOT.WEAPON | SLOT.UMD,
	);
	assert.deepEqual(calls[0], ["disabled", "SWORD", 2]);
	assert.ok(calls.some(([name, value]) => name === "unusable" && value === item));
	assert.ok(calls.some(([name, value]) => name === "umd" && value === item));

	messages.length = 0;
	actor.disabled = () => -1;
	actor.unusable = () => HCStrings.NotInOffhand;
	assert.equal(table.canUseItemType(SLOT.WEAPON, item, actor, true, false, say), 0);
	assert.deepEqual(messages, [[HCStrings.NotInOffhand]]);
	messages.length = 0;
	actor.unusable = () => HCStrings.count;
	actor.requiresUMD = () => false;
	assert.equal(table.canUseItemType(SLOT.SHIELD, item, actor, true, false, say), 0);
	assert.deepEqual(messages, [[HCStrings.WrongItemType]]);
});

test("CanUseItemType feedback requires a matching weapon or equipment header (:2983–3016)", () => {
	const table = itemTypeFixture();
	const messages = [];
	const say = (...args) => messages.push(args);
	assert.equal(table.canUseItemType(SLOT.WEAPON, weapon(), null, false, false, say), SLOT.WEAPON);
	assert.equal(table.canUseItemType(SLOT.WEAPON, weapon(), null, true, false, say), 0);
	assert.deepEqual(messages, [[HCStrings.ItemUnusable]]);

	messages.length = 0;
	assert.equal(
		table.canUseItemType(
			SLOT.WEAPON,
			weapon({ getWeaponHeader: (ranged) => (ranged ? null : {}) }),
			null,
			true,
			false,
			say,
		),
		SLOT.WEAPON,
	);
	assert.equal(
		table.canUseItemType(
			SLOT.WEAPON,
			weapon({ getWeaponHeader: (ranged) => (ranged ? {} : null) }),
			null,
			true,
			false,
			say,
		),
		SLOT.WEAPON,
	);
	assert.equal(
		table.canUseItemType(
			SLOT.QUIVER,
			weapon({ ItemType: 4, getWeaponHeader: (ranged) => (ranged ? {} : null) }),
			null,
			true,
			false,
			say,
		),
		SLOT.QUIVER,
	);
	assert.equal(
		table.canUseItemType(
			SLOT.ITEM,
			weapon({ ItemType: 5, getEquipmentHeaderNumber: () => 0 }),
			null,
			true,
			false,
			say,
		),
		SLOT.ITEM,
	);
	assert.equal(
		table.canUseItemType(SLOT.ARMOUR, weapon({ ItemType: 1 }), null, true, false, say),
		SLOT.ARMOUR,
	);
	assert.deepEqual(messages, []);
});
