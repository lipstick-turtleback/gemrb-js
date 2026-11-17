// Real-disc verification for shield/offhand + ranged equip laws
// (Inventory::CanUseShieldSlot 2002–2015, CanEquipRanged 1754–1788). Skipped unless
// BG2 demo data is enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function bootFighter() {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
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
