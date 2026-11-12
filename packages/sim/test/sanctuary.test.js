// Sanctuary (gap review P1): op 153 sets IE_SANCTUARY, op 160 cures it; a
// sanctified actor cannot be attacked, and attacking breaks the attacker's own
// sanctuary (Actor.cpp:10951–10963).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applyEquipEffects,
	buildScriptRegistry,
	FX_DURATION,
	Game,
	makeInventory,
	Scriptable,
	STAT,
	StatTable,
} from "../src/index.js";

const registry = buildScriptRegistry({ actionIdsText: "", triggerIdsText: "" });
const eq = (o) => ({
	opcode: 0,
	target: 1,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED,
	resistance: 1,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	duration: 0,
	...o,
});

function setup() {
	const game = new Game({ scriptRegistry: registry, rng: () => 0.99 });
	const mk = (name, x) => {
		const a = new Scriptable({ type: 0, scriptName: name });
		a.stats = new StatTable();
		a.inv = makeInventory({ gold: 0 });
		a.pos = { x, y: 0 };
		a.hp = a.hpMax = 20;
		a.thac0 = 1;
		return a;
	};
	const pc = mk("PC", 0);
	pc.isPC = true;
	const foe = mk("FOE", 1);
	game.party.push(pc);
	const map = { actors: [pc, foe], projectiles: [], addProjectile() {}, isVisibleLOS: () => true };
	pc.map = map;
	foe.map = map;
	game.maps = [map];
	const world = Object.create(game);
	world.resolveObject = (ref) => ref ?? null;
	return { game, pc, foe, world };
}

const attack = (owner, target, world) =>
	registry.actionsByName.get("attack")({
		action: { object: { fields: [target.globalId] }, objects: [target] },
		owner,
		world,
	});

test("op 153 sanctuary blocks attacks; op 160 cures it", () => {
	const { pc, foe, world } = setup();
	applyEquipEffects({
		owner: foe,
		effects: [eq({ opcode: 153, parameter2: 1 })],
		resref: "SPL",
		slot: 0,
		game: world,
	});
	assert.ok(foe.stats.getStat(STAT.SANCTUARY), "sanctified");
	attack(pc, foe, world);
	assert.equal(foe.hp, 20, "sanctified target takes no damage");
	applyEquipEffects({
		owner: foe,
		effects: [eq({ opcode: 160, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "SPL",
		slot: 0,
		game: world,
	});
	assert.equal(foe.stats.getStat(STAT.SANCTUARY), 0, "cured");
	attack(pc, foe, world);
	assert.ok(foe.hp < 20, "after cure the attack lands");
});

test("making an attack breaks the attacker's own sanctuary", () => {
	const { pc, foe, world } = setup();
	applyEquipEffects({
		owner: pc,
		effects: [eq({ opcode: 153, parameter2: 1 })],
		resref: "SPL",
		slot: 0,
		game: world,
	});
	assert.ok(pc.stats.getStat(STAT.SANCTUARY));
	attack(pc, foe, world);
	assert.equal(pc.stats.getStat(STAT.SANCTUARY), 0, "attacking broke sanctuary");
});
