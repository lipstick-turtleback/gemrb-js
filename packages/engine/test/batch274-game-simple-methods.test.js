// Simplest-leaf Game methods (round 649): saved/plane locations, SetExpansion,
// IsTargeted, ResetPartyCommentTimes, StartRainOrSnow.
// Port of core/Game.cpp:1129–1163,2360,2606,2456,2311.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, IE } from "../src/index.js";

const mkPC = (o = {}) => ({
	objects: { LastTarget: 0, LastSpellTarget: 0 },
	getStat: () => 0,
	services: {},
	...o,
});

test("saved/plane location accessors (Game.cpp:1129–1163)", () => {
	const g = new Game();
	g.pcs = [mkPC(), mkPC()];
	assert.equal(g.getSavedLocationCount(), 0);
	const e = g.getSavedLocationEntry(1);
	assert.deepEqual(e, { area: "", x: 0, y: 0 });
	assert.equal(g.getSavedLocationCount(), 2, "grew to index 1");
	assert.equal(g.getSavedLocationEntry(5), null, "beyond party size");
	e.area = "AR01";
	assert.equal(g.getSavedLocationEntry(1).area, "AR01");
	g.clearSavedLocations();
	assert.equal(g.getSavedLocationCount(), 0);
	g.getPlaneLocationEntry(0);
	g.clearPlaneLocations();
	assert.equal(g.planepositions.length, 0);
});

test("SetExpansion only upgrades + fires event (Game.cpp:2360)", () => {
	const flags = [];
	const g = new Game({ setEventFlag: (f) => flags.push(f) });
	g.setExpansion(5);
	assert.equal(g.expansion, 5);
	assert.deepEqual(flags, [512]);
	g.setExpansion(3); // downgrade ignored
	assert.equal(g.expansion, 5);
	assert.equal(flags.length, 1, "no event on downgrade");
	g.setExpansion(0); // 0 still fires the event
	assert.equal(flags.length, 2);
});

test("IsTargeted (Game.cpp:2606–2619): PCs + controllable NPCs", () => {
	const g = new Game();
	g.pcs = [mkPC({ objects: { LastTarget: 7, LastSpellTarget: 0 } })];
	assert.equal(g.isTargeted(7), true);
	assert.equal(g.isTargeted(8), false);
	// controllable NPC (EA <= EA_CONTROLLABLE)
	g.npcs = [
		mkPC({ objects: { LastTarget: 9, LastSpellTarget: 0 }, getStat: () => IE.EA_CONTROLLABLE }),
	];
	assert.equal(g.isTargeted(9), true);
	// non-controllable NPC ignored
	g.npcs = [
		mkPC({
			objects: { LastTarget: 10, LastSpellTarget: 0 },
			getStat: () => IE.EA_CONTROLLABLE + 1,
		}),
	];
	assert.equal(g.isTargeted(10), false);
});

test("ResetPartyCommentTimes (Game.cpp:2456) / StartRainOrSnow (Game.cpp:2311)", () => {
	let resets = 0;
	const g = new Game();
	g.pcs = [mkPC({ resetCommentTime: () => resets++ })]; // Actor::ResetCommentTime
	g.resetPartyCommentTimes();
	assert.equal(resets, 1);
	// StartRainOrSnow sets the weather bits and the rain particles (Game.cpp:2311–2358)
	const g2 = new Game();
	g2.startRainOrSnow(false, 1 /* WB_RAIN */);
	assert.ok(g2.weatherBits & 1, "rain bit");
	assert.ok(g2.weatherBits & 0x200, "WB_HASWEATHER");
	assert.equal(g2.weather.type, 1 /* SP_TYPE_LINE */);
	assert.equal(g2.weather.path, 3 /* SP_PATH_RAIN */);
	// conditional: already raining → no change
	g2.weather.setPhase(1);
	g2.startRainOrSnow(true, 1);
	assert.equal(g2.weather.phase, 1, "conditional skip when already raining");
});
