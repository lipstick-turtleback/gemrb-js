// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/containers.md §"Random treasure" — the sentence that used to read
// "AR0602: 42 containers, 0 piles (disc census)" with nothing behind it. Measured, not quoted:
// AR0602 is the classic demo's starting area, and the count is a property of the shipped record.
//   AREImporter.cpp:703–800  GetContainer — one container per ARE record, flags read verbatim
//                            (CONT_DISABLED 32|128, Container.h:24); nothing creates a pile at
//                            load, so a shipped area with zero pile records has zero piles.
//   Map.cpp / Map.h `GetPile` is the runtime heap (dropped loot), never an ARE record —
//                            hence "piles" here means CONT_* records carrying the pile bit.
// The install is `_blobs_/bg2-demo/game` (README "Test data locations"), so the file skips
// without GRB_TEST_DATA=1.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import {
	parseAre,
	parseAreEntities,
} from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const BG2 = { hasFeature: () => false };
const DEMO = fileURLToPath(new URL("../../../_blobs_/bg2-demo/game/", import.meta.url));

test("the demo's AR0602 ships 42 container records and no pile", async (t) => {
	if (process.env.GRB_TEST_DATA !== "1" || !existsSync(DEMO)) {
		t.skip("set GRB_TEST_DATA=1 with _blobs_/bg2-demo/game");
		return;
	}
	const fs = new NodeFilesystem(DEMO);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file);
	await file.close();
	const entry = [...key.resources.values()].find(
		(e) => e.resRef.toUpperCase() === "AR0602" && e.type === 0x03f2,
	);
	assert.ok(entry, "the demo ships AR0602.ARE");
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
	const are = parseAre({ name: "AR0602", bytes }, BG2);
	const entities = parseAreEntities(bytes, are, BG2);
	const containers = entities.containers ?? [];
	assert.equal(containers.length, 42, "42 container records");
	// A pile is a container record that carries the pile bit; the shipped area has none, and the
	// engine adds heaps at runtime (Map::GetPile), never into an ARE.
	const piles = containers.filter((c) => (c.flags ?? 0) & 0x40);
	assert.equal(piles.length, 0, "no shipped pile-record");
	// Every container is openable or locked — none is shipped broken apart (CONT_DISABLED).
	assert.equal(
		containers.filter((c) => ((c.flags ?? 0) & 32) !== 0 && ((c.flags ?? 0) & 128) !== 0).length,
		0,
		"no CONT_DISABLED record in the opening area",
	);
});
