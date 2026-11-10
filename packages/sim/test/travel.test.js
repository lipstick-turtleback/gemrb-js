// ARE travel regions (are_v1 Regions type 2) mount on the map and answer
// point queries; the point-in-polygon is GemRB's AreaScript crossing check.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { PATH_MAP_FLAGS } from "@grb/core";

import { EA, STATE_STUNNED } from "../src/constants.js";
import { Game } from "../src/game.js";
import { AreaMap } from "../src/map.js";
import { Movable } from "../src/movable.js";
import { Scriptable } from "../src/scriptable.js";
import { Searchmap } from "../src/searchmap.js";

const L = [
	{ x: 0, y: 0 },
	{ x: 10, y: 0 },
	{ x: 10, y: 10 },
	{ x: 5, y: 10 },
	{ x: 5, y: 5 },
	{ x: 0, y: 5 },
];

test("findTravelTarget picks the region containing the point", () => {
	const map = new AreaMap();
	map.travelRegions.push({ name: "Tran", dest: "AR0602", entrance: "Exit0601", polygon: L });
	assert.deepEqual(map.findTravelTarget({ x: 2, y: 2 }), {
		name: "Tran",
		dest: "AR0602",
		entrance: "Exit0601",
		polygon: L,
	});
});

test("findTravelTarget misses the L-shape notch and outside space", () => {
	const map = new AreaMap();
	map.travelRegions.push({ name: "Tran", dest: "X", entrance: "", polygon: L });
	assert.equal(map.findTravelTarget({ x: 2, y: 7 }), null); // notch
	assert.equal(map.findTravelTarget({ x: -1, y: 8 }), null); // outside
	assert.equal(map.findTravelTarget({ x: 11, y: 5 }), null);
});

test("an empty map has no travel targets", () => {
	assert.equal(new AreaMap().findTravelTarget({ x: 0, y: 0 }), null);
});

test("a whole-party exit requires the living party to gather and be able to move", () => {
	const game = new Game();
	const area = new AreaMap();
	const elsewhere = new AreaMap();
	const companion = new Scriptable();
	companion.allegiance = EA.PC;
	area.addActor(companion, game);
	game.party.push(companion);
	companion.pos = { x: 401, y: 0 };
	const exit = { x: 0, y: 0 };
	assert.equal(game.canTravelTogether(area, exit), false);
	companion.x = 400;
	assert.equal(game.canTravelTogether(area, exit), true);
	companion.state = STATE_STUNNED;
	assert.equal(game.canTravelTogether(area, exit), false);
	companion.state = 0;
	assert.equal(game.canTravelTogether(elsewhere, exit), false);
	companion.allegiance = EA.ENEMY;
	assert.equal(game.canTravelTogether(area, exit), false);
});

test("moving an existing actor clears its source footprint and preserves its identity and actions", () => {
	const grid = () =>
		new Searchmap({
			width: 16,
			height: 1,
			flags: new Uint8Array(16).fill(PATH_MAP_FLAGS.PASSABLE),
		});
	const game = new Game();
	const from = game.addMap(new AreaMap({ id: "FROM", searchmap: grid() }));
	const to = new AreaMap({ id: "TO", searchmap: grid() });
	const pc = new Scriptable();
	pc.isPC = true;
	pc.movementRate = 15;
	pc.pos = { x: 8, y: 6 };
	pc.movable = new Movable({ actor: pc, map: from });
	from.addActor(pc, game);
	game.party.push(pc);
	const pcId = pc.globalId;
	const areaId = from.globalId;
	assert.equal(pc.movable.walkTo({ x: 184, y: 6 }), true);
	game.advanceTicks(6);
	assert.equal(pc.movable.inMove, true);
	const { cx, cy } = from.searchmap.cellFromPixels(pc.x, pc.y);
	assert.equal(from.searchmap.cellFlags(cx, cy) & PATH_MAP_FLAGS.PC, PATH_MAP_FLAGS.PC);
	pc.queueActions([{ id: 1 }], game);
	const queued = pc.actionQueue[0];
	from.moveActorTo(pc, to, { pos: { x: 56, y: 6 }, face: 12 });
	game.addMap(to);
	assert.equal(pc.globalId, pcId);
	assert.equal(pc.map, to);
	assert.equal(pc.areaId, "TO");
	assert.equal(pc.facing, 12);
	assert.equal(pc.actionQueue[0], queued);
	assert.equal(pc.movable.map, to);
	assert.equal(pc.movable.destination, null);
	assert.deepEqual(from.actors, []);
	assert.equal(from.searchmap.stamps.size, 0, "no footprint leaked from previous steps");
	assert.deepEqual(to.actors, [pc]);
	assert.equal(to.searchmap.cellFlags(3, 0) & PATH_MAP_FLAGS.PC, PATH_MAP_FLAGS.PC);
	to.moveActorTo(pc, from, { pos: { x: 24, y: 6 } });
	game.addMap(from);
	assert.equal(from.globalId, areaId);
	assert.equal(pc.facing, 12, "unspecified arrival facing preserves orientation");
	assert.deepEqual(game.maps, [from]);
	assert.deepEqual(game.party, [pc]);
});
