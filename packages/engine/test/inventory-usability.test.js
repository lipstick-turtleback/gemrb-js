// Real-disc verification for the item usability law (Actor::CheckUsability /
// Unusable, Inventory::EnforceUsability): class-restricted armor is unusable by the
// wrong class and usable by the right one. Skipped unless BG2 demo data is enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function boot() {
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
	return eng;
}

test("plate mail is unusable by a mage but usable by a fighter", { skip }, async () => {
	const { HCStrings } = await import("../src/includes/strrefs.js");
	const eng = await boot();
	await eng.cache.prefetchItem("PLAT01");
	const item = eng.gameData.getItem("PLAT01", true);
	assert.ok(item, "PLAT01 loaded");
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		name: "MAGE",
		abilities: { int: 17 },
	});
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "FIGHTER",
		abilities: { str: 18 },
	});
	assert.notEqual(mage.unusable(item), HCStrings.count, "mage cannot wear plate");
	assert.equal(fighter.unusable(item), HCStrings.count, "fighter can wear plate");
});

test("EnforceUsability moves an unusable equipped item to the backpack", { skip }, async () => {
	const { HCStrings } = await import("../src/includes/strrefs.js");
	const eng = await boot();
	await eng.cache.prefetchItem("PLAT01");
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		name: "MAGE",
		abilities: { int: 17 },
	});
	// force plate into the armor slot despite usability, then enforce
	const item = eng.gameData.getItem("PLAT01", true);
	assert.notEqual(mage.unusable(item), HCStrings.count);
	const { CREItem } = await import("../src/core/Inventory.js");
	const cre = new CREItem();
	cre.ItemResRef = "PLAT01";
	const armorSlot = mage.inventory.getArmorSlot?.() ?? 2;
	mage.inventory.setSlotItem(cre, armorSlot);
	mage.inventory.enforceUsability();
	assert.equal(mage.inventory.Slots[armorSlot], null, "unusable armor removed from slot");
});
