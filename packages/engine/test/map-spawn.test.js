// Synthetic pins for Map::AddSpawn (Spawn record) + Game::RandomEncounter (no table ->
// false), Map.cpp / Game.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { AreaMap } from "../src/core/Map.js";

test("AddSpawn: records name/pos/creatures", () => {
	const ctx = { spawns: [] };
	const sp = AreaMap.prototype.addSpawn.call(ctx, "Spawn Point 1", { x: 1, y: 2 }, ["c"]);
	// Map.cpp:2551 — `sp->Name = MakeVariable(Name)` drops every whitespace character, and the
	// field is the *only* name a spawn has (SPAWN-R25-F3 removed the dead `Name`/`Pos`/`Creatures`
	// aliases; Map.h:164 has a single `Name`).
	assert.equal(sp.name, "SpawnPoint1");
	assert.equal(sp.Name, undefined);
	assert.deepEqual({ x: sp.pos.x, y: sp.pos.y }, { x: 1, y: 2 });
	assert.deepEqual(sp.creatures, ["c"]);
	assert.equal(ctx.spawns.length, 1);
});

test("RandomEncounter: missing bntychnc table -> false", () => {
	const ctx = { services: { gameData: { loadTable: () => null } } };
	assert.equal(Game.prototype.randomEncounter.call(ctx, "AR0600"), false);
});
