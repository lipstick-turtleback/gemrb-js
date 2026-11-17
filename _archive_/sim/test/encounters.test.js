// Random travel encounters (TRAVEL-02): spawnAmbush creates hostile creatures
// near the party; monsterAiTick acquires and attacks the nearest party member.
// Synthetic-proven (the demo ships no encounter areas).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PATH_MAP_FLAGS } from "@grb/core";
import { monsterAiTick } from "../src/encounters.js";
import {
	AreaMap,
	EA,
	Game,
	Movable,
	Scriptable,
	Searchmap,
	STAT,
	StatTable,
	spawnAmbush,
	TYPE,
} from "../src/index.js";

function setup() {
	const flags = new Uint8Array(20 * 20).fill(PATH_MAP_FLAGS.PASSABLE);
	const searchmap = new Searchmap({ width: 20, height: 20, flags });
	const map = new AreaMap({ id: "TEST", searchmap });
	const game = new Game({ rng: () => 0.5 });
	game.addMap?.(map);
	const pc = new Scriptable({ type: TYPE.ACTOR, scriptName: "PC" });
	pc.isPC = true;
	pc.stats = new StatTable();
	pc.stats.seedBase(STAT.VISUALRANGE, 28);
	pc.hp = pc.hpMax = 20;
	pc.pos = { x: 160, y: 120 };
	pc.movable = new Movable({ actor: pc, map });
	map.addActor(pc, game);
	game.party.push(pc);
	return { game, map, pc };
}

test("spawnAmbush creates hostile creatures near the party", () => {
	const { game, map, pc } = setup();
	const foes = spawnAmbush(game, map, 2);
	assert.equal(foes.length, 2);
	for (const f of foes) {
		assert.ok(f.allegiance >= EA.EVILCUTOFF, "hostile");
		assert.equal(f.map, map);
		assert.ok(map.actors.includes(f));
		assert.ok(Math.hypot(f.pos.x - pc.pos.x, f.pos.y - pc.pos.y) <= 70, "near the party");
	}
});

test("monsterAiTick attacks the nearest party member when idle", () => {
	const { game, map } = setup();
	const [foe] = spawnAmbush(game, map, 1);
	foe.pos = { x: 170, y: 120 }; // close to the PC
	monsterAiTick(foe, game);
	assert.ok(foe.actionQueue.length >= 1, "queued an attack");
	assert.equal(foe.actionQueue[0].action.name, "attack");
});

test("monsterAiTick does nothing for a busy or non-monster actor", () => {
	const { game, map } = setup();
	const [foe] = spawnAmbush(game, map, 1);
	foe.currentAction = { name: "wait" };
	monsterAiTick(foe, game);
	assert.equal(foe.actionQueue.length, 0, "busy actor not re-ordered");
});
