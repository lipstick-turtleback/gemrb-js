// dexmod.2da against the real BG2 demo disc: the AC column pinned through
// the same ReadAbilityTable/GetDexterityBonus path the engine uses
// (ensureDexMods at boot, Interface.cpp:96). Skipped unless GRB_TEST_DATA=1.
// Run: GRB_TEST_DATA=1 npm test
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game", import.meta.url).pathname;
const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("disc dexmod.2da feeds the AC column exactly (Interface.cpp:3982–3994)", {
	skip,
}, async () => {
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { createTableLoader, DEX_AC_COLUMN, dexModTables, dexterityBonus, ensureDexMods } =
		await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	// Disc layout: 26 rows named "0".."25", 3 columns "R","M","A"
	// (reaction, missile, ac — Interface.cpp:3989), so the ReadAbilityTable
	// fix hack never fires (same disc law as strmod).
	const game = { tableLoader: createTableLoader(scheduler, TYPE_BY_EXT) };
	await ensureDexMods(game); // awaitable readiness (audit P11) — no sleeping
	const tables = game.dexMods;
	assert.ok(tables, "ensureDexMods resolved from the disc");
	assert.equal(tables.maximumAbility, 25); // Interface.cpp:1581 default
	assert.equal(tables.dexmod.length, 3 * 26, "3 columns × 26 rows materialized");
	assert.equal(DEX_AC_COLUMN, 2); // STAT_DEX_AC (Interface.h:213)

	// The full AC column, pinned from the disc (round-56 probe): low DEX
	// is a real AC penalty, 15→−1 … 18..20→−4 … 24/25→−6.
	const AC = (dex) => dexterityBonus(tables, DEX_AC_COLUMN, dex);
	assert.deepEqual(
		Array.from({ length: 26 }, (_, d) => AC(d)),
		[5, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -2, -3, -4, -4, -4, -5, -5, -5, -6, -6],
	);
	// GetDexterityBonus's clamp (Interface.cpp:3993): 30 reads row 25…
	assert.equal(AC(30), -6, "out-of-range DEX clamps to MaximumAbility");
	assert.equal(AC(-1), 5, "and to 0 below the table");
	// …while an out-of-range COLUMN returns the −9999 sentinel (:3983).
	assert.equal(dexterityBonus(tables, 3, 17), -9999, "column past 2 → sentinel");
	assert.equal(dexterityBonus(tables, -1, 17), -9999);

	// The other two columns ride along (R/M): dex 16 = +1/+1 reaction and
	// missile (unported readers, but the shape is proven here).
	assert.equal(dexterityBonus(tables, 0, 16), 1);
	assert.equal(dexterityBonus(tables, 1, 16), 1);

	// dexModTables is the pure shape function ensureDexMods wraps; prove it
	// on the same parsed table for a smaller row count (ReadAbilityTable
	// fix-hack-free path, Interface.cpp:140–162).
	const parsed = await game.tableLoader.load("dexmod"); // {load, peek} (dialog.js:132)
	const small = dexModTables(parsed, 20);
	assert.equal(small.dexmod.length, 3 * 21);
	assert.equal(small.dexmod[2 * 21 + 20], -4, "row 20 still −4 after a shorter materialize");
});
