// Pass-1 recheck follow-up (round 264): StateOverrideFlag / StateOverrideTime.
// Actions.cpp:7691/7696 set raw ints on the Game; StateOverrideTime self-decrements
// per world tick (Game.cpp:1631–1632), Flag never ticks. While either is active the
// HELPLESS script-skip is overridden (Map.cpp:505 `!StateOverrideFlag && !StateOverrideTime`).
// The Actor.cpp:840/4004 morale/charm gates are unported (no morale-break/charm system).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	buildScriptRegistry,
	Game,
	Scriptable,
	STATE_HELPLESS,
	StatTable,
	TYPE,
} from "@grb/sim";

function setup() {
	const registry = buildScriptRegistry({});
	const game = new Game({ rng: () => 0.5, scriptRegistry: registry });
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	return { game, map, registry };
}
function makeActor(map, game, name) {
	const a = new Scriptable({ type: TYPE.ACTOR, scriptName: name });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	a.pos = { x: 160, y: 100 };
	a.isPC = true;
	map.addActor(a, game);
	game.party.push(a);
	a.globalId = 1;
	a.ticks = 0;
	return a;
}
const recorder = (log) => ({
	update(owner) {
		log.push(owner.scriptName);
		return {};
	},
});
const runAction = (registry, name, int0, game) =>
	registry.actionsByName.get(name.toLowerCase())({ action: { int0 }, owner: null, world: game });

test("StateOverrideFlag / StateOverrideTime actions set the game fields", () => {
	const { game, registry } = setup();
	runAction(registry, "StateOverrideFlag", 1, game);
	runAction(registry, "StateOverrideTime", 7, game);
	assert.equal(game.stateOverrideFlag, 1);
	assert.equal(game.stateOverrideTime, 7);
});

test("StateOverrideTime self-decrements per world tick; Flag never ticks", () => {
	const { game } = setup();
	game.stateOverrideFlag = 1;
	game.stateOverrideTime = 3;
	game.worldTick();
	assert.equal(game.stateOverrideTime, 2, "Game.cpp:1631–1632");
	assert.equal(game.stateOverrideFlag, 1, "Flag never ticks");
	game.worldTick();
	game.worldTick();
	assert.equal(game.stateOverrideTime, 0, "counts down to zero");
	game.worldTick();
	assert.equal(game.stateOverrideTime, 0, "stays at zero");
});

test("HELPLESS actor skips scripts normally", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "STONED");
	a.scripts[0] = recorder(log);
	a.state = STATE_HELPLESS;
	map.updateScripts(game);
	assert.deepEqual(log, [], "HELPLESS skip (Map.cpp:505)");
});

test("StateOverrideTime overrides the HELPLESS script-skip", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "STONED");
	a.scripts[0] = recorder(log);
	a.state = STATE_HELPLESS;
	game.stateOverrideTime = 5;
	map.updateScripts(game);
	assert.deepEqual(log, ["STONED"], "override lets the HELPLESS actor script");
});

test("StateOverrideFlag overrides the HELPLESS script-skip", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "STONED");
	a.scripts[0] = recorder(log);
	a.state = STATE_HELPLESS;
	game.stateOverrideFlag = 1;
	map.updateScripts(game);
	assert.deepEqual(log, ["STONED"], "Flag override lets the HELPLESS actor script");
});
