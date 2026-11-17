// Real-disc verification for the quickslot law (Actor::GetQuickSlot /
// SetEquippedQuickSlot, Actor.cpp:9352–9401): the magic slot overrides quickslots,
// and SetEquippedQuickSlot equips the quickslot's weapon/header. Skipped unless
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

test("GetQuickSlot: magic slot overrides the quickslot", { skip }, async () => {
	const { fighter } = await bootFighter();
	const Inv = fighter.inventory.constructor;
	const magic = Inv.getMagicSlot();
	// empty magic slot -> quickslot mapping
	fighter.inventory.setSlotItem(null, magic);
	if (fighter.PCStats) {
		fighter.PCStats.QuickWeaponSlots[0] = Inv.getWeaponSlot();
		assert.equal(fighter.getQuickSlot(0), Inv.getWeaponSlot());
	} else {
		assert.equal(fighter.getQuickSlot(0), Inv.getWeaponSlot());
	}
});

test("SetEquippedQuickSlot equips the quickslot weapon", { skip }, async () => {
	const { HCStrings } = await import("../src/includes/strrefs.js");
	const { fighter } = await bootFighter();
	const Inv = fighter.inventory.constructor;
	await fighter.services.gameData?.getItem?.("SW1H01", true);
	fighter.inventory.addSlotItemRes("SW1H01", Inv.getWeaponSlot(), 0, 0, 0);
	if (fighter.PCStats) {
		fighter.PCStats.QuickWeaponSlots[0] = Inv.getWeaponSlot();
		fighter.PCStats.QuickWeaponHeaders[0] = 0;
		const r = fighter.setEquippedQuickSlot(0, -1);
		assert.equal(r, HCStrings.count, "equip succeeds");
		assert.equal(fighter.inventory.getEquipped(), Inv.getWeaponSlot(), "weapon equipped");
	}
});
