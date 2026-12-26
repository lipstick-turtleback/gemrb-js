// Real-disc verification for shield/offhand + ranged equip laws
// (Inventory::CanUseShieldSlot 2002–2015, CanEquipRanged 1754–1788). Skipped unless
// BG2 demo data is enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function bootFighter() {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18 },
	});
	return { eng, fighter };
}

test("CanUseShieldSlot: two-handed / not-offhand / ranged / empty", { skip }, async () => {
	const { HCStrings } = await import("../src/includes/strrefs.js");
	const { CREItem, IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const { fighter } = await bootFighter();
	const Inv = fighter.inventory.constructor;
	const slot = Inv.getWeaponSlot();

	const two = new CREItem();
	two.ItemResRef = "SW2H01";
	two.Flags = IE_INV_ITEM.TWOHANDED;
	fighter.inventory.setSlotItem(two, slot);
	assert.equal(fighter.inventory.canUseShieldSlot(slot, false), HCStrings.TwohandedUsed);

	const one = new CREItem();
	one.ItemResRef = "SW1H01";
	one.Flags = 0;
	fighter.inventory.setSlotItem(one, slot);
	assert.equal(fighter.inventory.canUseShieldSlot(slot, true), HCStrings.NoRangedOffhand);
	assert.equal(fighter.inventory.canUseShieldSlot(slot, false), HCStrings.count);

	fighter.inventory.setSlotItem(null, slot);
	assert.equal(fighter.inventory.canUseShieldSlot(slot, true), HCStrings.count, "empty slot ok");
});

test("CanEquipRanged: cursed weapon forces fist and fails", { skip }, async () => {
	const { CREItem, IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const { fighter } = await bootFighter();
	const Inv = fighter.inventory.constructor;
	const cursed = new CREItem();
	cursed.ItemResRef = "SW1H01";
	cursed.Flags = IE_INV_ITEM.CURSED;
	fighter.inventory.setSlotItem(cursed, Inv.getWeaponSlot());
	const r = fighter.inventory.canEquipRanged(-1, Inv.getFistSlot());
	assert.equal(r.ok, false, "cursed blocks ranged equip");
	assert.equal(r.bestSlot, Inv.getFistSlot());
});

test("UpdateShieldAnimation: weapon offhand is 2W unless blank; set only on change (Inventory.cpp:1911–1934)", async () => {
	const { Inventory } = await import("../src/core/Inventory.js");
	const { SLOT } = await import("../src/core/Inventory.js");
	const weapons = new Set(["sword"]);
	const set = [];
	const owner = {
		ShieldRef: "",
		anims: { WeaponType: 0 },
		getAnims() {
			return this.anims;
		},
		setUsedShield(ref, type) {
			set.push([ref, type]);
			this.ShieldRef = ref;
			this.anims.WeaponType = type;
		},
	};
	const inv = new Inventory({
		checkItemType: (it, mask) => (mask === SLOT.WEAPON && weapons.has(it.kind) ? mask : 0),
	});
	inv.Owner = owner;

	// an offhand weapon with art: IE_ANI_WEAPON_2W (:918–920)
	assert.equal(inv.updateShieldAnimation({ AnimationType: "S1", kind: "sword" }), true);
	assert.deepEqual(set.pop(), ["S1", 2]);
	// unchanged ref and weapon type: no SetUsedShield (:929–933)
	assert.equal(inv.updateShieldAnimation({ AnimationType: "S1", kind: "sword" }), false);
	// a weapon whose AnimationType is blank falls back to 1H (:922–926)
	assert.equal(inv.updateShieldAnimation({ AnimationType: "  ", kind: "sword" }), true);
	assert.deepEqual(set.pop(), ["  ", 0]);
	// a shield stays 1H; null clears the ref
	assert.equal(inv.updateShieldAnimation({ AnimationType: "D2", kind: "shield" }), true);
	assert.deepEqual(set.pop(), ["D2", 0]);
	assert.equal(inv.updateShieldAnimation(null), true);
	assert.deepEqual(set.pop(), ["", 0]);
});

test("Inventory dump formats Usages as an fmt range and Flags as #x (Inventory.cpp:1734–1752)", async () => {
	const { CREItem, Inventory } = await import("../src/core/Inventory.js");
	const inv = new Inventory({});
	const item = new CREItem();
	item.ItemResRef = "ARROW01";
	item.Usages = [20, 0, 0];
	item.MaxStackAmount = 40;
	item.Flags = 0x21;
	item.Weight = 2;
	inv.Slots = [null, item];
	inv.Equipped = 1000;
	inv.EquippedHeader = 0;
	inv.Weight = 40;
	assert.equal(
		inv.dump(false),
		"INVENTORY:\n1: ARROW01 - [20, 0, 0] Flags: 0x21 Wt: 20 x 2Lb\n" +
			"Equipped: 1000       EquippedHeader: 0\nTotal weight: 40\n",
	);
});
