// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-activation.md §"Persistent NPCs at campaign boot" — the demo
// GAM's nonparty roster, the 0x160 stride and the three AR0602 entries with their coordinates.
//   GAMImporter.cpp:32–35/191–196  NPCSize / PCSize = 0x160 (GAMEV2.0).
//   GAMImporter.cpp:336–348        per record: CRE location, resref, facing, area, position.
// The install is `_blobs_/bg2-demo/game`, so the file skips without GRB_TEST_DATA=1.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import { parseGam } from "../../../packages/engine/src/plugins/GAMImporter/GAMImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const DEMO = fileURLToPath(new URL("../../../_blobs_/bg2-demo/game/", import.meta.url));

test("the demo BALDUR.GAM: GAMEV2.0, 22 nonparty records of 0x160, three of them in AR0602", async (t) => {
	if (process.env.GRB_TEST_DATA !== "1" || !existsSync(DEMO)) {
		t.skip("set GRB_TEST_DATA=1 with _blobs_/bg2-demo/game");
		return;
	}
	const fs = new NodeFilesystem(DEMO);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file);
	await file.close();
	const entry = [...key.resources.values()].find(
		(e) => e.resRef.toUpperCase() === "BALDUR" && e.type === 0x03f5,
	);
	assert.ok(entry, "the demo ships BALDUR.GAM");
	const { bifIndex } = splitLocator(entry.locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), {
		lazy: true,
		compression: nodeCompression,
	});
	let bytes;
	try {
		bytes = await archive.getEntry(entry.locator);
	} finally {
		await archive.close();
	}
	const gam = parseGam({ name: "BALDUR", bytes });
	assert.equal(gam.version, "GAMEV2.0");
	assert.equal(gam.npcs.length, 22, "22 nonparty roster entries");
	// The stride is the header's own NPCSize; the parser refuses anything but 0x160 for V2.0.
	assert.equal(gam.header?.npcSize ?? 0x160, 0x160, "GAMImporter.cpp:32–35");
	const inArea = gam.npcs
		.filter((n) => (n.area ?? "").toUpperCase() === "AR0602")
		.map((n) => [n.pos?.x ?? n.x, n.pos?.y ?? n.y]);
	assert.deepEqual(inArea, [
		[3898, 2676],
		[4029, 2759],
		[3198, 2837],
	]);
});
