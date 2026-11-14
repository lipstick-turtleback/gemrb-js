// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { PATH_MAP_FLAGS as F } from "@grb/core";
import { Actor, AreaMap, Game, GameData, GFFlags, IE, Point } from "../src/index.js";

const camp = new Point(328, 246);

function setup({ header = {}, rolls = [], powers = { wolf: 2 }, iwd = false } = {}) {
	const trace = [];
	const game = new Game({
		hasFeature: (flag) => iwd && flag === GFFlags.IWD_REST_SPAWNS,
		updateClock: () => trace.push(["clock", game.gameTime / game.time.hour_size]),
		changeSong: (...args) => trace.push(["song", ...args]),
		displayRestEncounter: (ref) => trace.push(["message", ref]),
		gameData: new GameData({
			loadCreature(ref) {
				trace.push(["load", ref]);
				if (!Object.hasOwn(powers, ref)) return null;
				const actor = new Actor();
				actor.setScriptName(ref);
				actor.setBase(IE.IE_XP, powers[ref]);
				actor.setBase(IE.IE_EA, IE.EA_ENEMY);
				return actor;
			},
		}),
	});
	const restHeader =
		header === null
			? null
			: {
					creatureNum: 1,
					creatureRefs: ["wolf"],
					strrefs: [410],
					difficulty: 3,
					enabled: 1,
					maximum: 3,
					dayChance: 30,
					nightChance: 80,
					randomWalkDistance: 22,
					...header,
				};
	const map = new AreaMap("camp", null, {
		areaEntities: { restHeader },
		searchMap: { width: 48, height: 48, flags: new Uint8Array(48 * 48).fill(F.PASSABLE) },
		rand(min, max) {
			assert.ok(rolls.length, `Unexpected roll [${min}, ${max}]`);
			const roll = rolls.shift();
			assert.ok(roll >= min && roll <= max);
			return roll;
		},
		randomFlip: () => false,
	});
	game.addMap(map);
	game.getMap("camp", true);
	const pc = new Actor();
	pc.setBase(IE.IE_LEVEL, 2);
	game.pcs.push(pc);
	return { map, game, trace };
}

test("inactive rest headers skip RNG and a roll equal to chance gives the whole rest", () => {
	for (const header of [null, { enabled: 0 }, { creatureNum: 0 }, { maximum: 0 }]) {
		const { map, game, trace } = setup({ header });
		assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, true), 0);
		assert.equal(game.gameTime, 8 * game.time.hour_size);
		assert.deepEqual(trace, [
			["clock", 8],
			["song", false, true],
		]);
	}
	const { map, game } = setup({ rolls: [30] });
	assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, true), 0);
	assert.equal(game.gameTime, 8 * game.time.hour_size);
	assert.equal(map.actors.length, 0);
});

test("BG2 retries missing CREs per slept hour, then spawns authored actors with a shared budget", () => {
	const { map, game, trace } = setup({
		header: { creatureNum: 2, creatureRefs: ["missing", "wolf"], strrefs: [409, 410] },
		rolls: [79, 0, 1],
	});
	assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, false), 7);
	assert.equal(game.gameTime, game.time.hour_size);
	assert.deepEqual(trace, [
		["load", "missing"],
		["clock", 1],
		["load", "wolf"],
		["message", 410],
		["load", "wolf"],
		["load", "wolf"],
		["load", "wolf"],
	]);
	assert.equal(map.actors.length, 3);
	for (const actor of map.actors) {
		assert.equal(actor.getScriptName(), "wolf");
		assert.equal(actor.Spawned, true);
		assert.equal(actor.getCurrentArea(), map);
		assert.equal(actor.maxWalkDistance, 22);
		assert.deepEqual(actor.HomeLocation, camp);
	}
	assert.notDeepEqual(map.actors[0].Pos, map.actors[1].Pos);
});

test("all missing probes sleep every hour while a valid first CRE can exceed the budget", () => {
	const missing = setup({ rolls: [0, 0, 0], powers: {} });
	assert.equal(missing.map.checkRestInterruptsAndPassTime(camp, 2, true), 0);
	assert.equal(missing.game.gameTime, missing.game.time.hour_size * 2);
	assert.equal(missing.map.actors.length, 0);
	const strong = setup({ header: { difficulty: 0 }, rolls: [0, 0], powers: { wolf: 100 } });
	assert.equal(strong.map.checkRestInterruptsAndPassTime(camp, 8, true), 8);
	assert.equal(strong.game.gameTime, 0);
	assert.equal(strong.map.actors.length, 1);
});

test("IWD advances one hour before the probe and applies the Heart of Fury attempt bonus", () => {
	const { map, game, trace } = setup({ iwd: true, rolls: [0, 0, -2], header: { maximum: 1 } });
	game.hofMode = true;
	assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, true), 7);
	assert.equal(game.gameTime, game.time.hour_size);
	assert.deepEqual(trace, [
		["clock", 1],
		["load", "wolf"],
		["message", 410],
		["load", "wolf"],
		["load", "wolf"],
	]);
	assert.equal(map.actors.length, 2);
	const missing = setup({ iwd: true, rolls: [0, 0], powers: {} });
	assert.equal(missing.map.checkRestInterruptsAndPassTime(camp, 8, true), 0);
	assert.equal(missing.game.gameTime, missing.game.time.hour_size);
});

test("crossing an hour updates weather, clock, item expiry and day music before preserving fatigue", () => {
	const { game, map, trace } = setup();
	game.gameTime = 6 * game.time.hour_size - 1;
	game.weatherBits = 0x201;
	const pc = game.pcs[0];
	map.addActor(pc, true);
	pc.inventory = { checkExpiry: (hour) => trace.push(["expiry", hour]) };
	game.advanceTime(1, false);
	assert.equal(game.weatherBits, 1);
	assert.deepEqual(trace, [
		["clock", 6],
		["expiry", 6],
		["song", false, true],
	]);
	assert.equal(pc.Timers.lastRested, 1);
	assert.equal(pc.Timers.lastFatigueCheck, 1);
	game.advanceTime(1);
	assert.equal(pc.Timers.lastRested, 1);
	assert.equal(trace.length, 3);
	game.services.getHealPartyOnRest = () => 99;
	game.advanceTime(game.time.hour_size);
	assert.equal(trace.length, 3);
});

test("hour skips apply constitution and effect regeneration during heal-only passes", () => {
	const { game, trace } = setup();
	const [pc] = game.pcs;
	const enchanted = new Actor();
	for (const actor of [pc, enchanted]) {
		actor.setBase(IE.IE_MAXHITPOINTS, 30);
		actor.setBase(IE.IE_HITPOINTS, 5);
		actor.setBase(IE.IE_CON, 20);
	}
	game.pcs.push(enchanted);
	const rates = {
		getRowName: () => "1",
		queryFieldSigned: (row, column) => {
			assert.deepEqual([row, column], [19, 3]);
			return 50;
		},
	};
	game.services.gameData.loadTable = (name) => (name === "hpconbon" ? rates : null);
	enchanted.fxqueue = {
		hasEffect: (ref) => ref.name === "State:Regenerating",
	};
	game.services.getHealPartyOnRest = () => 99;
	game.advanceTime(game.time.hour_size, false);
	assert.equal(pc.getBase(IE.IE_HITPOINTS), 11);
	assert.equal(enchanted.getBase(IE.IE_HITPOINTS), 30);
	assert.equal(pc.Timers.lastFatigueCheck, undefined);
	assert.deepEqual(trace, []);
});
