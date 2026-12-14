// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-spawns.md — the record shape the page opens with. The
// runtime half (trigger gates, chance roll, budget, re-arm) is already pinned by
// packages/engine/test/spawn.test.js; what no test pins is the normalization applied when an
// ARE `SPAC` record becomes a `Spawn` (AREImporter.cpp:996–1036 → Map.cpp:2548–2557 →
// Map.h:164–179) and the empty-list guard, which is a port guard where upstream indexes
// `size()-1` on an empty vector (Map.cpp:2897).
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { SPF, Spawn } from "../../../packages/engine/src/core/Spawn.js";

const record = (over = {}) => ({
	name: "nest",
	pos: { x: 168, y: 102 },
	creatures: ["rat", "wolf"],
	difficulty: 0,
	frequency: 0,
	method: 0,
	maximum: 4,
	enabled: 1,
	appearance: 0xffffff, // every hour, so the schedule gate never answers this test
	dayChance: 100,
	nightChance: 100,
	...over,
});

test("SPF is Map.h:50–53: NOSPAWN 1, ONCE 2, WAIT 4, BGT 8", () => {
	assert.deepEqual({ ...SPF }, { NOSPAWN: 1, ONCE: 2, WAIT: 4, BGT: 8 });
	// The gate asks for both bits at once, so the composite is 5, not either bit.
	assert.equal(SPF.NOSPAWN | SPF.WAIT, 5);
});

test("a zero frequency becomes 1 and BGT difficulty divides by 100 with C truncation", () => {
	assert.equal(new Spawn(record({ frequency: 0 })).frequency, 1, "upstream avoids a /0 later");
	assert.equal(new Spawn(record({ frequency: 3 })).frequency, 3);
	// ieWord /= 100 truncates: 199 → 1, and the flag is what turns it on.
	assert.equal(new Spawn(record({ difficulty: 199, method: SPF.BGT })).difficulty, 1);
	assert.equal(new Spawn(record({ difficulty: 199, method: 0 })).difficulty, 199);
	assert.equal(new Spawn(record({ difficulty: 100, method: SPF.BGT })).difficulty, 1);
	assert.equal(new Spawn(record({ difficulty: 99, method: SPF.BGT })).difficulty, 0);
});

test("the spawn name loses whitespace after the 32-character cut, as MakeVariable does", () => {
	// ieVariable is 32 bytes and MakeVariable consumes one source character per slot
	// (ie_types.h:198–211), so the cut happens first and the spaces inside it vanish after.
	const long = "A Very  Long Spawn Name With Spaces And Padding";
	assert.equal(long.length, 47);
	const spawn = new Spawn(record({ name: long }));
	assert.equal(long.slice(0, 32), "A Very  Long Spawn Name With Spa", "the source cut");
	assert.equal(spawn.name, "AVeryLongSpawnNameWithSpa", "…then the whitespace goes");
	assert.equal(spawn.name.length, 25, "32 source characters minus 7 spaces");
	// Stripping first would have kept characters 33+ of the original string.
	assert.notEqual(spawn.name, long.replace(/\s/gu, "").slice(0, 32));
	// Comparison is the ieVariable one (case-insensitive): the page's GetSpawn law.
	assert.equal(new Spawn(record({ name: "Old Nest" })).name, "OldNest");
});

test("a fresh spawn starts at tick 0, copies its list and owns its position", () => {
	const creatures = ["rat", "wolf"];
	const spawn = new Spawn(record({ creatures, nextSpawn: 999 }));
	assert.equal(spawn.nextSpawn, 0, "Map.h's NextSpawn default, not the caller's field");
	assert.notEqual(spawn.creatures, creatures, "the vector is moved, not aliased");
	assert.deepEqual(spawn.creatures, ["rat", "wolf"]);
	spawn.creatures.push("bear");
	assert.deepEqual(creatures, ["rat", "wolf"], "mutating the copy leaves the source alone");
	assert.deepEqual([spawn.pos.x, spawn.pos.y], [168, 102]);
	spawn.pos.x = 1;
	assert.equal(record().pos.x, 168);
});

test("an empty creature list files nothing instead of indexing size()-1 (port guard)", () => {
	const spawn = new Spawn(record({ creatures: [], method: 0, enabled: 1, maximum: 4 }));
	const map = new AreaMap("ar0602", null, {
		areaEntities: { spawns: [record({ creatures: [] })] },
	});
	const game = new Game();
	game.gameTime = game.time.hour_size * 12;
	game.services.rand = () => 0; // the list roll would be RAND(0, -1) upstream
	assert.equal(map.spawns[0].creatures.length, 0);
	map.triggerSpawn(map.spawns[0], game); // must not throw and must not place anything
	assert.equal(map.actors.length, 0);
	// The disable branch still runs: NOSPAWN is clear, so the point retires itself.
	assert.equal(map.spawns[0].enabled, 0);
	assert.equal(spawn.enabled, 1, "the record passed in is not the mounted copy");
});
