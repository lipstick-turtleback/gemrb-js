// The equip tables exactly as the BG2 demo disc + vendored GemRB tables
// store them: ITEMTYPE.2DA slotmatrix, SLOTTYPE.2DA slot masks, and the
// canEquip verdict for real ITMs verified on the disc (longsword, leather
// armor, healing potion). Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("demo tables: slotmatrix + canEquip for real ITMs", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parse2da, parseItm } = await import("@grb/core");
	const { buildSlotMatrix, canEquipType, deriveSlotTypes, SLOT_MASK } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	const itemtype = parse2da(
		new TextDecoder().decode(await scheduler.getBytes("ITEMTYPE", TYPE_BY_EXT["2da"])),
		"ITEMTYPE",
	);
	const slottype = parse2da(
		new TextDecoder().decode(await scheduler.getBytes("SLOTTYPE", TYPE_BY_EXT["2da"])),
		"SLOTTYPE",
	);
	const matrix = buildSlotMatrix(itemtype);
	const { slotTypes, slotExists } = deriveSlotTypes(slottype);

	// BG2 has 39 item types in the demo's ITEMTYPE.2DA; SLOTTYPE covers the
	// 40-slot CRE layout with the equipment band (slots 0..18ish) existing.
	assert.equal(matrix.length, 39);
	assert.ok(slotTypes[16] > 0 && slotExists[16]); // rings live at 16/17 in BG2
	assert.ok(!slotExists[39]); // last CRE slot does not exist

	const typeOf = async (resref) => {
		const itm = parseItm({
			name: resref,
			bytes: await scheduler.getBytes(resref, TYPE_BY_EXT.itm),
		});
		return itm.itemType;
	};
	const sword = await typeOf("SW1H01");
	const armor = await typeOf("LEAT01");
	const potion = await typeOf("POTN54");

	// The law itself: each real item type accepts its own equipment slot and
	// nothing else; the pack accepts all three.
	assert.ok(canEquipType(matrix, sword, SLOT_MASK.weapon));
	assert.ok(!canEquipType(matrix, sword, SLOT_MASK.armor));
	assert.ok(canEquipType(matrix, armor, SLOT_MASK.armor));
	assert.ok(!canEquipType(matrix, potion, SLOT_MASK.weapon));
	for (const t of [sword, armor, potion]) assert.ok(canEquipType(matrix, t, 0x8000));
});
