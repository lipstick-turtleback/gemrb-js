// Party AI auto-engage (gap review P0): with CS_PARTY_AI on, idle companions
// join a party member's fight (and rally when one is struck). Gated off otherwise.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	buildScriptRegistry,
	CS_PARTY_AI,
	Game,
	makeInventory,
	Scriptable,
	StatTable,
} from "../src/index.js";

const registry = buildScriptRegistry({ actionIdsText: "", triggerIdsText: "" });

function setup(aiOn) {
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	game.controlStatus = aiOn ? CS_PARTY_AI : 0;
	const mk = (name, x) => {
		const a = new Scriptable({ type: 0, scriptName: name });
		a.stats = new StatTable();
		a.inv = makeInventory({ gold: 0 });
		a.pos = { x, y: 0 };
		a.hp = a.hpMax = 20;
		return a;
	};
	const pc = mk("PC", 0);
	pc.isPC = true;
	const companion = mk("COMP", 20);
	const enemy = mk("FOE", 1);
	game.party.push(pc, companion);
	const world = Object.create(game);
	world.resolveObject = (ref) => ref ?? null;
	return { game, pc, companion, enemy, world };
}

const attack = (owner, target, world) =>
	registry.actionsByName.get("attack")({
		action: { object: { fields: [target.globalId] }, objects: [target] },
		owner,
		world,
	});

test("with Party AI on, an idle companion joins the PC's attack", () => {
	const { pc, companion, enemy, world } = setup(true);
	attack(pc, enemy, world);
	assert.ok(companion.actionQueue.length >= 1, "companion gets an attack order");
});

test("with Party AI off, companions are not auto-ordered", () => {
	const { pc, companion, enemy, world } = setup(false);
	attack(pc, enemy, world);
	assert.equal(companion.actionQueue.length, 0);
});

test("a busy companion is not re-ordered", () => {
	const { pc, companion, enemy, world } = setup(true);
	companion.currentAction = { name: "wait", interruptible: true };
	attack(pc, enemy, world);
	assert.equal(companion.actionQueue.length, 0);
});
