// Pass-1 recheck follow-up (round 274): Game::MoveFamiliars (Game.cpp:2597). On a rest
// time-skip in an AT_DAYNIGHT area, familiars (EA_FAMILIAR) teleport to the protagonist
// via MoveBetweenAreasCore. The sim has no NPCs list, so it scans every loaded map's
// actors for allegiance === EA.FAMILIAR (upstream GetBase(IE_EA)). Wired into
// advanceTime's >= 1h limb after AutoLockDoors.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AREA_TYPE } from "@grb/core";
import { AreaMap, EA, Game, Scriptable, StatTable } from "@grb/sim";

const makeActor = (name, allegiance) => {
	const a = new Scriptable({ scriptName: name });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	a.allegiance = allegiance;
	a.pos = { x: 0, y: 0 };
	return a;
};
const setup = () => {
	// maxMapsLoaded must hold both maps: the default 1 would evict the source
	// map on addMap(dest), and an evicted map's familiar is out of this.maps.
	const game = new Game({ rng: () => 0.5, maxMapsLoaded: 2 });
	const source = new AreaMap({ id: "SRC" });
	const dest = new AreaMap({ id: "DST" });
	game.addMap(source);
	game.addMap(dest); // dest is currentMap (last added)
	return { game, source, dest };
};

test("moveFamiliars teleports a familiar to the target area and point", () => {
	const { game, source, dest } = setup();
	const familiar = makeActor("FAMILIAR", EA.FAMILIAR);
	source.addActor(familiar, game);
	game.moveFamiliars(dest.id, { x: 100, y: 100 }, -1);
	assert.equal(familiar.map, dest, "familiar moved to the target area");
	assert.deepEqual(familiar.pos, { x: 100, y: 100 }, "familiar at the target point");
});

test("moveFamiliars leaves non-familiars alone", () => {
	const { game, source, dest } = setup();
	const npc = makeActor("NPC", EA.NEUTRAL);
	const pc = makeActor("PC", EA.PC);
	source.addActor(npc, game);
	source.addActor(pc, game);
	game.moveFamiliars(dest.id, { x: 100, y: 100 }, -1);
	assert.equal(npc.map, source, "neutral NPC not moved");
	assert.equal(pc.map, source, "PC not moved");
});

test("advanceTime >= 1h moves the familiar on an AT_DAYNIGHT area", () => {
	const { game, source, dest } = setup();
	dest.areaType = AREA_TYPE.DAYNIGHT;
	const pc = makeActor("PC", EA.PC);
	dest.addActor(pc, game);
	game.party.push(pc);
	const familiar = makeActor("FAMILIAR", EA.FAMILIAR);
	source.addActor(familiar, game);
	game.advanceTime(game.time.hourSize);
	assert.equal(familiar.map, dest, "rest skip teleports the familiar");
});

test("advanceTime >= 1h does not move the familiar on a non-DAYNIGHT area", () => {
	const { game, source, dest } = setup();
	dest.areaType = 0; // not AT_DAYNIGHT
	const pc = makeActor("PC", EA.PC);
	dest.addActor(pc, game);
	game.party.push(pc);
	const familiar = makeActor("FAMILIAR", EA.FAMILIAR);
	source.addActor(familiar, game);
	game.advanceTime(game.time.hourSize);
	assert.equal(familiar.map, source, "no teleport without AT_DAYNIGHT");
});
