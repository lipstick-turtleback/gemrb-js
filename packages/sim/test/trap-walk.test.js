// Round 285: walk-triggered traps — InfoPoint::Entered (InfoPoint.cpp:185–211),
// the ST_PROXIMITY trap-region arm wired into the map tick. An actor standing in
// a trapped region springs it (TRAP_NPC XOR extended-party, IF_INTRAP guard,
// disarm exemption); the triggers land on the region's scriptable.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	EA,
	Game,
	IF_INTRAP,
	Scriptable,
	STAT,
	StatTable,
	TRAP_NPC,
	TRIGGER_ENTERED,
	TRIGGER_TRAP_TRIGGERED,
} from "@grb/sim";

const setup = ({ flags = 0, trapped = 1 } = {}) => {
	const g = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "ARTRAP" });
	g.addMap(map);
	const owner = new Scriptable({ type: 5, globalId: 999, scriptName: "Trap01" });
	owner.map = map;
	const trap = {
		type: 1,
		name: "Trap01",
		trapped,
		flags,
		script: "trap01",
		globalId: 999,
		bbox: { x: 100, y: 100, w: 50, h: 50 },
		polygon: null,
		scriptable: owner,
	};
	map.infoPoints.push(trap);
	return { g, map, trap, owner };
};
const actorAt = (x, y, { isPC = true, ea = EA.PC } = {}) => {
	const a = new Scriptable({ scriptName: "A", globalId: 5 });
	a.stats = new StatTable();
	a.stats.setBase(STAT.EA, ea);
	a.isPC = isPC;
	a.pos = { x, y };
	a.hp = a.hpMax = 20;
	return a;
};
const sprung = (owner) => owner.triggers.some((t) => t.id === TRIGGER_TRAP_TRIGGERED);

test("a party actor stepping into a trapped region springs it", () => {
	const { g, map, trap, owner } = setup();
	const a = actorAt(120, 120);
	map.checkTrapRegions(a, g);
	assert.equal(sprung(owner), true);
	assert.equal(trap.trapped, 0, "trap spent");
	assert.ok(a.internalFlags & IF_INTRAP, "IF_INTRAP set");
	assert.ok(owner.triggers.some((t) => t.id === TRIGGER_ENTERED));
});

test("an actor outside the region does not spring it", () => {
	const { g, map, trap, owner } = setup();
	const a = actorAt(500, 500);
	map.checkTrapRegions(a, g);
	assert.equal(sprung(owner), false);
	assert.equal(trap.trapped, 1);
});

test("a non-party NPC does not spring a normal (party) trap", () => {
	const { g, map, owner } = setup();
	const a = actorAt(120, 120, { isPC: false, ea: EA.ENEMY });
	map.checkTrapRegions(a, g);
	assert.equal(sprung(owner), false);
});

test("a non-party NPC springs a TRAP_NPC trap", () => {
	const { g, map, owner } = setup({ flags: TRAP_NPC });
	const a = actorAt(120, 120, { isPC: false, ea: EA.ENEMY });
	map.checkTrapRegions(a, g);
	assert.equal(sprung(owner), true);
});

test("IF_INTRAP prevents re-triggering while the actor stays in the region", () => {
	const { g, map, owner } = setup({ flags: TRAP_NPC }); // repeating-style: stays trapped? no — spent
	const a = actorAt(120, 120);
	map.checkTrapRegions(a, g);
	const count = owner.triggers.filter((t) => t.id === TRIGGER_TRAP_TRIGGERED).length;
	map.checkTrapRegions(a, g); // still in the region, IF_INTRAP set
	assert.equal(owner.triggers.filter((t) => t.id === TRIGGER_TRAP_TRIGGERED).length, count);
});

test("leaving the region clears IF_INTRAP", () => {
	const { g, map } = setup();
	const a = actorAt(120, 120);
	map.checkTrapRegions(a, g);
	assert.ok(a.internalFlags & IF_INTRAP);
	a.pos = { x: 500, y: 500 };
	map.checkTrapRegions(a, g);
	assert.equal(a.internalFlags & IF_INTRAP, 0);
});

test("disarming this trap exempts the actor from springing it", () => {
	const { g, map, owner } = setup();
	const a = actorAt(120, 120);
	a.disarmingTrap = 999; // the trap's globalId
	map.checkTrapRegions(a, g);
	assert.equal(sprung(owner), false);
});

test("an untrapped region does not fire", () => {
	const { g, map, owner } = setup({ trapped: 0 });
	const a = actorAt(120, 120);
	map.checkTrapRegions(a, g);
	assert.equal(sprung(owner), false);
});

test("the map tick springs a trap under a moving actor", () => {
	const { g, map, trap, owner } = setup();
	const a = actorAt(120, 120);
	map.addActor(a, g);
	g.party.push(a);
	map.updateScripts(g);
	assert.equal(sprung(owner), true);
	assert.equal(trap.trapped, 0);
});
