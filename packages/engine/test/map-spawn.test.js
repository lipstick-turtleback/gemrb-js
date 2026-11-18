// Synthetic pins for Map::AddSpawn (Spawn record) + Game::RandomEncounter (no table ->
// false), Map.cpp / Game.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { AreaMap } from "../src/core/Map.js";

test("AddSpawn: records name/pos/creatures", () => {
	const ctx = { spawns: [] };
	const sp = AreaMap.prototype.addSpawn.call(ctx, "n", { x: 1, y: 2 }, ["c"]);
	assert.equal(sp.Name, "n");
	assert.deepEqual(sp.Pos, { x: 1, y: 2 });
	assert.deepEqual(sp.Creatures, ["c"]);
	assert.equal(ctx.spawns.length, 1);
});

test("RandomEncounter: missing bntychnc table -> false", () => {
	const ctx = { services: { gameData: { loadTable: () => null } } };
	assert.equal(Game.prototype.randomEncounter.call(ctx, "AR0600"), false);
});
