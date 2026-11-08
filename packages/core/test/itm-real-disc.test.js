// The mephit claws off the real BG2 demo disc: CRE slot 9 ("Weapon 1")
// points at an ITM whose first ability holds the dice we verified by hand
// (air/fire mephit 1d3, smoke mephit 1d2). Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

const CLAWS = [
	["MEPAIR01", "S1-3", { diceThrown: 1, diceSides: 3, damageBonus: 0 }],
	["MEPFIR01", "MEPFIR", { diceThrown: 1, diceSides: 3, damageBonus: 0 }],
	["MEPSMO01", "S1-2", { diceThrown: 1, diceSides: 2, damageBonus: 0 }],
];

test("mephit CREs equip claws whose ITM dice match the CRE weapon slot", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parseCre, parseItm, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	for (const [creRef, itmRef, expected] of CLAWS) {
		const cre = parseCre({
			bytes: (await scheduler.getBytes(creRef, TYPE_BY_EXT.cre)).slice(),
			name: creRef,
		});
		// Slot 9 of the BG2 CRE slot array is "Weapon 1" (cre_v1.txt).
		assert.equal(cre.itemSlots[9], 0, `${creRef} weapon slot points at item 0`);
		assert.equal(cre.items[0].resRef, itmRef);
		const itm = parseItm({
			bytes: (await scheduler.getBytes(itmRef, TYPE_BY_EXT.itm)).slice(),
			name: itmRef,
		});
		assert.equal(itm.abilities.length, 1, `${itmRef} has the single claw ability`);
		const { diceThrown, diceSides, damageBonus } = itm.abilities[0];
		assert.deepEqual({ diceThrown, diceSides, damageBonus }, expected, `${creRef} claw dice`);
	}
});

test("mephit CREs carry the combat stats the sim mounts", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parseCre, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const air = parseCre({
		bytes: (await scheduler.getBytes("MEPAIR01", TYPE_BY_EXT.cre)).slice(),
		name: "MEPAIR01",
	});
	assert.equal(air.effectiveAc, 4); // cre_v1.txt 0x46
	assert.equal(air.thac0, 17); // 0x52
	assert.equal(air.numAttacks, 2); // 0x53
});

test("real items carry inventory+ground icons that resolve as BAMs", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parseItm, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	// Short sword +1, header fields verified by hand against the disc.
	const sword = parseItm({
		bytes: (await scheduler.getBytes("SW1H20", TYPE_BY_EXT.itm)).slice(),
		name: "SW1H20",
	});
	assert.equal(sword.inventoryIcon, "ISW1H20"); // itm_v1.txt 0x3a
	assert.equal(sword.groundIcon, "GSW1H01"); // 0x44
	assert.equal(sword.weight, 4); // 0x4c
	assert.equal(sword.price, 55); // 0x34
	// Non-stackable items on disc carry stackAmount == 1, which the GemRB
	// importer maps to 0 ("not stackable", ITMImporter.cpp:171–173).
	assert.equal(sword.stackAmount, 1);
	for (const ref of [sword.inventoryIcon, sword.groundIcon]) {
		const bam = await scheduler.getBytes(ref, TYPE_BY_EXT.bam);
		assert.ok(bam && bam.length > 0, `${ref} resolves as a BAM`);
	}
	const misc = parseItm({
		bytes: (await scheduler.getBytes("MISC01", TYPE_BY_EXT.itm)).slice(),
		name: "MISC01",
	});
	assert.equal(misc.inventoryIcon, "IMISC01");
	assert.equal(misc.groundIcon, "GMISC01");
});
