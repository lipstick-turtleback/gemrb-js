// Real-disc pin for Inventory::WhyCantEquip (Inventory.cpp): non-hand slots are always
// equippable (count); a free melee slot with no magic weapon is equippable.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("WhyCantEquip: non-hand slot ok; free melee slot ok", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { HCStrings } = await import("../src/includes/strrefs.js");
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
	const f = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18 },
	});
	const inv = f.inventory;
	const Inv = inv.constructor;
	assert.equal(
		inv.whyCantEquip(Inv.getArmorSlot(), 0, false),
		HCStrings.count,
		"armor slot not a hand slot",
	);
	assert.equal(
		inv.whyCantEquip(Inv.getWeaponSlot(), 0, false),
		HCStrings.count,
		"free melee slot equippable",
	);
});
