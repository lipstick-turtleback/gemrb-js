// Area-extension `.PRO` records straight off the real BG2 demo disc.
// All 94 flagged records are exactly 0x300 bytes (base 0x200 + the 76-byte
// extension block + 180 reserved bytes GemRB skips, PROImporter.cpp:141–143);
// the parser used to demand 0x400 and rejected every one of them. Skipped
// unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = gameFolder("bg2-demo/game/");
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("every flagged area-extension PRO decodes; real fields pin the layout", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources, parseChitinKey, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { parsePro, PRO_AREA_EXTENSION, PRO_EXTENSION_SIZE } = await import(
		"../src/plugins/PROImporter/PROImporter.js"
	);

	const filesystem = new NodeFilesystem(GAME_PATH);
	const keyFile = await filesystem.open("chitin.key");
	const key = await parseChitinKey(keyFile);
	await keyFile.close();
	const { scheduler } = await createGameSources(
		filesystem,
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	const names = [...key.resources.values()]
		.filter((entry) => entry.type === TYPE_BY_EXT.pro)
		.map((entry) => entry.resRef);
	assert.equal(names.length, 140, "demo KEY indexes 140 projectiles");

	let flagged = 0;
	/** @type {Map<string, ReturnType<typeof parsePro>>} */
	const parsed = new Map();
	for (const name of names) {
		const bytes = await scheduler.getBytes(name, TYPE_BY_EXT.pro, { logMiss: false });
		assert.ok(bytes, `${name} is readable`);
		const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		if (dv.getUint16(0x08, true) !== PRO_AREA_EXTENSION) continue;
		flagged++;
		// The canonical flagged record is 0x300 bytes, not the old 0x400
		// guard: the importer only reads through 0x24B.
		assert.equal(bytes.length, PRO_EXTENSION_SIZE, `${name} is 0x300 bytes`);
		const pro = parsePro(bytes, name);
		assert.ok(pro.extension, `${name} decodes its area extension`);
		parsed.set(name, pro);
	}
	assert.equal(flagged, 94, "94 of 140 demo projectiles carry an area extension");

	// Field pins read out of real bytes: offsets + normalizations are the
	// PROImporter::GetAreaExtension reads documented in mechanics/magic/projectiles.md §3.
	const arrowEx = parsed.get("ARROWEX");
	assert.ok(arrowEx);
	assert.equal(arrowEx.speed, 40);
	assert.equal(arrowEx.sflags, 2);
	assert.equal(arrowEx.extension.triggerRadius, 256);
	assert.equal(arrowEx.extension.explosionRadius, 256);
	assert.equal(arrowEx.extension.delay, 100);
	assert.equal(arrowEx.extension.explosionCount, 1);
	assert.equal(arrowEx.extension.explColor, 67);
	assert.equal(arrowEx.extension.explProjIdx, 78); // raw 79, importer's −− applied
	assert.deepEqual(arrowEx.extension.tileCoord, { x: 64, y: 64 }); // 0 → 64/64

	const cloud = parsed.get("CLOUD");
	assert.ok(cloud);
	assert.equal(cloud.speed, 20);
	assert.equal(cloud.extension.explosionCount, 10);
	assert.equal(cloud.extension.explType, 1); // fireball.ids index
	assert.equal(cloud.extension.explColor, 53);
	assert.equal(cloud.extension.explProjIdx, 78);
});
