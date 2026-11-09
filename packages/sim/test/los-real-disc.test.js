// The LOS census against the real BG2 demo disc: AREImporter's SR.bmp
// nibble→flag table (AREImporter.cpp:59–77: 0→NO_SEE, 1–7 PASSABLE,
// 8/11/12/13 IMPASSABLE, 9/14/15 PASSABLE-family, 10 SIDEWALL; terrain.2da
// absent from the demo so the defaults hold) pins what the demo data can
// ever do to IsVisibleLOS (Map.cpp:2314–2317). AR0601 — the area the viewer
// walk-sim runs — ships only terrain nibbles 0/1/8: {NO_SEE, PASSABLE,
// IMPASSABLE}, zero SIDEWALL cells, so the AttackCore LOS leg (GSUtils.cpp:
// 1585) is inert on this area — exactly as in GemRB on the same bytes. The
// blocking law itself is proven by the synthetic suite (los.test.js).
// Skipped unless GRB_TEST_DATA=1. Run: GRB_TEST_DATA=1 npm test
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game", import.meta.url).pathname;
const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("AR0601 searchmap census: SIDEWALL-free demo terrain keeps IsVisibleLOS inert", {
	skip,
}, async () => {
	const { composeAreaView, createGameSources, PATH_MAP_FLAGS } = await import("@grb/core");
	const { isVisibleLOS } = await import("@grb/sim");
	const { Searchmap } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const logger = { message: () => {}, error: () => {}, warn: () => {} };
	const view = await composeAreaView({ scheduler, name: "AR0601", logger });
	assert.ok(view.searchmap, "AR0601 ships an SR.bmp searchmap");

	const hist = {};
	for (const v of view.searchmap.flags) hist[v] = (hist[v] || 0) + 1;
	const { PASSABLE, IMPASSABLE, NO_SEE, SIDEWALL } = PATH_MAP_FLAGS;
	// Exact histogram, not merely "no SIDEWALL": the demo's outdoor SR data
	// uses only the impassable (14049), passable (2882) and NO_SEE (8669)
	// nibble classes.
	assert.deepEqual(hist, { [IMPASSABLE]: 14049, [PASSABLE]: 2882, [NO_SEE]: 8669 });
	assert.equal(hist[SIDEWALL], undefined, "no SIDEWALL cells on this area");

	// Consequence: between any two cells of this map the ray finds no LOS
	// blocker — including straight lines over NO_SEE and impassable ground
	// (the Map.cpp:2313 comment law, "IMPASSABLE doesn't obstruct LOS").
	const sm = new Searchmap(view.searchmap);
	assert.equal(isVisibleLOS(sm, { x: 8, y: 8 }, { x: 2552, y: 1912 }), true);
});
