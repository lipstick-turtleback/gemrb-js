// r1775 — Game's restmov tables are built once at construction (Game.cpp:86–97):
// restmovies / daymovies / nightmovies, eight slots each, every slot pre-filled
// with "********" by upstream's std::fill. Before this round only restmovies was
// built and the two getters re-queried the 2DA on every call, so a host that
// swaps the table (or a game without it) saw a different answer than upstream.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { Game } from "../src/core/Game.js";
import { GameData } from "../src/core/GameData.js";
import { AreaMap } from "../src/core/Map.js";
import { Table } from "../src/core/Table.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

const RESTMOV = new Table(
	"2DA V1.0\n*\nREST DAY NIGHT\nDEFAULT camp daymv0 nightmv0\nCITY inn daymv nightmv\nFOREST forest dayfor nightfor",
);

test("the three restmov columns become eight-slot arrays at construction", () => {
	const game = new Game({
		gameData: new GameData({ loadTable: (n) => (n === "restmov" ? RESTMOV : null) }),
	});
	assert.equal(game.restmovies.length, 8);
	assert.deepEqual(game.restmovies.slice(0, 3), ["camp", "inn", "forest"]);
	assert.deepEqual(game.daymovies.slice(0, 3), ["daymv0", "daymv", "dayfor"]);
	assert.deepEqual(game.nightmovies.slice(0, 3), ["nightmv0", "nightmv", "nightfor"]);
	// upstream std::fill: the rows a short table does not provide stay inert
	assert.deepEqual(game.restmovies.slice(3), [
		"********",
		"********",
		"********",
		"********",
		"********",
	]);
});

test("a game without restmov.2da keeps every slot at the ******** default", () => {
	const game = new Game({ gameData: new GameData({ loadTable: () => null }) });
	assert.deepEqual(game.restmovies, new Array(8).fill("********"));
	assert.deepEqual(game.daymovies, new Array(8).fill("********"));
	assert.deepEqual(game.nightmovies, new Array(8).fill("********"));
	const map = new AreaMap("nowhere", null, { AreaType: AREA_TYPE.CITY });
	assert.equal(game.getDayNightMovie(map, true), "********");
	assert.equal(game.getRestMovie(1, map), "********");
});

test("the getters read the construction-time arrays, not the table", () => {
	const game = new Game({
		gameData: new GameData({ loadTable: (n) => (n === "restmov" ? RESTMOV : null) }),
	});
	const city = new AreaMap("city", null, { AreaType: AREA_TYPE.CITY });
	assert.equal(game.getDayNightMovie(city, true), "nightmv", "day → nightmovies (Game.cpp:1508)");
	assert.equal(game.getDayNightMovie(city, false), "daymv", "night → daymovies (Game.cpp:1510)");
	// a direct dream index reads restmovies without an area split
	assert.equal(game.getRestMovie(1, city), "inn");
	// rewrite the live arrays: a getter that re-queried the 2DA would ignore this
	game.nightmovies[1] = "patched";
	assert.equal(game.getDayNightMovie(city, true), "patched");
});

test("GetDream still prefers the area's own Dream block over restmovies", () => {
	const game = new Game({
		gameData: new GameData({ loadTable: (n) => (n === "restmov" ? RESTMOV : null) }),
	});
	const camp = new AreaMap("camp", null, {
		area: { dream1: "nightare", dream2: "dayare", areaType: AREA_TYPE.FOREST },
	});
	game.gameTime = 0;
	assert.equal(game.getDream(camp), "nightare", "night half of area->Dream (Game.cpp:1699)");
	game.gameTime = game.time.hour_size * 12;
	assert.equal(game.getDream(camp), "dayare", "day half");
	const forest = new AreaMap("forest", null, { AreaType: AREA_TYPE.FOREST });
	assert.equal(game.getDream(forest), "forest", "area-type row of restmovies");
});

test("a rest with no current area logs once and plays no movie (rule 12 port addition)", () => {
	const game = new Game({ gameData: new GameData({ loadTable: () => null }) });
	assert.equal(game.getDream(null), "", "upstream would dereference the null Map (Game.cpp:1694)");
	assert.equal(game.getDream(undefined), "", "still no throw on the second call");
	assert.equal(
		game.getDream({ AreaType: AREA_TYPE.DUNGEON }),
		"********",
		"a real area answers again",
	);
});
