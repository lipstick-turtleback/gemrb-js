// Round 298: pcf_gold (Actor.cpp:1277–1287) + Game::AddGold — a party member
// auto-donates their carried gold to the party pool (a GemRB convenience); the
// gold is read from the BASE stat and zeroed. UseAsLibrary disables it. Wired via
// the round-296 PCF post-change loop (game.pcfRegistry).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, pcfGold, refreshActorEffects, Scriptable, STAT, StatTable } from "@grb/sim";

const makeActor = ({ gold = 0, isPC = true } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.GOLD, gold);
	a.isPC = isPC;
	return a;
};

test("addGold adds to the party pool", () => {
	const g = new Game({ rng: () => 0.5 });
	g.addGold(50);
	assert.equal(g.partyGold, 50);
	g.addGold(25);
	assert.equal(g.partyGold, 75);
});

test("addGold clamps the pool at 0", () => {
	const g = new Game({ rng: () => 0.5 });
	g.addGold(10);
	g.addGold(-50);
	assert.equal(g.partyGold, 0);
});

test("addGold 0 is a no-op", () => {
	const g = new Game({ rng: () => 0.5 });
	g.addGold(10);
	g.addGold(0);
	assert.equal(g.partyGold, 10);
});

test("pcfGold donates the member's gold to the pool and zeroes it", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ gold: 100 });
	pcfGold(a, 0, 100, g);
	assert.equal(g.partyGold, 100);
	assert.equal(a.stats.getBase(STAT.GOLD), 0);
});

test("pcfGold skips a non-party actor", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ gold: 100, isPC: false });
	pcfGold(a, 0, 100, g);
	assert.equal(g.partyGold, 0);
	assert.equal(a.stats.getBase(STAT.GOLD), 100);
});

test("pcfGold is disabled under useAsLibrary", () => {
	const g = new Game({ rng: () => 0.5 });
	g.useAsLibrary = true;
	const a = makeActor({ gold: 100 });
	pcfGold(a, 0, 100, g);
	assert.equal(g.partyGold, 0);
	assert.equal(a.stats.getBase(STAT.GOLD), 100);
});

test("pcfGold fires through the PCF post-change loop on a gold change", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ gold: 75 }); // base 75
	a.stats.setModifiedRaw(STAT.GOLD, 0); // pre-recompute modified 0
	g.pcfRegistry = new Map([[STAT.GOLD, pcfGold]]);
	// resetStats snapshots modified(0) → prevStats, modified = base(75); the PCF
	// loop sees 75 != 0 and donates the base gold.
	refreshActorEffects(a, g);
	assert.equal(g.partyGold, 75);
	assert.equal(a.stats.getBase(STAT.GOLD), 0);
});
