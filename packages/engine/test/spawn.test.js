// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { SPF } from "../src/core/Spawn.js";
import {
	Actor,
	AreaMap,
	CREVersion,
	Game,
	GameData,
	IE,
	initializeIEScript,
	Point,
	Table,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

function setup({ spawns = [], rolls = [], table, powers = {} } = {}) {
	const loads = [];
	const effects = [];
	const data = new GameData({
		loadTable: (name) => (name === "spawngrp" ? table : null),
		loadCreature(ref) {
			loads.push(ref);
			if (!Object.hasOwn(powers, ref)) return null;
			const actor = new Actor();
			actor.setScriptName(ref);
			actor.setBase(IE.IE_EA, IE.EA_ENEMY);
			actor.setBase(IE.IE_XP, powers[ref]);
			const refresh = actor.refreshEffects.bind(actor);
			actor.refreshEffects = () => {
				effects.push([actor.getScriptName(), actor.getCurrentArea(), actor.Spawned]);
				refresh();
			};
			return actor;
		},
	});
	const game = new Game({ gameData: data });
	game.gameTime = game.time.hour_size * 12;
	const map = new AreaMap("area", null, {
		tileProps: makeTileProps({
			width: 120,
			height: 80,
			flags: new Uint8Array(9600).fill(F.PASSABLE),
		}),
		areaEntities: { spawns },
		randomFlip: () => false,
		rand(min, max) {
			const value = rolls.shift() ?? min;
			assert.ok(value >= min && value <= max, `roll ${value} outside [${min}, ${max}]`);
			return value;
		},
	});
	game.addMap(map);
	return { game, map, loads, effects };
}

const point = (options = {}) => ({
	name: "nest",
	pos: { x: 168, y: 102 },
	creatures: ["rat", "wolf"],
	difficulty: 1,
	frequency: 2,
	appearance: 0xffffff,
	maximum: 4,
	enabled: 1,
	dayChance: 100,
	nightChance: 100,
	randomWalkDistance: 15,
	...options,
});

function partyMember(game, level) {
	const actor = new Actor({ InParty: 1 });
	// UpdateFog explores only for actors with animations (Map.cpp:3100–3104)
	actor.getAnims = () => ({ getCircleSize: () => 1 });
	actor.setBase(IE.IE_EA, IE.EA_PC);
	actor.setBase(IE.IE_LEVEL, level);
	game.pcs.push(actor);
	return actor;
}

test("fog activates an authored ARE spawn, cycles its creature list, and refreshes placed actors", () => {
	const source = point({ difficulty: 200, method: SPF.BGT, maximum: 3 });
	const { game, map, loads, effects } = setup({
		spawns: [source],
		rolls: [0, 1],
		powers: { rat: 0, wolf: 2 },
	});
	const pc = partyMember(game, 2);
	pc.setPos(new Point(132, 102));
	pc.setBase(IE.IE_EXPLORE, 1);
	map.addActor(pc, true);
	map.updateFog();
	assert.equal(source.enabled, 1);
	const [spawn] = map.spawns;
	assert.equal(spawn.difficulty, 2);
	assert.equal(spawn.enabled, 0);
	assert.deepEqual(loads, ["wolf", "rat", "wolf"]);
	const [first, second] = map.actors.filter((actor) => actor.Spawned);
	assert.equal(map.actors.length, 3); // Third creature exceeds the remaining budget.
	assert.deepEqual(first.HomeLocation, spawn.pos);
	assert.deepEqual(first.Pos, spawn.pos);
	assert.notDeepEqual(second.Pos, first.Pos);
	assert.equal(second.maxWalkDistance, 15);
	assert.deepEqual(effects, [
		["wolf", map, true],
		["rat", map, true],
	]);
	map.updateFog();
	assert.equal(loads.length, 3);
});

test("groups place in reverse table order and can exceed the point maximum on the first spawn", () => {
	const table = new Table(
		"2DA V1.0\n*\nPACK EMPTY\nLEVEL 20 60\nONE first *\nTWO second *\nTHREE * *",
	);
	const { game, map, loads } = setup({
		spawns: [
			point({ creatures: ["PACK"], maximum: 1, difficulty: 0, method: SPF.NOSPAWN | SPF.ONCE }),
		],
		table,
		powers: { first: 90, second: 99 },
	});
	partyMember(game, 1);
	map.triggerSpawn(map.spawns[0]);
	assert.deepEqual(loads, ["second", "first"]);
	assert.equal(map.actors.length, 2);
	assert.equal(map.spawns[0].enabled, 0);
	const budget = { count: 1, difficulty: 19 };
	assert.equal(map.spawnCreature(map.spawns[0].pos, "pack", undefined, 0, budget), 0);
	assert.deepEqual(budget, { count: 1, difficulty: 19 });
	map.spawnCreature(map.spawns[0].pos, "pack", undefined, 0, { count: 1, difficulty: 20 });
	assert.equal(map.actors.length, 4);
});

test("spawn chance uses the day/night thresholds and wait uses game ticks", () => {
	const { game, map, loads } = setup({
		spawns: [
			point({ method: SPF.NOSPAWN, appearance: 0, dayChance: 25, nightChance: 3, maximum: 1 }),
		],
		rolls: [26, 3, 0],
		powers: { rat: 9 },
	});
	const [spawn] = map.spawns;
	map.triggerSpawn(spawn);
	assert.equal(spawn.method, SPF.NOSPAWN);
	spawn.appearance = 0xffffff;
	map.triggerSpawn(spawn);
	assert.equal(spawn.nextSpawn, game.gameTime + 2 * game.time.defaultTicksPerSec * 60);
	assert.equal(spawn.method, SPF.NOSPAWN | SPF.WAIT);
	assert.equal(spawn.enabled, 1);
	map.triggerSpawn(spawn);
	assert.deepEqual(loads, []);
	game.gameTime = game.time.hour_size * 22;
	map.updateSpawns();
	map.triggerSpawn(spawn);
	assert.deepEqual(loads, ["rat"]); // Chance equal to the threshold passes, and the first creature is guaranteed.
	assert.equal(map.actors.length, 1);
	assert.equal(spawn.method, SPF.NOSPAWN | SPF.WAIT);
});

test("the area pass re-arms only expired unseen spawns clear of friends and live scheduled spawns", () => {
	const { game, map } = setup({ spawns: [point({ method: SPF.NOSPAWN | SPF.WAIT })] });
	const spawn = map.spawns[0];
	const pc = partyMember(game, 1);
	pc.setPos(new Point(120, 102));
	map.addActor(pc, true);
	map.updateScripts(game);
	assert.ok(spawn.method & SPF.WAIT);
	pc.setPos(new Point(1400, 102));
	const existing = new Actor({ spawned: true });
	existing.setPos(new Point(1250, 102));
	map.addActor(existing, true);
	map.updateScripts(game);
	assert.ok(spawn.method & SPF.WAIT);
	existing.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	spawn.nextSpawn = game.gameTime;
	map.updateScripts(game);
	assert.ok(spawn.method & SPF.WAIT);
	game.gameTime++;
	map.fillExplored(true);
	map.visibleBitmap.fill(255);
	map.updateScripts(game);
	assert.ok(spawn.method & SPF.WAIT);
	map.visibleBitmap.fill(0);
	map.updateScripts(game);
	assert.equal(spawn.method, SPF.NOSPAWN);
});

test("script spawn actions look up named points and forced spawns still respect schedule", () => {
	const { game, map, loads } = setup({
		spawns: [point({ name: "Old Nest", maximum: 1, enabled: 0, appearance: 0 })],
		powers: { rat: 1 },
	});
	const ids = {
		action: parseIds(
			"IDS\n23 SpawnPtActivate(O:Spawn*)\n24 SpawnPtDeactivate(O:Spawn*)\n25 SpawnPtSpawn(O:Spawn*)",
		),
		trigger: parseIds("IDS\n0x23 True()"),
		object: parseIds("IDS\n1 Myself"),
		instant: parseIds("IDS\n9 NoAction"),
	};
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => ids[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA 1\nOBJECT_IDS_COUNT 1 ea\nMAX_OBJECT_NESTING 1"),
	});
	const run = (name) => {
		const action = runtime.generateAction(`${name}("OldNest")`);
		runtime.actions[action.actionID](map, action, runtime);
	};
	const [spawn] = map.spawns;
	run("SpawnPtActivate");
	assert.equal(spawn.enabled, 1);
	run("SpawnPtDeactivate");
	assert.equal(spawn.enabled, 0);
	run("SpawnPtSpawn");
	assert.equal(spawn.enabled, 1);
	assert.deepEqual(loads, []);
	spawn.appearance = 0xffffff;
	run("SpawnPtSpawn");
	assert.deepEqual(loads, ["rat"]);
	assert.equal(spawn.enabled, 0);
});

test("party levels use base single, dual and multiclass averages and IWD2 sums", () => {
	const tables = {
		clskills: new Table("2DA V1.0\n0\nSKILL\nFIGHTER 0\nFM 0\nFMT 0\nMAGE 0"),
		classes: new Table("2DA V1.0\n0\nMULTI\nFIGHTER 0\nFM 3\nFMT 7\nMAGE 0"),
		clastext: new Table("2DA V1.0\n0\nCLASSID\nFIGHTER 1\nFM 2\nFMT 3\nMAGE 4"),
	};
	const data = new GameData({ loadTable: (name) => tables[name] });
	const game = new Game();
	const actor = new Actor({ gameData: data });
	actor.setBase(IE.IE_CLASS, 2);
	actor.setBase(IE.IE_LEVEL, 8);
	actor.setBase(IE.IE_LEVEL2, 5);
	actor.setBase(IE.IE_LEVEL3, 5);
	assert.equal(actor.getXPLevel(), 7);
	actor.setBase(IE.IE_CLASS, 3);
	assert.equal(actor.getXPLevel(), 6);
	actor.setBase(IE.IE_MC_FLAGS, IE.MC_WAS_FIGHTER);
	assert.equal(actor.getXPLevel(), 7);
	actor.setBase(IE.IE_CLASS, 1);
	actor.setBase(IE.IE_MC_FLAGS, IE.MC_WAS_FIGHTER | IE.MC_WAS_MAGE);
	assert.equal(actor.getXPLevel(), 8);
	const iwd2 = new Actor({ creVersion: CREVersion.V2_2 });
	iwd2.setBase(IE.IE_CLASSLEVELSUM, 9);
	iwd2.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	game.pcs.push(actor, iwd2);
	assert.equal(game.getTotalPartyLevel(false), 17);
	assert.equal(game.getTotalPartyLevel(true), 8);
});
