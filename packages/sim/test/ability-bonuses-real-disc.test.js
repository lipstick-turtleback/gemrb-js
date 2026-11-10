// ability-bonuses.js against the real BG2 demo disc: strmod.2da and
// strmodex.2da rows pinned through the real ReadAbilityTable/GetStrengthBonus
// path. Skipped unless GRB_TEST_DATA=1. Run: GRB_TEST_DATA=1 npm test
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game", import.meta.url).pathname;
const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("disc strmod/strmodex feed the TO_HIT column exactly (Interface.cpp:3955–3970)", {
	skip,
}, async () => {
	const { createGameSources, parse2da, TYPE_BY_EXT } = await import("@grb/core");
	const { createTableLoader, ensureStrMods, STR_DAMAGE, strengthBonus, STR_TO_HIT } = await import(
		"@grb/sim"
	);

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const load = async (name) =>
		parse2da(new TextDecoder().decode(await scheduler.getBytes(name, TYPE_BY_EXT["2da"])), name);

	// Disc layout: 26 rows named "0".."25" (4 columns) and 101 rows
	// "00".."100" (4 columns) — so the ReadAbilityTable fix hack (row-0
	// name ≠ "0") never fires on BG2.
	const strmod = await load("strmod");
	const strmodex = await load("strmodex");
	assert.equal(strmod.rowNames[0], "0");
	assert.equal(strmod.rowNames.length, 26);
	assert.equal(strmodex.rowNames.length, 101);

	// The same tables the running engine builds via ensureStrMods + the
	// real tableLoader (area-boot.js calls it at boot):
	const game = { tableLoader: createTableLoader(scheduler, TYPE_BY_EXT) };
	await ensureStrMods(game); // awaitable readiness (audit P11) — no sleeping
	const tables = game.strMods;
	assert.ok(tables, "ensureStrMods resolved from the disc");
	assert.equal(tables.maximumAbility, 25); // Interface.cpp:1581 default

	// strmod.2da TO_HIT column, pinned from the disc: STR 18→+1, 19→+3;
	// strmodex.2da TO_HIT: ex 50→+0, ex 100→+2 (18/50 = 1, 18/100 = 3).
	assert.equal(strengthBonus(tables, STR_TO_HIT, 18, 0), 1);
	assert.equal(strengthBonus(tables, STR_TO_HIT, 19, 0), 3);
	assert.equal(strengthBonus(tables, STR_TO_HIT, 18, 50), 1, "18/50 adds strmodex row 50 (+0)");
	assert.equal(strengthBonus(tables, STR_TO_HIT, 18, 100), 3, "18/100 adds strmodex row 100 (+2)");
	assert.equal(strengthBonus(tables, STR_TO_HIT, 20, 0), 3, "STR 20 shares the +3 row with 19");
	assert.equal(strengthBonus(tables, STR_TO_HIT, 18, 101), 3, "ex clamped to 100");
	// DAMAGE column (col 1) — the row Actor::WeaponDamageBonus reads
	// (Actor.cpp:7686). Disc rows: 18→2, 19→7; strmodex 50→1, 100→4.
	assert.equal(strengthBonus(tables, STR_DAMAGE, 18, 0), 2);
	assert.equal(strengthBonus(tables, STR_DAMAGE, 19, 0), 7);
	assert.equal(
		strengthBonus(tables, STR_DAMAGE, 18, 50),
		3,
		"18/50 adds strmodex DAMAGE row 50 (+1)",
	);
	assert.equal(
		strengthBonus(tables, STR_DAMAGE, 18, 100),
		6,
		"18/100 adds strmodex DAMAGE row 100 (+4)",
	);
});

test("bootArea seeds game.strMods and the ITM header flags onto booted weapons", {
	skip,
}, async () => {
	// The combat gate reads weapon.rechargeFlags straight off the extended
	// header (Item.h:55/58); loadWeapon must carry it and boot must resolve
	// the tables (ensureStrMods, Interface.cpp:99/104).
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources } = await import("@grb/core");
	const { Game, bootArea, buildScriptRegistry } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const game = new Game({
		scheduler,
		rng: () => 0.5,
		scriptRegistry: buildScriptRegistry(),
		log: () => {},
	});
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0702", log: () => {} });

	assert.equal(game.strMods?.maximumAbility, 25);
	assert.equal(game.strMods?.strmod.length, 4 * 26, "4 columns × 26 rows materialized");

	// AR0702 street: the Baby Wyvern's natural-attack header itself carries
	// IE_ITEM_USESTRENGTH (flags=1), GERETH the same, and the guards BRELM
	// and STEALGRD carry USESTRENGTH|BREAKABLE (1|2 — flags=3, Item.h:56):
	// only bit 1 qualifies the wielder for the STR row.
	const flagOf = (cre) => map.actors.find((a) => a.creResRef === cre)?.weapon?.rechargeFlags;
	assert.equal(flagOf("AMWYVERN"), 1, "wyvern claw header USESTRENGTH lost");
	assert.equal(flagOf("GERETH"), 1);
	assert.equal(flagOf("BRELM"), 3, "breakable sword: USESTRENGTH|BREAKABLE");
	assert.equal(flagOf("STEALGRD"), 3);
});
