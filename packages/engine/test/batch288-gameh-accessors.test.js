// Round 665 (Batch 288): Game.h inline accessors.
// Faithful pins for GetNPCCount (Game.h:313), IsBeastKnown/SetBeastKnown
// (Game.h:387–400), GetFormation (Game.h:401–407), GetLoadedMapCount
// (Game.h:438), PartyHasInfravision (Game.h:464), Get/SetTimestopOwner
// (Game.h:480–481).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BESTIARY_SIZE, Game } from "../src/index.js";

test("GetNPCCount (Game.h:313) / GetLoadedMapCount (Game.h:438)", () => {
	const g = new Game();
	assert.equal(g.getNPCCount(), 0);
	g.npcs = [{}, {}, {}];
	assert.equal(g.getNPCCount(), 3);
	assert.equal(g.getLoadedMapCount(), 0);
	g.maps = [{}, {}];
	assert.equal(g.getLoadedMapCount(), 2);
});

test("IsBeastKnown / SetBeastKnown: bestiary flags, bounds-checked (Game.h:387–400)", () => {
	const g = new Game();
	assert.equal(g.beasts.length, BESTIARY_SIZE);
	assert.equal(g.isBeastKnown(5), false);
	g.setBeastKnown(5);
	assert.equal(g.isBeastKnown(5), true);
	assert.equal(g.isBeastKnown(6), false);
	// out of range is a safe no-op / false
	assert.equal(g.isBeastKnown(BESTIARY_SIZE), false);
	g.setBeastKnown(BESTIARY_SIZE); // must not throw or grow the array
	assert.equal(g.beasts.length, BESTIARY_SIZE);
	assert.equal(g.isBeastKnown(BESTIARY_SIZE + 100), false);
});

test("GetFormation: selected index, >4 → 0 (Game.h:401–407)", () => {
	const g = new Game();
	g.formations = [10, 20, 30, 40, 50];
	g.whichFormation = 2;
	assert.equal(g.getFormation(), 30);
	g.whichFormation = 0;
	assert.equal(g.getFormation(), 10);
	g.whichFormation = 5;
	assert.equal(g.getFormation(), 0, "index > 4 → 0");
});

test("PartyHasInfravision (Game.h:464)", () => {
	const g = new Game();
	assert.equal(g.partyHasInfravision(), false);
	g.hasInfra = true;
	assert.equal(g.partyHasInfravision(), true);
});

test("Get/SetTimestopOwner (Game.h:480–481)", () => {
	const g = new Game();
	assert.equal(g.getTimestopOwner(), null);
	const owner = { id: 1 };
	g.setTimestopOwner(owner);
	assert.equal(g.getTimestopOwner(), owner);
	g.setTimestopOwner(null);
	assert.equal(g.getTimestopOwner(), null);
});
