// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BucketPriorityQueue } from "../src/core/BucketPriorityQueue.js";
import { findPath, isVisibleLOS, isWalkableTo, PF } from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { computeActorFootprint, SOLID_ACTOR_TOKEN } from "../src/core/TraversabilityCache.js";
import {
	Actor,
	AreaMap,
	IE,
	IE_ANI,
	Orient,
	Point,
	SearchmapPoint,
	TileProps,
} from "../src/index.js";

const tile = (x, y) => new SearchmapPoint(x, y);
const pixel = (x, y) => tile(x, y).toNavmapCenter();
const grid = (width, height, fill = F.PASSABLE) => ({
	width,
	height,
	flags: new Uint8Array(width * height).fill(fill),
});
const search = (props, source, destination, distance = 0, flags = PF.SIGHT, options = {}) =>
	findPath(
		new Uint8Array(props.size.w * props.size.h),
		props,
		source,
		destination,
		{ circleSize: 2 },
		distance,
		flags,
		{ randomFlip: () => true, ...options },
	);

test("bucket queue pops exact costs and dedupes a cell on move (:27–36)", () => {
	const queue = new BucketPriorityQueue();
	queue.reserve(8);
	const pt = (i) => new SearchmapPoint(i, 0);
	for (let i = 0; i < 6; i++) queue.push(pt(i), i, 80);
	queue.push(pt(2), 2, 79); // moves the existing entry (:91–100)
	queue.push(pt(7), 7, 200);
	queue.push(pt(7), 7, 60); // moves again
	assert.equal(queue.isEmpty(), false);
	const order = [];
	while (!queue.isEmpty()) order.push(queue.pop().x);
	assert.deepEqual(
		order,
		[7, 2, 4, 0, 3, 5, 1],
		"cheapest bucket first (:110–137); ties follow the chunk scan, moves fill holes (:258–277)",
	);
	assert.equal(queue.isEmpty(), true);
	// Clear() bumps the generation: cells read "not queued" again (:148–157)
	queue.push(pt(0), 0, 100);
	assert.equal(queue.pop().x, 0);
});

test("open terrain yields one tile-centered leg and same-tile requests yield an empty route", () => {
	const props = new TileProps(grid(12, 8));
	const origin = new Point(38, 31);
	const goal = new Point(162, 30);
	assert.deepEqual(search(props, origin, goal), [
		{ point: pixel(10, 2), orient: Orient.E, waypoint: false },
	]);
	assert.deepEqual(search(props, origin, new Point(39, 32)), []);
	assert.deepEqual(search(props, new Point(-32, 30), goal), []);
});

test("Theta* detours around a wall and straightens only walkable pixel legs", () => {
	const props = new TileProps(grid(14, 11));
	for (let y = 0; y < 10; y++) props.paintSearchMap(tile(6, y), F.SIDEWALL);
	const source = new Point(36, 44);
	const goal = pixel(11, 3);
	const path = search(props, source, goal);
	assert.ok(path.length >= 2);
	assert.deepEqual(path.at(-1).point, goal);
	let previous = source;
	for (const { point } of path) {
		assert.ok(isWalkableTo(props, previous, point, false, 2));
		previous = point;
	}
	props.paintSearchMap(tile(6, 10), F.SIDEWALL);
	assert.deepEqual(search(props, source, goal), []);
});

test("solid traversability actors force a detour and prevent Theta* straightening across them", () => {
	const props = new TileProps(grid(14, 9));
	const source = pixel(1, 3);
	const goal = pixel(12, 3);
	const tokens = new Uint8Array(props.size.w * props.size.h);
	const run = () =>
		findPath(tokens, props, source, goal, { circleSize: 2 }, 0, PF.SIGHT, {
			randomFlip: () => true,
		});
	assert.deepEqual(run(), [{ point: goal, orient: Orient.E, waypoint: false }]);

	tokens[3 * props.size.w + 6] = SOLID_ACTOR_TOKEN;
	assert.deepEqual(run(), [
		{ point: pixel(10, 4), orient: Orient.E, waypoint: false },
		{ point: goal, orient: Orient.ENE, waypoint: false },
	]);
});

test("approach distance is strict and sight uses the unadjusted destination cell", () => {
	const props = new TileProps(grid(14, 9));
	const source = pixel(1, 3);
	const goal = pixel(11, 3);
	assert.deepEqual(search(props, source, goal, 32).at(-1).point, pixel(10, 3));
	for (let y = 0; y < 7; y++) props.paintSearchMap(tile(6, y), F.SIDEWALL);
	const blind = search(props, source, goal, 112, 0);
	const sighted = search(props, source, goal, 112, PF.SIGHT);
	assert.ok(blind.length && sighted.length);
	assert.equal(
		isVisibleLOS(props, new SearchmapPoint(blind.at(-1).point), new SearchmapPoint(goal)),
		false,
	);
	assert.equal(
		isVisibleLOS(props, new SearchmapPoint(sighted.at(-1).point), new SearchmapPoint(goal)),
		true,
	);
});

test("corner connections and the injected 25-iteration timeout match the route search", () => {
	const diagonal = new TileProps(grid(3, 3, 0));
	for (let i = 0; i < 3; i++) diagonal.paintSearchMap(tile(i, i), F.PASSABLE);
	assert.deepEqual(search(diagonal, pixel(0, 0), pixel(2, 2)).at(-1).point, pixel(2, 2));
	const props = new TileProps(grid(60, 3));
	let clockReads = 0;
	assert.deepEqual(
		search(props, pixel(0, 1), pixel(59, 1), 0, PF.SIGHT, {
			getMilliseconds: () => clockReads++ * 15001,
		}),
		[],
	);
	assert.equal(clockReads, 2);
});

test("actor footprints include the size-two far edge and subtract only the requester's token", () => {
	const footprint = computeActorFootprint(pixel(3, 3), 2, 8, 8);
	assert.ok(footprint.covers(tile(4, 3)));
	assert.ok(footprint.covers(tile(3, 4)));
	assert.equal(footprint.covers(tile(4, 4)), false);
	const props = new TileProps(grid(8, 1));
	const tokens = new Uint8Array(8);
	tokens[1] = 15;
	const run = () =>
		findPath(
			tokens,
			props,
			pixel(0, 0),
			pixel(7, 0),
			{ circleSize: 2, selfBumpable: false },
			0,
			PF.SIGHT,
		);
	assert.ok(run().length);
	tokens[1] += 15;
	assert.deepEqual(run(), []);
});

test("area requests retry through bumpable NPCs, keep moving NPCs solid and restore the mover stamp", () => {
	const map = new AreaMap("test", null, { searchMap: grid(10, 1), randomFlip: () => true });
	const pc = new Actor({ InParty: 1 });
	pc.setBase(IE.IE_EA, IE.EA_PC);
	pc.setPos(pixel(1, 0));
	map.addActor(pc, true);
	const npc = new Actor();
	npc.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	npc.setPos(pixel(5, 0));
	map.addActor(npc, true);
	const flags = PF.SIGHT | PF.ACTORS_ARE_BLOCKING;
	assert.deepEqual(map.findPath(pc, pixel(8, 0), 0, flags), []);
	assert.deepEqual(map.findPath(pc, pixel(8, 0), 0, flags, true).at(-1).point, pixel(8, 0));
	assert.equal(map.getBlocked(pc.Pos), F.PC);
	npc.setStanceDirect(IE_ANI.WALK);
	// the traversability snapshot is per tick (TraversabilityCache::Update after MarkNewFrame,
	// Map.cpp:426): the stance change shows on the next tick, not within this one
	assert.deepEqual(map.findPath(pc, pixel(8, 0), 0, flags, true).at(-1).point, pixel(8, 0));
	map.traversabilityCache.markNewFrame();
	assert.deepEqual(map.findPath(pc, pixel(8, 0), 0, flags, true), []);
	assert.equal(map.getBlocked(npc.Pos), F.NPC);
});

test("backaway reverses a nearly straight intermediate leg and keeps the final facing", () => {
	const props = new TileProps(grid(14, 10));
	for (let y = 0; y < 9; y++) props.paintSearchMap(tile(5, y), F.SIDEWALL);
	const source = pixel(2, 5);
	const goal = pixel(6, 1);
	const forward = search(props, source, goal);
	const backwards = search(props, source, goal, 0, PF.SIGHT | PF.BACKAWAY);
	assert.deepEqual(
		forward.map(({ point }) => point),
		backwards.map(({ point }) => point),
	);
	assert.deepEqual(
		forward.map(({ orient }) => orient),
		[Orient.SE, Orient.SE, Orient.NE, Orient.N],
	);
	assert.deepEqual(
		backwards.map(({ orient }) => orient),
		[Orient.NW, Orient.SE, Orient.NE, Orient.N],
	);
});

test("routes from the original AR0601 entrance to its authored travel region", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { parseSearchmap } = await import("../src/core/Searchmap.js");
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/engine");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const gamePath = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { scheduler } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const [bytes, sr] = await Promise.all([
		scheduler.getBytes("AR0601", TYPE_BY_EXT.are),
		scheduler.getBytes("AR0601SR", TYPE_BY_EXT.bmp),
	]);
	const { entrances, infoPoints } = parseAreEntities(
		bytes,
		parseAre({ name: "AR0601.ARE", bytes }),
	);
	const { x, y } = infoPoints.find((info) => info.type === 2).bbox;
	const map = new AreaMap("AR0601", null, {
		searchMap: parseSearchmap({ name: "AR0601SR.bmp", bytes: sr }),
		randomFlip: () => true,
	});
	const actor = new Actor({ InParty: 1 });
	actor.setPos(entrances[0].pos);
	map.addActor(actor, true);
	assert.deepEqual(map.findPath(actor, new Point(x, y)), [
		{ point: new Point(2104, 1662), orient: Orient.WNW, waypoint: false },
	]);
});
