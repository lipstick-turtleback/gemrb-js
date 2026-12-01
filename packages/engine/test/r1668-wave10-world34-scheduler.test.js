// r1668 (w10-WORLD-3 + w10-WORLD-4) — the scheduler's snapshot rules and the single builder of the
// traversability token grid.
//
// Upstream PathFinderScheduler::Sync does three different things per request-bearing frame
// (:470–482 and :636–689):
//   0. it drives each map's `UpdateTraversabilityCache()` itself and remembers which maps changed;
//   4.1 it re-takes the traversability data **only** for those maps (bumping a snapshot version
//       instead of copying, so a later claim re-takes it once);
//   4.2 it rebuilds tileprops + actors for **every** map, changed or not;
//   4.3 it drops the snapshots of maps that no longer exist.
// The port cleared every snapshot and re-derived all three every time — and it re-derived the
// token grid with its own walker instead of copying `TraversabilityCache::Data_t`, which dropped
// the spare "dumpster" cell and re-asked the actors for their state.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { PF } from "../src/core/PathFinder.js";
import { FindPathRequest } from "../src/core/PathFinderRequest.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { Actor, AreaMap, Game, IE, PathFinderScheduler, Point } from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const pixel = (x, y = 1) => new Point(x * 16 + 8, y * 12 + 6);

function setup() {
	const jobs = [];
	const scheduler = new PathFinderScheduler({
		mode: "queued",
		workerCount: 1,
		createWorker: () => ({
			run(job) {
				jobs.push(job);
				// settle immediately so the slot is free for the next sync's dispatch
				return Promise.resolve({
					path: [],
					pathfindingFlags: job.request.pathfindingFlags,
				});
			},
			stop() {},
		}),
	});
	const game = new Game({ pathFinderScheduler: scheduler });
	const map = new AreaMap("area", null, {
		tileProps: makeTileProps({ width: 20, height: 3, flags: new Uint8Array(60).fill(F.PASSABLE) }),
		stepTime: 566,
	});
	game.addMap(map);
	return { scheduler, game, map, jobs };
}

function addActor(map, start) {
	const actor = new Actor();
	actor.setPos(start);
	actor.activate();
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	actor.setBase(IE.IE_EA, IE.EA_PC);
	map.addActor(actor, true);
	return actor;
}

function request(map, actor, destination) {
	return new FindPathRequest({
		priority: 0,
		map,
		instigatorIdentity: actor,
		source: actor.Pos,
		destination,
		actorSMPos: actor.SMPos,
		actorCircleSize: actor.circleSize,
		minDistance: 0,
		pathfindingFlags: PF.SIGHT,
		blocksSearchMaps: actor.blocksSearchMap(),
	});
}

test("r1668: sync drives every map's traversability cache itself (PathFinderScheduler.cpp:470–482)", () => {
	const { scheduler, game, map } = setup();
	const actor = addActor(map, pixel(1));
	let updates = 0;
	map.updateTraversabilityCache = () => {
		updates++;
		return true;
	};
	scheduler.requestPath(request(map, actor, pixel(10)));
	scheduler.sync(game.maps);
	assert.equal(updates, 1, "step 0 runs on the request-bearing frame");
	// no new requests → no cache pass at all (shouldSyncCache)
	scheduler.sync(game.maps);
	assert.equal(updates, 1, "a quiet frame does not touch the caches");
});

test("r1668: terrain and actors are rebuilt every request frame, the traversability grid only when the cache changed (4.1/4.2)", async () => {
	const { scheduler, game, map, jobs } = setup();
	const actor = addActor(map, pixel(1));
	map.updateTraversabilityCache(); // first marks
	scheduler.requestPath(request(map, actor, pixel(10)));
	scheduler.sync(game.maps);
	await null;
	const first = jobs.at(-1).snapshot;
	assert.ok(first, "the worker received a snapshot");
	assert.equal(first.traversability.length, 20 * 3 + 1, "+1 dumpster cell, like the cache");

	// second request, cache unchanged → terrain is a NEW copy, traversability is the same one
	scheduler.requestPath(request(map, actor, pixel(12)));
	scheduler.sync(game.maps);
	await null;
	const second = jobs.at(-1).snapshot;
	assert.notEqual(second.terrain.props, first.terrain.props, "4.2: terrain re-copied");
	assert.notEqual(second.actors, first.actors, "4.2: actor vector rebuilt");
	assert.equal(
		second.traversability,
		first.traversability,
		"4.1: an unchanged cache keeps its published grid",
	);

	// the actor moves → the cache changes → the grid is re-taken. The cache updates at most once
	// per frame (TraversabilityCache.cpp:143–147), so step over a frame boundary first — that is
	// what Map::UpdateScripts does each tick (Map.cpp:426).
	actor.setPos(pixel(5));
	map.traversabilityCache.markNewFrame();
	scheduler.requestPath(request(map, actor, pixel(12)));
	scheduler.sync(game.maps);
	await null;
	const third = jobs.at(-1).snapshot;
	assert.notEqual(
		third.traversability,
		first.traversability,
		"4.1: a changed cache is re-snapshotted",
	);
});

test("r1668: the published grid IS the cache's data plus the spare cell (w10-WORLD-4)", async () => {
	const { scheduler, game, map, jobs } = setup();
	const actor = addActor(map, pixel(3));
	map.updateTraversabilityCache();
	scheduler.requestPath(request(map, actor, pixel(10)));
	scheduler.sync(game.maps);
	await null;
	const published = jobs.at(-1).snapshot.traversability;
	const cacheData = map.traversabilityCache.getData();
	assert.deepEqual(published, cacheData, "identical to TraversabilityCache::Data_t");
	// …and it is a copy: the cache keeps mutating its own buffer in place
	map.traversabilityCache.getData()[0] = 200;
	assert.notEqual(published[0], 200, "the snapshot cannot be aliased to the live grid");
});

test("r1668: a map that is gone loses its snapshot (4.3)", async () => {
	const { scheduler, game, map } = setup();
	const actor = addActor(map, pixel(1));
	map.updateTraversabilityCache();
	const dropped = scheduler.requestPath(request(map, actor, pixel(10)));
	scheduler.sync(game.maps);
	await null;
	// the map leaves the live set: the next request-bearing sync must forget its snapshot
	const later = scheduler.requestPath(request(map, actor, pixel(12)));
	scheduler.sync([]);
	await null;
	assert.equal(scheduler.isRequestLive(later), false, "no snapshot → the request is dropped");
	assert.notEqual(later, dropped);
});
