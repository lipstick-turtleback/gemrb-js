// Pass-1 recheck follow-up (round 270): DelMap CanFree() guard (Map.cpp:2607). A map
// holding protected actors cannot be evicted: IsInExtendedParty (Actor.cpp:11353,
// IE_EA <= EA_FAMILIAR || InParty), IF_USEEXIT, MC_LIMBO_CREATURE. The AF_CHASE +
// cutscene-runner limbs are unported. #evict only removes CanFree maps.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	EA,
	Game,
	IF_USEEXIT,
	MC_LIMBO_CREATURE,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const makeActor = (allegiance) => {
	const a = new Scriptable({ scriptName: "ACTOR" });
	a.stats = new StatTable();
	a.allegiance = allegiance;
	return a;
};
const setup = (opts = {}) => {
	const game = new Game({ rng: () => 0.5, ...opts });
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	return { game, map };
};

test("canFree is true for a map with only hostile actors", () => {
	const { game, map } = setup();
	map.addActor(makeActor(EA.ENEMY), game);
	assert.equal(map.canFree(game), true);
});

test("canFree is false for a map with a party member", () => {
	const { game, map } = setup();
	const pc = makeActor(EA.PC);
	map.addActor(pc, game);
	game.party.push(pc);
	assert.equal(map.canFree(game), false);
});

test("canFree is false for a familiar-EA actor (extended party)", () => {
	const { game, map } = setup();
	map.addActor(makeActor(EA.FAMILIAR), game);
	assert.equal(map.canFree(game), false, "IE_EA <= EA_FAMILIAR");
});

test("canFree is false for an IF_USEEXIT actor", () => {
	const { game, map } = setup();
	const a = makeActor(EA.ENEMY);
	a.internalFlags = IF_USEEXIT;
	map.addActor(a, game);
	assert.equal(map.canFree(game), false);
});

test("canFree is false for an MC_LIMBO_CREATURE actor", () => {
	const { game, map } = setup();
	const a = makeActor(EA.ENEMY);
	a.stats.setBase(STAT.MC_FLAGS, MC_LIMBO_CREATURE);
	map.addActor(a, game);
	assert.equal(map.canFree(game), false);
});

test("#evict retains a non-CanFree map and evicts a CanFree one", () => {
	const game = new Game({ rng: () => 0.5, maxMapsLoaded: 1 });
	// currentMap is the LAST map (addMap makes each new map current), so the
	// CanFree victim must be added before the final current map.
	const guarded = new AreaMap({ id: "GUARDED" });
	const pc = makeActor(EA.PC);
	guarded.addActor(pc, game);
	game.party.push(pc); // guarded is non-CanFree
	game.addMap(guarded);
	const free = new AreaMap({ id: "FREE" });
	free.addActor(makeActor(EA.ENEMY), game); // free is CanFree
	game.addMap(free);
	const current = new AreaMap({ id: "CUR" });
	game.addMap(current); // over the limit → evict the CanFree non-current map
	assert.ok(game.maps.includes(guarded), "non-CanFree map retained");
	assert.ok(!game.maps.includes(free), "CanFree map evicted");
	assert.equal(game.currentMap, current);
});
