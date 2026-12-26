// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the Map batch verified r1224: GetProjectileCount (:891–895),
// GetEntrance (:2566–2574 + Map.h:505 index overload — case-insensitive names,
// bug fix), GetEntranceCount (Map.h:506), GetSpawn (:3121–3129), GetSpawnCount
// (Map.h:587), RandomWalk (:2696–2699), Dump (:2640–2669).

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { AreaMap } from "../src/core/Map.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

function mkMap(services = {}) {
	return new AreaMap("AR0601", null, services);
}

test("getProjectileCount resets the iterator to begin and returns the count (:891–895)", () => {
	const map = mkMap();
	map.projectiles = [{}, {}, {}];
	const iter = { value: 2 };
	assert.equal(map.getProjectileCount(iter), 3);
	assert.equal(iter.value, 0, ":893 iter = begin");
	const idx = { index: 5 };
	assert.equal(map.getProjectileCount(idx), 3);
	assert.equal(idx.index, 0);
});

test("getEntrance: index overload, case-insensitive name scan (:2566–2574, Map.h:505)", () => {
	const map = mkMap();
	const ent = { name: "exit0602", pos: new Point(300, 400), face: 12 };
	map.entrances = [ent];
	assert.equal(map.getEntrance("Exit0602"), ent, "ieVariable == is case-insensitive");
	assert.equal(map.getEntrance(0), ent, "index overload (:505)");
	assert.equal(map.getEntrance("nope"), null, ":2573 nullptr");
	assert.equal(map.getEntranceCount(), 1, "Map.h:506");
});

test("getSpawn/getSpawnCount: case-insensitive name scan (:3121–3129, Map.h:587)", () => {
	const map = mkMap({ spawns: [{ name: "Spawn01", pos: new Point(50, 60) }] });
	assert.equal(map.getSpawn("spawn01").name, "Spawn01");
	assert.equal(map.getSpawn("other"), null);
	assert.equal(map.getSpawnCount(), 1);
});

test("randomWalk delegates the random-walk law; zero speed refuses (:2696–2699, PathFinder.cpp:169–210)", () => {
	const tileProps = { size: { w: 40, h: 40 }, querySearchMap: () => 1 }; // PASSABLE everywhere
	const map = mkMap({ stepTime: 1 });
	map.tileProps = tileProps;
	map.getStepTime = () => 1;
	const caller = { getSpeed: () => 9, circleSize: 2 };
	const outStep = {};
	assert.equal(map.randomWalk(new Point(100, 100), 2, 5, caller, outStep), true);
	assert.ok(outStep.point, "outStep filled (:201)");
	assert.ok(Number.isInteger(outStep.orient), "orient from GetOrient (:202)");
	// walked at least one step away from source
	assert.ok(outStep.point.x !== 100 || outStep.point.y !== 100);

	// zero-speed caller: upstream returns false (:170)
	assert.equal(map.randomWalk(new Point(100, 100), 2, 5, { getSpeed: () => 0 }, {}), false);
	assert.equal(
		map.randomWalk(new Point(100, 100), 2, 5, null, {}),
		false,
		"caller ? speed : 0 (:2698)",
	);

	// backed into a corner: nothing passable ahead → give up after RAND_DEGREES_OF_FREEDOM
	const blockedProps = { size: { w: 40, h: 40 }, querySearchMap: () => 0 }; // IMPASSABLE everywhere
	const trapped = mkMap({ stepTime: 1 });
	trapped.tileProps = blockedProps;
	trapped.getStepTime = () => 1;
	assert.equal(trapped.randomWalk(new Point(100, 100), 2, 5, caller, {}), false);
});

test("dump: scripts, flags, rest availability, projectiles, live actors (:2640–2669)", () => {
	const game = {
		canPartyRest: (checks) => (checks === 1 ? true : false),
		masterArea: () => false,
		services: {},
	};
	const map = mkMap({ game, AreaType: AREA_TYPE.OUTDOOR | AREA_TYPE.DAYNIGHT | AREA_TYPE.CITY });
	map.Scripts = [{ getName: () => "sc1" }, null, null, null, null];
	map.projectiles = [1, 2];
	map.actors = [
		{
			validTarget: () => true,
			getName: () => "PC1",
			getGlobalID: () => 12,
			getScriptName: () => "pcscript",
			Pos: new Point(55, 66),
		},
		{
			validTarget: () => false, // dead / unscheduled — skipped (:2662)
			getName: () => "DEAD",
			getGlobalID: () => 13,
			getScriptName: () => "dead",
			Pos: new Point(0, 0),
		},
	];
	const out = map.dump(true);
	assert.match(out, /^Debugdump of Area AR0601:\nScripts:/);
	assert.match(out, /Scripts: sc1 <none> <none> <none> <none>\n/);
	assert.match(out, /OutDoor: Yes/);
	assert.match(out, /Day\/Night: Yes/);
	assert.match(out, /Extended night: No/);
	assert.match(out, /Weather: No/);
	assert.match(out, /Area Type: 8/, "city mask (:2655)");
	assert.match(out, /Can rest: Yes/, ":2656 RestChecks::Area");
	assert.match(out, /Projectile count: 2/);
	assert.match(out, /Actor: PC1 \(12 pcscript\) at 55,66/);
	assert.doesNotMatch(out, /DEAD/);

	// without actors requested: no actor lines (:2660)
	assert.doesNotMatch(map.dump(false), /Actor:/);

	// no game: rest reported No (rule-12 safe default)
	const orphan = mkMap({ AreaType: AREA_TYPE.DUNGEON });
	orphan.Scripts = [];
	orphan.projectiles = [];
	assert.match(orphan.dump(false), /Can rest: No/);
	assert.match(orphan.dump(false), /Area Type: 32/, "dungeon mask");
});
