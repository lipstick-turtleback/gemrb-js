// Round 286: rest spawn-on-rest — Map::CheckRestInterruptsAndPassTime
// (Map.cpp:2943–3005) + the SpawnCreature budget (Map.cpp:2819), wired into
// Game::restParty. The rest-header day/night chance, the difficulty budget
// (partyLevel * Difficulty), and the interrupt returning the hours not slept.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap, Game, Scriptable, StatTable } from "@grb/sim";

const restHeader = (o = {}) => ({
	strrefs: [100],
	creatureRefs: ["RESTCRE"],
	creatureNum: 1,
	difficulty: 1,
	duration: 0,
	randomWalkDistance: 0,
	followDistance: 0,
	maximum: 5,
	enabled: 1,
	dayChance: 100,
	nightChance: 100,
	...o,
});
const setup = ({ rh = restHeader(), partyLevels = [1, 1], rng = () => 0.5 } = {}) => {
	const g = new Game({ rng });
	const map = new AreaMap({ id: "ARREST" });
	g.addMap(map);
	map.restHeader = rh;
	for (const lvl of partyLevels) {
		const a = new Scriptable({ scriptName: "PC" });
		a.stats = new StatTable();
		a.level = lvl;
		a.isPC = true;
		a.hp = a.hpMax = 20;
		a.pos = { x: 100, y: 100 };
		map.addActor(a, g);
		g.party.push(a);
	}
	g.currentMap = map;
	return { g, map };
};

test("no rest header advances the full time and returns 0", () => {
	const { g, map } = setup({ rh: null });
	const before = g.gameTime;
	const left = map.checkRestInterruptsAndPassTime({ x: 100, y: 100 }, 8, true, g);
	assert.equal(left, 0);
	assert.equal(g.gameTime - before, 8 * g.time.hourSize);
});

test("a disabled rest header advances the full time", () => {
	const { g, map } = setup({ rh: restHeader({ enabled: 0 }) });
	const left = map.checkRestInterruptsAndPassTime({ x: 100, y: 100 }, 8, true, g);
	assert.equal(left, 0);
});

test("no interrupt (chance 0) advances the full time", () => {
	const { g, map } = setup({ rh: restHeader({ dayChance: 0 }) });
	const before = g.gameTime;
	const left = map.checkRestInterruptsAndPassTime({ x: 100, y: 100 }, 8, true, g);
	assert.equal(left, 0);
	assert.equal(g.gameTime - before, 8 * g.time.hourSize);
});

test("an interrupt spawns under the difficulty budget and returns hours not slept", () => {
	const { g, map } = setup({ rh: restHeader({ difficulty: 1, maximum: 5 }), partyLevels: [1, 1] });
	let spawns = 0;
	map.onSpawnRestCreature = () => {
		spawns++;
		return 1; // each creature costs 1 level
	};
	// spawnamount = partyLevel(2) * difficulty(1) = 2 → 2 spawns.
	const left = map.checkRestInterruptsAndPassTime({ x: 100, y: 100 }, 8, true, g);
	assert.equal(spawns, 2);
	assert.equal(left, 8, "interrupted at hour 0 → all 8 hours not slept");
});

test("the maximum caps the spawn count", () => {
	const { g, map } = setup({ rh: restHeader({ difficulty: 10, maximum: 2 }), partyLevels: [5] });
	let spawns = 0;
	map.onSpawnRestCreature = () => {
		spawns++;
		return 1;
	};
	// spawnamount = 5*10 = 50, but maximum 2 caps it.
	map.checkRestInterruptsAndPassTime({ x: 100, y: 100 }, 8, true, g);
	assert.equal(spawns, 2);
});

test("the default spawn seam mounts a hostile creature", () => {
	const { g, map } = setup({ rh: restHeader({ difficulty: 1, maximum: 1 }), partyLevels: [1] });
	const before = map.actors.length;
	map.checkRestInterruptsAndPassTime({ x: 100, y: 100 }, 8, true, g);
	assert.equal(map.actors.length, before + 1);
	assert.ok(map.actors[map.actors.length - 1].monsterAi);
});

test("restParty runs the interrupt loop (interrupted rest sleeps 0 hours)", () => {
	const { g } = setup({ rh: restHeader({ difficulty: 1, maximum: 1 }), partyLevels: [1] });
	let restedHours = null;
	g.onRest = ({ hours }) => {
		restedHours = hours;
	};
	g.restParty(8);
	assert.equal(restedHours, 0, "interrupt at hour 0 → 0 hours slept");
});

test("restParty without a rest header sleeps the full hours", () => {
	const { g } = setup({ rh: null });
	let restedHours = null;
	g.onRest = ({ hours }) => {
		restedHours = hours;
	};
	g.restParty(8);
	assert.equal(restedHours, 8);
});
