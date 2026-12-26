// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { moveBetweenAreasCore } from "../src/core/GameScript/GSUtils.js";
import {
	ActorSearchMapData,
	adjustPosition,
	adjustPositionDirected,
	blockSearchMapFor,
	clearSearchMapFor,
	getBlockedInRadiusTile,
	getBlockedTile,
	gridRayCast,
	isVisibleLOS,
	isWalkableTo,
} from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	GA,
	Game,
	IE,
	Orient,
	Point,
	SearchmapPoint,
	Size,
	TileMap,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const cell = (x, y) => new SearchmapPoint(x, y);
const terrain = (width, height, fill = F.PASSABLE) => ({
	width,
	height,
	flags: new Uint8Array(width * height).fill(fill),
});

test("terrain queries apply travel, door and actor fixups while retaining raw flags", () => {
	const props = makeTileProps({
		width: 6,
		height: 1,
		flags: [
			F.TRAVEL,
			F.TRAVEL | F.PC,
			F.PASSABLE | F.DOOR_IMPASSABLE,
			F.PASSABLE | F.DOOR_OPAQUE | F.NPC,
			F.NO_SEE,
			F.PASSABLE | F.SIDEWALL,
		],
	});
	assert.deepEqual(
		Array.from({ length: 6 }, (_, x) => getBlockedTile(props, cell(x, 0))),
		[
			F.TRAVEL | F.PASSABLE,
			F.TRAVEL | F.PC,
			F.DOOR_IMPASSABLE,
			F.SIDEWALL,
			F.NO_SEE,
			F.PASSABLE | F.SIDEWALL,
		],
	);
	assert.equal(getBlockedInRadiusTile(props, cell(5, 0), 2), F.SIDEWALL);
	assert.equal(props.querySearchMap(cell(-1, 0)), F.IMPASSABLE);
	assert.equal(props.querySearchMap(cell(6, 0)), F.IMPASSABLE);
});

test("footprints paint walkable spans only, and clearing restores an overlapping actor", () => {
	const decoded = terrain(9, 9);
	const map = new AreaMap("area", new TileMap(), { tileProps: makeTileProps(decoded) });
	map.tileProps.paintSearchMap(cell(3, 3), F.SIDEWALL);
	map.tileProps.paintSearchMap(cell(3, 4), F.TRAVEL);
	const pc = new Actor({ InParty: 1 });
	const npc = new Actor();
	pc.circleSize = npc.circleSize = 2;
	pc.setBase(IE.IE_EA, IE.EA_PC);
	npc.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	pc.setPos(cell(4, 4).toNavmapCenter());
	npc.setPos(cell(5, 4).toNavmapCenter());
	map.addActor(npc, true);
	map.addActor(pc, true);
	assert.equal(map.tileProps.querySearchMap(cell(3, 3)), F.SIDEWALL);
	assert.equal(map.tileProps.querySearchMap(cell(3, 4)), F.TRAVEL | F.PC);
	assert.equal(map.getBlockedTile(cell(5, 4)), F.PC);
	assert.equal(decoded.flags[4 * 9 + 5], F.PASSABLE);
	map.removeActor(pc);
	assert.equal(map.getBlockedTile(cell(5, 4)), F.NPC);
	assert.equal(map.getBlockedTile(cell(3, 4)), F.TRAVEL | F.PASSABLE);
});

test("live search-map restore filters nearby valid blockers and preserves area order", () => {
	const props = makeTileProps(terrain(60, 3));
	const pos = (x, y = 1) => cell(x, y).toNavmapCenter();
	const game = {};
	const validations = [];
	const actor = (x, { pc = false, blocks = true, valid = true, y = 1 } = {}) => ({
		Pos: pos(x, y),
		SMPos: cell(x, y),
		circleSize: 2,
		isPC: () => pc,
		blocksSearchMap: () => blocks,
		validTarget: (flags, los, currentGame) => {
			validations.push({ flags, los, currentGame });
			return valid;
		},
	});
	const mover = actor(5, { pc: true });
	const neighbour = actor(6);
	neighbour.circleSize = 1;
	const nonblocking = actor(5, { pc: true, blocks: false });
	const invalid = actor(5, { pc: true, valid: false });
	const far = actor(59);
	blockSearchMapFor(props, mover);
	blockSearchMapFor(props, neighbour);

	clearSearchMapFor(props, [mover, neighbour, nonblocking, invalid, far], mover, game);

	assert.equal(props.querySearchMap(cell(5, 1)), F.PASSABLE, "the instigator stays clear");
	assert.equal(
		props.querySearchMap(cell(6, 1)),
		F.PASSABLE | F.NPC,
		"the overlapping valid neighbour is restored",
	);
	assert.equal(props.querySearchMap(cell(4, 1)), F.PASSABLE);
	assert.equal(props.querySearchMap(cell(59, 1)), F.PASSABLE, "distant actors are not restored");
	assert.ok(validations.some((entry) => entry.currentGame === game && entry.los === null));
	assert.ok(
		validations.every((entry) => entry.flags === (GA.NO_DEAD | GA.NO_LOS | GA.NO_UNSCHEDULED)),
	);
	assert.equal(validations.length, 4, "the distant actor is excluded before ValidTarget");
});

test("snapshot search-map restore honors blocking state, identity and the pixel radius", () => {
	const props = makeTileProps(terrain(60, 3));
	const pos = (x, y = 1) => new Point(x * 16 + 8, y * 12 + 6);
	const data = (identity, x, { pc = false, blocks = true, size = 2, y = 1 } = {}) => ({
		identity,
		pos: pos(x, y),
		smPos: cell(x, y),
		circleSize: size,
		isPC: pc,
		blocksSearchMap: blocks,
	});
	const mover = data("mover", 5, { pc: true });
	const neighbour = data("neighbour", 6, { size: 1 });
	const nonblocking = data("ghost", 5, { pc: true, blocks: false });
	const instigatorEcho = data("mover", 7, { pc: true, size: 1 });
	const far = data("far", 59, { size: 1 });
	for (const actor of [mover, neighbour, nonblocking]) {
		props.paintSearchMap(actor.smPos, actor.circleSize, actor.isPC ? F.PC : F.NPC);
	}

	clearSearchMapFor(
		props,
		[mover, neighbour, nonblocking, instigatorEcho, far],
		"mover",
		pos(5),
		cell(5, 1),
		2,
	);

	assert.equal(props.querySearchMap(cell(5, 1)), F.PASSABLE);
	assert.equal(props.querySearchMap(cell(6, 1)), F.PASSABLE | F.NPC);
	assert.equal(
		props.querySearchMap(cell(7, 1)),
		F.PASSABLE,
		"the instigator identity is never repainted",
	);
	assert.equal(props.querySearchMap(cell(59, 1)), F.PASSABLE);
});

test("ActorSearchMapData keeps the upstream worker-snapshot defaults", () => {
	const data = new ActorSearchMapData();
	assert.equal(data.identity, null);
	assert.deepEqual(data.pos, new Point(0, 0));
	assert.deepEqual(data.smPos, cell(0, 0));
	assert.equal(data.circleSize, 0);
	assert.equal(data.isPC, false);
	assert.equal(data.blocksSearchMap, false);
});

test("radius queries sample the smaller collision circle and can accumulate through impassable cells", () => {
	const props = makeTileProps(terrain(9, 9));
	props.paintSearchMap(cell(3, 3), F.IMPASSABLE);
	const center = cell(4, 4);
	assert.equal(getBlockedInRadiusTile(props, center, 2), F.PASSABLE);
	assert.equal(getBlockedInRadiusTile(props, center, 3), F.IMPASSABLE);
	assert.equal(getBlockedInRadiusTile(props, center, 3, false), F.PASSABLE);
	props.paintSearchMap(cell(3, 3), F.PASSABLE | F.NPC);
	assert.equal(getBlockedInRadiusTile(props, center, 3), F.NPC);
});

test("grid rays skip the source, step diagonally at exact corners, and preserve subcell endpoints", () => {
	assert.deepEqual([...gridRayCast(cell(0, 0), cell(2, 2))], [cell(1, 1), cell(2, 2)]);
	assert.deepEqual([...gridRayCast(new Point(15, 0), new Point(17, 23))], [cell(1, 0), cell(1, 1)]);
	assert.deepEqual([...gridRayCast(cell(1, 1), cell(1, 1))], []);
	const props = makeTileProps(terrain(4, 4));
	props.paintSearchMap(cell(0, 0), F.SIDEWALL);
	props.paintSearchMap(cell(1, 0), F.NO_SEE);
	props.paintSearchMap(cell(2, 0), F.PASSABLE | F.NPC);
	assert.equal(isVisibleLOS(props, cell(0, 0), cell(3, 0)), true);
	assert.equal(isWalkableTo(props, cell(0, 0), cell(3, 0), true), false);
	assert.equal(isWalkableTo(props, cell(0, 0), cell(3, 0), false), true);
	props.paintSearchMap(cell(3, 0), F.PASSABLE | F.DOOR_IMPASSABLE);
	assert.equal(isVisibleLOS(props, cell(0, 0), cell(3, 0)), true);
	assert.equal(isWalkableTo(props, cell(0, 0), cell(3, 0), false), false);
	props.paintSearchMap(cell(3, 0), F.PASSABLE | F.DOOR_OPAQUE);
	assert.equal(isVisibleLOS(props, cell(0, 0), cell(3, 0)), false);
});

test("adjustment alternates edge scan precedence and preserves an exhausted goal's upper clamp", () => {
	const props = makeTileProps(terrain(7, 7, 0));
	props.paintSearchMap(cell(2, 4), F.PASSABLE);
	props.paintSearchMap(cell(4, 2), F.TRAVEL);
	const horizontal = cell(3, 3);
	const vertical = cell(3, 3);
	const radius = new Size(1, 1);
	adjustPosition(props, horizontal, radius, -1, () => true);
	adjustPosition(props, vertical, radius, -1, () => false);
	assert.deepEqual(horizontal, cell(2, 4));
	assert.deepEqual(vertical, cell(4, 2));
	assert.deepEqual(radius, new Size(1, 1));
	const outside = cell(50, -30);
	adjustPosition(props, outside, undefined, -1, () => true);
	assert.deepEqual(outside, cell(7, -30));
});

test("directed adjustment picks the farthest candidate within range, then the nearest outside it", () => {
	const props = makeTileProps(terrain(20, 20));
	const center = cell(9, 9).toNavmapCenter();
	const within = new Point(center.x, center.y);
	adjustPositionDirected(props, within, Orient.N, 2, 21);
	assert.deepEqual(within, cell(10, 8).toNavmapCenter()); // Equal distances overwrite in offset order.
	const nearest = new Point(center.x, center.y);
	adjustPositionDirected(props, nearest, Orient.N, 2, 0);
	assert.deepEqual(nearest, cell(9, 8).toNavmapCenter());
});

test("cross-area arrivals use the direct search map and keep exact pixels when the tile is unchanged", () => {
	const game = new Game();
	const source = new AreaMap("ar1000", new TileMap(), {
		tileProps: makeTileProps(terrain(10, 10)),
	});
	const dest = new AreaMap("ar2000", new TileMap(), {
		tileProps: makeTileProps(terrain(10, 10)),
		randomFlip: () => true,
	});
	game.addMap(source);
	game.addMap(dest);
	const occupant = new Actor();
	occupant.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	occupant.setPos(cell(4, 4).toNavmapCenter());
	dest.addActor(occupant, true);
	const actor = new Actor({ InParty: 1 });
	actor.setBase(IE.IE_EA, IE.EA_PC);
	actor.setPos(cell(1, 1).toNavmapCenter());
	source.addActor(actor, true);
	moveBetweenAreasCore(game, actor, "ar2000", new Point(68, 51), -1, true);
	assert.deepEqual(actor.Pos, cell(3, 3).toNavmapCenter());
	assert.equal(source.getBlockedTile(cell(1, 1)), F.PASSABLE);
	assert.equal(dest.getBlockedTile(cell(3, 3)), F.PC);
	assert.equal(dest.getBlockedTile(cell(4, 4)), F.NPC);
	const exact = new Point(81, 61);
	moveBetweenAreasCore(game, actor, "ar2000", exact, -1, true);
	assert.deepEqual(actor.Pos, exact);
	assert.equal(dest.getBlocked(exact), F.PC);
});

test("the direct map adjusts a blocked arrival on the original AR0601 search map", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { parseSearchmap } = await import("../src/core/Searchmap.js");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const bytes = await scheduler.getBytes("AR0601SR", TYPE_BY_EXT.bmp);
	const map = new AreaMap("AR0601", new TileMap(), {
		tileProps: makeTileProps(parseSearchmap({ name: "AR0601SR.bmp", bytes })),
		randomFlip: () => true,
	});
	const start = cell(80, 80);
	assert.equal(map.getBlockedTile(start) & F.PASSABLE, 0);
	map.adjustPosition(start);
	assert.ok(map.getBlockedTile(start) & F.PASSABLE);
	assert.notDeepEqual(start, cell(80, 80));
});
