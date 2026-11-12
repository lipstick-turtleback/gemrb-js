// AddXPObject / GiveItemCreate / CreateItem — quest-script item & XP grants.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	buildScriptRegistry,
	Game,
	makeInventory,
	Scriptable,
	STAT,
	StatTable,
} from "../src/index.js";

const registry = buildScriptRegistry({ actionIdsText: "", triggerIdsText: "" });

function setup() {
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	const pc = new Scriptable({ type: 0, scriptName: "PC" });
	pc.isPC = true;
	pc.inv = makeInventory({ gold: 0 });
	pc.stats = new StatTable();
	pc.stats.seedBase(STAT.XP, 100);
	pc.xp = 100;
	game.party.push(pc);
	return { game, pc };
}

const run = (name, action, owner, world) =>
	registry.actionsByName.get(name.toLowerCase())({ action, owner, world });

test("AddXPObject awards XP to the resolved actor", () => {
	const { game, pc } = setup();
	const other = new Scriptable({ type: 0, scriptName: "NPC" });
	other.stats = new StatTable();
	other.stats.seedBase(STAT.XP, 0);
	other.xp = 0;
	// pass-through resolver: the operand is the actor itself in this test
	const world = Object.create(game);
	world.resolveObject = (ref) => ref ?? null;
	run("AddXPObject", { int0: 500, objects: [other] }, pc, world);
	assert.equal(other.xp, 500);
	assert.equal(pc.xp, 100); // untouched
});

test("SetReputation / IncReputation clamp and Reputation triggers compare", () => {
	const { game, pc } = setup();
	run("SetReputation", { int0: 15 }, pc, game);
	assert.equal(game.reputation, 150);
	run("IncReputation", { int0: -3 }, pc, game);
	assert.equal(game.reputation, 120);
	run("SetReputation", { int0: 99 }, pc, game); // clamps to 200
	assert.equal(game.reputation, 200);
	const t = (name, int0) =>
		registry.triggersByName.get(name.toLowerCase())({ trigger: { int0 }, owner: pc, world: game });
	assert.equal(t("Reputation", 20), 1);
	assert.equal(t("ReputationGT", 19), 1);
	assert.equal(t("ReputationLT", 21), 1);
	assert.equal(t("Reputation", 10), 0);
});

test("GiveItemCreate / CreateItem place a stack in the target inventory", () => {
	const { game, pc } = setup();
	run("GiveItemCreate", { str0: "POTN08", int0: 1, objects: [pc] }, pc, game);
	assert.equal(pc.inv.items.length, 1);
	assert.equal(pc.inv.items[0].resref, "POTN08");
	run("CreateItem", { str0: "SW1H01", int0: 1 }, pc, game);
	assert.equal(pc.inv.items.length, 2);
	assert.equal(pc.inv.items[1].resref, "SW1H01");
});
