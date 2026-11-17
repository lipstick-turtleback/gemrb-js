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

test("a ranged weapon launches a projectile instead of an instant melee swing", () => {
	const { game, pc } = setup();
	const target = new Scriptable({ type: 0, scriptName: "TGT" });
	target.hp = target.hpMax = 20;
	const map = {
		actors: [pc, target],
		projectiles: [],
		addProjectile(p) {
			this.projectiles.push(p);
		},
		updateProjectiles(g) {
			for (const p of [...this.projectiles]) {
				p.update?.(g);
				if (p.intact === false) this.projectiles.splice(this.projectiles.indexOf(p), 1);
			}
		},
		isVisibleLOS: () => true,
	};
	pc.map = map;
	target.map = map;
	pc.pos = { x: 100, y: 100 };
	target.pos = { x: 140, y: 100 };
	pc.weapon = { range: 30 }; // bow
	pc.inv.items.push({ resref: "AROW01", usages: [5, 0, 0], flags: 0, expired: 0 }); // ammo
	pc.stats.seedBase(STAT.VISUALRANGE, 28); // CRE boot seeds 28
	game.maps = [map];
	const world = Object.create(game);
	world.resolveObject = (ref) => ref ?? null;
	run("Attack", { objects: [target] }, pc, world);
	assert.equal(map.projectiles.length, 1); // projectile in flight
	assert.equal(target.hp, 20); // not yet damaged
	// fly to impact → the attack roll lands
	for (let i = 0; i < 40 && map.projectiles.length; i++) map.updateProjectiles?.(game);
	assert.equal(map.projectiles.length, 0);
});

test("CreatePartyGold adds to the pool; DestroyGold removes (0 = all)", () => {
	const { game, pc } = setup();
	run("CreatePartyGold", { int0: 250 }, pc, game);
	assert.equal(pc.inv.gold, 250);
	run("CreatePartyGold", { int0: 50 }, pc, game);
	assert.equal(pc.inv.gold, 300);
	run("DestroyGold", { int0: 100 }, pc, game);
	assert.equal(pc.inv.gold, 200);
	run("DestroyGold", { int0: 0 }, pc, game); // signed compare: 0 removes 0
	assert.equal(pc.inv.gold, 200);
	run("DestroyGold", { int0: 999 }, pc, game); // clamps to pool → all
	assert.equal(pc.inv.gold, 0);
	// GivePartyGold transfers from the sender's own purse (clamp to own gold)
	run("CreatePartyGold", { int0: 100 }, pc, game);
	run("GivePartyGold", { int0: 40 }, pc, game);
	assert.equal(pc.inv.gold, 100); // 100-40 own +40 pool = 100 (self-transfer)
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
