// Census for the sleep-on-fists port against the BG2 demo disc: the six
// loose override effect files (the KEY indexes no ITM/SPL/EFF — round 53
// census) contain **zero** State:Helpless #39 records and **zero**
// stun-damage weapon headers — blun17, the disc's only loose weapon, has
// damageType 2 (bludgeoning, damages.h; convertDamageType case 2), not 5,
// and its damage (1d4+1, hp 8 target) cannot reach the lethal-stunning
// threshold in the demo anyway. So the limb of Actor.cpp:4438–4454 is
// proven synthetically (sleep-on-fists.test.js), like the op-25 tick law.
// Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("whole-disc census: no op-39 records anywhere in the loose override content", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parseItm, parseSpl } = await import("@grb/core");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	const allEffects = [];
	for (const resref of ["VAMPREG", "VAMPREG1", "VAMPREG2", "BLUN17"]) {
		const itm = parseItm({
			bytes: (await scheduler.getBytes(resref, TYPE_BY_EXT.itm)).slice(),
			name: resref,
		});
		allEffects.push(...itm.equippingEffects);
	}
	for (const resref of ["SPWI609", "SPWI625"]) {
		const spl = parseSpl({
			bytes: (await scheduler.getBytes(resref, TYPE_BY_EXT.spl)).slice(),
			name: resref,
		});
		for (const eh of spl.extHeaders ?? []) allEffects.push(...eh.effects);
		allEffects.push(...(spl.castingFeatures ?? []));
	}
	assert.equal(
		allEffects.filter((fx) => (fx.opcode & 0xff) === 39).length,
		0,
		"zero State:Helpless #39 users on the disc",
	);
});

test("blun17 (the disc's only loose weapon) is bludgeoning, not stunning: damageType 2 ≠ 5", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parseItm } = await import("@grb/core");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const club = parseItm({
		bytes: (await scheduler.getBytes("BLUN17", TYPE_BY_EXT.itm)).slice(),
		name: "BLUN17",
	});
	const weaponHeaders = club.extHeaders.filter((h) => h.location === 1); // ITEM_LOC_WEAPON
	assert.ok(weaponHeaders.length >= 1, "blun17 has a weapon header");
	for (const h of weaponHeaders) {
		// damageType 5 would be the stun family feeding DAMAGE_STUNNING
		// (convertDamageType case 5 → 0x800, dmginfo/combat.js); 2 = blunt.
		assert.equal(h.damageType, 2, `${club.name}: bludgeoning header (no stun path)`);
	}
});
