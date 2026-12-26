// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-spawns.md §"Record layout" — the 0xc8 spawn-point stride and
// the demo's AR0602 records, field by field.
//   AREImporter.cpp:1041–1178  the spawn record: name(32), pos, MAX_RESCOUNT resrefs, count,
//                              difficulty, frequency, method, duration, the two walk ranges,
//                              maximum, enabled, appearance, day/night chance.
//   Map.cpp:2967,2989          `frequency` is used as a divisor, so the reader clamps 0 → 1.
// The install is `_blobs_/bg2-demo/game`, so the file skips without GRB_TEST_DATA=1.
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

async function spawnsOf(resref) {
	const fs = new NodeFilesystem(DEMO);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file);
	await file.close();
	const entry = [...key.resources.values()].find(
		(e) => e.resRef.toUpperCase() === resref && e.type === 0x03f2,
	);
	assert.ok(entry, `${resref}.ARE is in the demo`);
	const { bifIndex } = splitLocator(entry.locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), {
		lazy: true,
		compression: nodeCompression,
	});
	try {
		const bytes = await archive.getEntry(entry.locator);
		const are = parseAre({ name: resref, bytes }, BG2);
		return parseAreEntities(bytes, are, BG2).spawns ?? [];
	} finally {
		await archive.close();
	}
}

test("AR0602's 13 spawn points decode at the 0xc8 stride with their shipped fields", async (t) => {
	if (process.env.GRB_TEST_DATA !== "1" || !existsSync(DEMO)) {
		t.skip("set GRB_TEST_DATA=1 with _blobs_/bg2-demo/game");
		return;
	}
	const spawns = await spawnsOf("AR0602");
	assert.equal(spawns.length, 13, "13 spawn-point records");
	// A wrong stride desynchronises every field, so these literals are the stride's witness.
	assert.deepEqual(
		spawns
			.slice(0, 6)
			.map((s) => [
				s.creatures.length,
				s.difficulty,
				s.frequency,
				s.maximum,
				s.enabled,
				s.dayChance,
				s.nightChance,
				s.randomWalkDistance,
			]),
		[
			[4, 2, 6, 2, 1, 50, 50, 1000],
			[2, 2, 6, 1, 1, 100, 100, 1000],
			[2, 2, 6, 2, 1, 100, 100, 1000],
			[2, 2, 6, 2, 1, 100, 100, 1000],
			[1, 2, 6, 1, 1, 100, 100, 1000],
			[1, 2, 6, 1, 1, 100, 100, 1000],
		],
	);
	// `frequency` is a divisor, so zero is clamped to one at read time (Map.cpp:2967,2989).
	assert.ok(
		spawns.every((s) => s.frequency >= 1),
		"no decoded spawn point carries a zero frequency",
	);
});

test("AR0700 ships no spawn point at all — the pair the page quotes", async (t) => {
	if (process.env.GRB_TEST_DATA !== "1" || !existsSync(DEMO)) {
		t.skip("set GRB_TEST_DATA=1 with _blobs_/bg2-demo/game");
		return;
	}
	assert.equal((await spawnsOf("AR0700")).length, 0);
});
