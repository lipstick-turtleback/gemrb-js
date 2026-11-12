// Dual-wield (gap review P0): equippedOffHand selects the left-hand weapon; an
// off-hand swing adds a second attack at a THAC0 penalty. A shield (no weapon
// dice) projects no off-hand weapon, so sword-and-board swings once.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	buildScriptRegistry,
	equippedOffHand,
	Game,
	makeInventory,
	Scriptable,
	STAT,
	StatTable,
} from "../src/index.js";

const registry = buildScriptRegistry({ actionIdsText: "", triggerIdsText: "" });

test("equippedOffHand picks the left-hand slot, excluding the main hand", () => {
	const inv = makeInventory({ gold: 0 });
	inv.items.push({ resref: "SW1H01", location: 0 }); // main hand (MELEE slot 0)
	inv.items.push({ resref: "SW1H02", location: 9 }); // left-hand slot 9
	const ctx = { inv, slotEffect: [4, 0, 0, 0, 0, 0, 6] }; // slot0 MELEE, slot6 LEFT
	// left-hand is index 6 here; put the off-hand at 6
	inv.items[1].location = 6;
	const off = equippedOffHand(ctx, 0);
	assert.equal(off.slot, 6);
	assert.equal(off.entry.resref, "SW1H02");
	// empty left hand → none
	const empty = equippedOffHand({ inv: makeInventory({ gold: 0 }), slotEffect: [4, 6] }, 0);
	assert.equal(empty.entry, null);
});

function setup(offhand) {
	const game = new Game({ scriptRegistry: registry, rng: () => 0.99 }); // d20 20: always hit
	const mk = (name, x) => {
		const a = new Scriptable({ type: 0, scriptName: name });
		a.stats = new StatTable();
		a.inv = makeInventory({ gold: 0 });
		a.pos = { x, y: 0 };
		a.hp = a.hpMax = 100;
		a.thac0 = 1;
		return a;
	};
	const pc = mk("PC", 0);
	pc.isPC = true;
	pc.weapon = { diceThrown: 1, diceSides: 8, damageBonus: 0, damageType: 3, range: 1 };
	if (offhand)
		pc.offhandWeapon = { diceThrown: 1, diceSides: 8, damageBonus: 0, damageType: 3, range: 1 };
	const foe = mk("FOE", 1);
	game.party.push(pc);
	const map = { actors: [pc, foe], projectiles: [], addProjectile() {}, isVisibleLOS: () => true };
	pc.map = map;
	foe.map = map;
	game.maps = [map];
	const world = Object.create(game);
	world.resolveObject = (ref) => ref ?? null;
	return { pc, foe, world };
}

const attack = (owner, target, world) =>
	registry.actionsByName.get("attack")({
		action: { object: { fields: [target.globalId] }, objects: [target] },
		owner,
		world,
	});

test("two-weapon proficiency stars reduce the off-hand THAC0 penalty", () => {
	// d20 = 5 (rng 0.2): main hand (thac0 1) hits; off-hand misses at +8 (thac0 9)
	// but hits at +2 with 3 stars (thac0 3). Foe defense 0.
	const build = (stars) => {
		const game = new Game({ scriptRegistry: registry, rng: () => 0.2 });
		const mk = (name, x) => {
			const a = new Scriptable({ type: 0, scriptName: name });
			a.stats = new StatTable();
			a.inv = makeInventory({ gold: 0 });
			a.pos = { x, y: 0 };
			a.hp = a.hpMax = 100;
			a.thac0 = 1;
			return a;
		};
		const pc = mk("PC", 0);
		pc.isPC = true;
		pc.weapon = { diceThrown: 1, diceSides: 8, damageBonus: 0, damageType: 3, range: 1 };
		pc.offhandWeapon = { diceThrown: 1, diceSides: 8, damageBonus: 0, damageType: 3, range: 1 };
		pc.stats.seedBase(STAT.PROFICIENCY2WEAPON, stars);
		const foe = mk("FOE", 1);
		game.party.push(pc);
		const map = {
			actors: [pc, foe],
			projectiles: [],
			addProjectile() {},
			isVisibleLOS: () => true,
		};
		pc.map = map;
		foe.map = map;
		game.maps = [map];
		const world = Object.create(game);
		world.resolveObject = (ref) => ref ?? null;
		attack(pc, foe, world);
		return 100 - foe.hp;
	};
	const noProf = build(0);
	const withProf = build(3);
	assert.ok(withProf > noProf, `proficiency lands the off-hand (${withProf} > ${noProf})`);
});

test("an off-hand weapon adds a second swing (more damage than main-only)", () => {
	const single = setup(false);
	attack(single.pc, single.foe, single.world);
	const singleDmg = 100 - single.foe.hp;
	const dual = setup(true);
	attack(dual.pc, dual.foe, dual.world);
	const dualDmg = 100 - dual.foe.hp;
	assert.ok(singleDmg >= 1, "main hand hits");
	assert.ok(dualDmg > singleDmg, `dual wield deals more (${dualDmg} > ${singleDmg})`);
	assert.equal(dual.pc.weapon.diceSides, 8, "main weapon restored after off-hand swing");
	assert.equal(dual.pc.thac0, 1, "thac0 restored after off-hand swing");
});
