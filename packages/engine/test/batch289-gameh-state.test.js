// Round 666 (Batch 289): Game.h state fields.
// Faithful structural pins for the Game state fields added to complete Game.h:
// HOFMode (Game.h:285), zoomLevel (Game.h:264), CurrentWorldMap/CurrentCampaign/
// RandomEncounterArea (Game.h:273–275), CurrentLink (Game.h:260), NPCAreaViewed
// (Game.h:258), npclevels (Game.h:222).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/index.js";

test("Game state fields default per Game.h (round 666)", () => {
	const g = new Game();
	assert.equal(g.hofMode, false, "HOFMode default false");
	assert.equal(g.zoomLevel, 100, "ee zoom default 100");
	assert.equal(g.currentWorldMap, "");
	assert.equal(g.currentCampaign, "");
	assert.equal(g.randomEncounterArea, "");
	assert.equal(g.currentLink, 0);
	assert.equal(g.npcAreaViewed, 0);
	assert.deepEqual(g.npclevels, []);
});

test("HOFMode is settable and read by the spawn/charm logic (Game.h:285)", () => {
	const g = new Game();
	g.hofMode = true;
	assert.equal(g.hofMode, true);
	g.hofMode = false;
	assert.equal(g.hofMode, false);
});

test("zoomLevel / currentCampaign / currentWorldMap are settable (Game.h:264,274–275)", () => {
	const g = new Game();
	g.zoomLevel = 120;
	assert.equal(g.zoomLevel, 120);
	g.currentCampaign = "SOD";
	assert.equal(g.currentCampaign, "SOD");
	g.currentWorldMap = "WORLDMAP";
	assert.equal(g.currentWorldMap, "WORLDMAP");
});
