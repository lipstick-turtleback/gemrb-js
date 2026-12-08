// Round 665 (Batch 288): Game.h inline accessors.
// Faithful pins for GetNPCCount (Game.h:312), IsBeastKnown/SetBeastKnown
// (Game.h:386–399), GetFormation (Game.h:400–406), GetLoadedMapCount
// (Game.h:436), PartyHasInfravision (Game.h:462), Get/SetTimestopOwner
// (Game.h:478–479).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BESTIARY_SIZE, Game } from "../src/index.js";

test("GetNPCCount (Game.h:312) / GetLoadedMapCount (Game.h:436)", () => {
	const g = new Game();
	assert.equal(g.getNPCCount(), 0);
	g.npcs = [{}, {}, {}];
	assert.equal(g.getNPCCount(), 3);
	assert.equal(g.getLoadedMapCount(), 0);
	g.maps = [{}, {}];
	assert.equal(g.getLoadedMapCount(), 2);
});

test("IsBeastKnown / SetBeastKnown: bestiary flags, bounds-checked (Game.h:386–399)", () => {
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

test("GetFormation: selected index, >4 → 0 (Game.h:400–406)", () => {
	const g = new Game();
	g.formations = [10, 20, 30, 40, 50];
	g.whichFormation = 2;
	assert.equal(g.getFormation(), 30);
	g.whichFormation = 0;
	assert.equal(g.getFormation(), 10);
	g.whichFormation = 5;
	assert.equal(g.getFormation(), 0, "index > 4 → 0");
});

test("PartyHasInfravision (Game.h:462)", () => {
	const g = new Game();
	assert.equal(g.partyHasInfravision(), false);
	g.hasInfra = true;
	assert.equal(g.partyHasInfravision(), true);
});

test("Get/SetTimestopOwner (Game.h:478–479)", () => {
	const g = new Game();
	assert.equal(g.getTimestopOwner(), null);
	const owner = { id: 1 };
	g.setTimestopOwner(owner);
	assert.equal(g.getTimestopOwner(), owner);
	g.setTimestopOwner(null);
	assert.equal(g.getTimestopOwner(), null);
});
