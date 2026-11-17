// The weapon-range law against the real BG2 demo disc: loadWeapon must
// carry the ITM extended-header Range column (u16 @0x0e) so
// getWeaponRange (Actor.cpp:7670–7672) computes header Range + 1. Pinned
// on the AR0702 street CREs the boot already exercises: BRELM the guard
// wields the longsword SW1H01 (melee header Range 1 ⇒ 2 ft reach), GERETH
// a quarterstaff STAF01 (Range 2 ⇒ 3 ft), STEALGRD a spear SPER01 (Range
// 2 ⇒ 3 ft) and the AMWYVERN's natural attack WYVERN1 (Range 1 ⇒ 2 ft).
// Skipped unless GRB_TEST_DATA=1. Run: GRB_TEST_DATA=1 npm test
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game", import.meta.url).pathname;
const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("AR0702 weapons boot with their ITM header Range; getWeaponRange = Range+1", {
	skip,
}, async () => {
	const { createGameSources } = await import("@grb/core");
	const { Game, bootArea, buildScriptRegistry, getWeaponRange } = await import("@grb/sim");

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

	const of = (cre) => map.actors.find((a) => a.creResRef === cre);
	// The raw header column (Inventory.cpp:1515 copies header->Range into
	// WeaponInfo.range after the +1; here loadWeapon stores the raw byte).
	assert.equal(of("BRELM")?.weapon?.range, 1, "SW1H01 longsword melee header");
	assert.equal(of("GERETH")?.weapon?.range, 2, "STAF01 quarterstaff");
	assert.equal(of("STEALGRD")?.weapon?.range, 2, "SPER01 spear");
	assert.equal(of("AMWYVERN")?.weapon?.range, 1, "WYVERN1 natural attack");
	// GetWeaponRange: +1 (so a bare 0-Range fist ITM reaches 1 ft), then
	// min() with GetVisualRange — the import seeds 28 (CREImporter.cpp:827)
	// and the sim's stat-table default is 28, so the min never binds here.
	assert.equal(getWeaponRange(of("BRELM")), 2);
	assert.equal(getWeaponRange(of("GERETH")), 3);
	assert.equal(getWeaponRange(of("STEALGRD")), 3);
	assert.equal(getWeaponRange(of("AMWYVERN")), 2);
	assert.equal(getWeaponRange({}), 1, "modelled bare hands (fist ITM Range 0)");
});
