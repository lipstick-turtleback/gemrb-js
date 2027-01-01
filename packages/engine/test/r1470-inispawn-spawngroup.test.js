// SPDX-License-Identifier: GPL-2.0-or-later
// IniSpawn's spawn scheduling (core/IniSpawn.cpp:787–815 SpawnGroup,
// :152–208 SelectSpawnPoint, core/Core.cpp:255–262 Schedule). IniSpawn is the
// spawn.ini pipeline behind area respawns and had no behavioural pin at all.
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { defaultTimeStruct } from "../src/core/Core.js";
import { CF, IniSpawn, SpawnEntry } from "../src/core/IniSpawn.js";

function makeSpawn(services = {}) {
	const spawned = [];
	const points = [];
	const spawn = new IniSpawn({ isVisible: () => true }, "AR0602", {
		game: { gameTime: 0 },
		...services,
	});
	// IniSpawn.cpp:810 calls the object's own SpawnCreature — a method, not a service seam
	spawn.spawnCreature = (critter) => spawned.push(critter);
	spawn.selectSpawnPoint = (critter) => points.push(critter);
	return { spawn, spawned, points };
}

function critter({ count = 1, flags = 0, timeOfDay = 0xffffffff } = {}) {
	return {
		CreFile: "TESTCRE",
		SpawnCount: count,
		Flags: flags,
		TimeOfDay: timeOfDay,
		SpawnPoint: new Point(0, 0),
		Orientation: -1,
		Orientation2: -1,
	};
}

test("SpawnGroup spawns SpawnCount creatures at one point and re-arms lastSpawndate (IniSpawn.cpp:787–815)", () => {
	const { spawn, spawned, points } = makeSpawn();
	spawn.game.gameTime = 500;
	const event = new SpawnEntry();
	const c = critter({ count: 3, flags: CF.HOLD_POINT });
	event.critters.push(c);
	spawn.spawnGroup(event);
	assert.equal(spawned.length, 3, "one creature per SpawnCount");
	assert.equal(points.length, 1, "CF_HOLD_POINT selects the point once (:807–810)");
	assert.equal(event.lastSpawndate, 500, "the entry remembers this spawn gameTime");

	const free = new SpawnEntry();
	free.critters.push(critter({ count: 2 }));
	spawn.game.gameTime = 600;
	spawn.spawnGroup(free);
	assert.equal(spawned.length, 5);
	assert.equal(points.length, 3, "without CF_HOLD_POINT every creature re-selects");
});

test("the interval gate needs lastSpawndate + interval < gameTime (IniSpawn.cpp:793–799)", () => {
	const { spawn, spawned } = makeSpawn();
	spawn.game.gameTime = 100;
	const event = new SpawnEntry();
	event.interval = 20;
	event.lastSpawndate = 90;
	event.critters.push(critter());
	spawn.spawnGroup(event);
	assert.equal(spawned.length, 0, "90 + 20 >= 100 → still on cooldown");
	assert.equal(event.lastSpawndate, 90, "a gated group does not touch the date");

	event.interval = 5;
	spawn.spawnGroup(event);
	assert.equal(spawned.length, 1, "90 + 5 < 100 → spawns");
	assert.equal(event.lastSpawndate, 100);
});

test("gameTime 0 never trips the interval gate (IniSpawn.cpp:794–796)", () => {
	const { spawn, spawned } = makeSpawn();
	spawn.game.gameTime = 0;
	const event = new SpawnEntry();
	event.interval = 1000;
	event.lastSpawndate = 0;
	event.critters.push(critter());
	spawn.spawnGroup(event);
	assert.equal(spawned.length, 1, "the first area spawns even at time 0");
});

test("the TimeOfDay mask gates each critter (Core.cpp:255–262 Schedule)", () => {
	const timeStruct = defaultTimeStruct();
	const { spawn, spawned } = makeSpawn({ timeStruct });
	// Schedule reads event.lastSpawndate, not the current gameTime (:802): the mask
	// asks "did the last spawn fall in one of the allowed hours?".
	const noon = 12 * timeStruct.hour_size + Math.trunc(timeStruct.hour_size / 2);
	spawn.game.gameTime = noon + 1;
	const noonBit = 1 << 12;

	const off = new SpawnEntry();
	off.lastSpawndate = noon;
	off.critters.push(critter({ timeOfDay: 0 }));
	spawn.spawnGroup(off);
	assert.equal(spawned.length, 0, "no bits set → the group never spawns");

	const other = new SpawnEntry();
	other.lastSpawndate = noon;
	other.critters.push(critter({ timeOfDay: 1 << 3 }));
	spawn.spawnGroup(other);
	assert.equal(spawned.length, 0, "a different hour's bit does not match");

	const match = new SpawnEntry();
	match.lastSpawndate = noon;
	match.critters.push(critter({ timeOfDay: noonBit }));
	spawn.spawnGroup(match);
	assert.equal(spawned.length, 1, "the matching hour bit spawns");
});

test("SelectSpawnPoint modes: 'e' keeps the stored point, 's' takes the first, 'i' uses the variable (IniSpawn.cpp:152–208)", () => {
	const { spawn } = makeSpawn({ checkVariable: () => 2 });
	spawn.map = { isVisible: () => true };

	const stored = {
		SpawnMode: "e".charCodeAt(0),
		SpawnPointsDef: "[10.20]",
		SpawnPoint: new Point(5, 6),
		SaveSelectedPoint: "",
		SaveSelectedFacing: "",
	};
	IniSpawn.prototype.selectSpawnPoint.call(spawn, stored);
	assert.deepEqual(stored.SpawnPoint, new Point(5, 6), "'e' returns before the point list");

	const single = {
		SpawnMode: "s".charCodeAt(0),
		SpawnPointsDef: "[10.20],[30.40]",
		Flags: 0,
		SpawnPoint: new Point(0, 0),
		Orientation: -1,
		Orientation2: 7,
		SaveSelectedPoint: "",
		SaveSelectedFacing: "",
	};
	IniSpawn.prototype.selectSpawnPoint.call(spawn, single);
	assert.deepEqual(single.SpawnPoint, new Point(10, 20), "'s' takes the first point");
	assert.equal(single.Orientation, 7, "an unset orientation falls back to Orientation2");

	const indexed = {
		SpawnMode: "i".charCodeAt(0),
		SpawnPointsDef: "[10.20],[30.40],[50.60]",
		Flags: 0,
		PointSelectVar: "Spot",
		PointSelectContext: "GLOBAL",
		SpawnPoint: new Point(0, 0),
		Orientation: -1,
		Orientation2: -1,
		SaveSelectedPoint: "",
		SaveSelectedFacing: "",
	};
	IniSpawn.prototype.selectSpawnPoint.call(spawn, indexed);
	assert.deepEqual(indexed.SpawnPoint, new Point(50, 60), "var % count picks the third point");
	assert.ok(indexed.Orientation >= 0 && indexed.Orientation <= 15, "a random facing in range");
});
