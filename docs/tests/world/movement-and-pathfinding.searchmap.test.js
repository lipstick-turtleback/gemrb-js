// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/movement-and-pathfinding.md §7 "Line of sight" — where a
// SIDEWALL cell comes from, and the demo census the page used to call unverified.
//   AREImporter.cpp:59–77    PathFinderCosts::Passable[16], the *fallback*: id 0 NO_SEE,
//                            id 8 IMPASSABLE, id 10 SIDEWALL, id 14 PASSABLE|TRAVEL.
//   AREImporter.cpp:88–111   the ctor loads `terrain.2da` and overwrites Passable[i] for
//                            every non-`*` cell — so the shipped table, not the array, is
//                            the law a real run follows.
//   gemrb/unhardcoded/bg2/terrain.2da  `PASSABLE 8 1 1 1 1 1 1 1 0 1 8 1 0 8 3 1` — id 0
//                            is 8 (SIDEWALL), and bg2ee's copy is identical; neither
//                            install ships a terrain.2da in its KEY, so this one governs.
//   AREImporter.cpp:206–250  the SR bitmap → cell map: `smval` is a nibble, asserted
//                            `(smval & 0xf0) == 0`, and `r = Passable[smval]`.
// Port side: core/Searchmap.js — DEFAULT_TERRAIN_FLAGS, readPathFinderCosts, parseSearchmap
// (AreaView.js:556–562 composes an area's searchmap through readPathFinderCosts). The demo
// half reads _blobs_/bg2-demo/game, so it runs only with GRB_TEST_DATA=1.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import {
	DEFAULT_PATH_COSTS,
	DEFAULT_TERRAIN_FLAGS,
	PATH_MAP_FLAGS,
	parseSearchmap,
	readPathFinderCosts,
} from "../../../packages/engine/src/core/Searchmap.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { UNHARDCODED_BG2 } from "../../../packages/engine/src/data/unhardcoded/bg2.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

/** The oracle's own row: terrain id 0 is SIDEWALL, not the fallback array's NO_SEE. */
const SHIPPED = [8, 1, 1, 1, 1, 1, 1, 1, 0, 1, 8, 1, 0, 8, 3, 1];

/** `loadTable("terrain", true)` over a vendored unhardcoded source. */
const loaderFor = (data) => (ref, silent) => {
	assert.equal(ref, "terrain", "PathFinderCosts asks for terrain.2da only (AREImporter.cpp:90)");
	assert.equal(silent, true);
	const text = data[`${ref}.2da`];
	return text ? new Table(text, ref) : null;
};

test("with no terrain.2da the fallback array holds; the shipped table moves id 0 to SIDEWALL", () => {
	// AREImporter.cpp:59–77 verbatim: 0 = NO_SEE (4), 8 = IMPASSABLE (0), 10 = SIDEWALL (8).
	assert.deepEqual([...DEFAULT_TERRAIN_FLAGS], [4, 1, 1, 1, 1, 1, 1, 1, 0, 1, 8, 0, 0, 0, 3, 1]);
	const bare = readPathFinderCosts(null);
	assert.deepEqual(bare.passable, [...DEFAULT_TERRAIN_FLAGS], "a missing table changes nothing");
	assert.deepEqual(
		[bare.normalCost, bare.additionalCost],
		[DEFAULT_PATH_COSTS.normalCost, DEFAULT_PATH_COSTS.additionalCost],
	);

	// AREImporter.cpp:96–103 — every non-`*` cell overwrites the fallback entry.
	for (const data of [UNHARDCODED_BG2, UNHARDCODED_BG2EE]) {
		const costs = readPathFinderCosts(loaderFor(data));
		assert.deepEqual(costs.passable, SHIPPED, "unhardcoded terrain.2da, both BG2 flavours");
		assert.deepEqual([costs.normalCost, costs.additionalCost], [10, 4], "COST 10 4 (:105–110)");
	}
	// The three nibbles that become SIDEWALL in a real run: 0, 10 and 13.
	assert.deepEqual(
		SHIPPED.map((flag, id) => [id, flag]).filter(([, f]) => f === PATH_MAP_FLAGS.SIDEWALL),
		[
			[0, 8],
			[10, 8],
			[13, 8],
		],
	);
});

test("the demo's AR0601SR: 8,669 SIDEWALL cells, not zero (the fallback array's answer)", async (t) => {
	const root = fileURLToPath(new URL("../../../_blobs_/bg2-demo/game/", import.meta.url));
	if (process.env.GRB_TEST_DATA !== "1" || !existsSync(root)) {
		t.skip("set GRB_TEST_DATA=1 with _blobs_/bg2-demo/game for the classic BG2 demo");
		return;
	}
	const fs = new NodeFilesystem(root);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file);
	await file.close();
	const entry = [...key.resources.values()].find((e) => e.resRef.toUpperCase() === "AR0601SR");
	assert.ok(entry, "the demo ships AR0601SR.BMP");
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

	// The raw census: 160 × 160 nibbles, none of them 10.
	const shipped = readPathFinderCosts(loaderFor(UNHARDCODED_BG2));
	const map = parseSearchmap({ name: "AR0601SR", bytes }, { terrainTable: shipped.passable });
	const counts = new Map();
	for (const flag of map.flags) counts.set(flag, (counts.get(flag) ?? 0) + 1);
	assert.equal(map.flags.length, 160 * 160);
	assert.deepEqual(
		[...counts.entries()].sort((a, b) => a[0] - b[0]),
		[
			[PATH_MAP_FLAGS.IMPASSABLE, 14049], // 14,049 cells of nibble 8
			[PATH_MAP_FLAGS.PASSABLE, 2882], // 2,882 cells of nibble 9
			[PATH_MAP_FLAGS.SIDEWALL, 8669], // 8,669 cells of nibble 0 — SIDEWALL, not NO_SEE
		],
	);
	// The same bytes under the fallback array: no SIDEWALL at all. That is where the page's
	// old "the demo's AR0601 ships none" came from, and why it was wrong.
	const fallback = parseSearchmap({ name: "AR0601SR", bytes });
	assert.equal(
		fallback.flags.filter((f) => f === PATH_MAP_FLAGS.SIDEWALL).length,
		0,
		"only the fallback array reads nibble 0 as NO_SEE",
	);
});
