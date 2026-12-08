// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { PF } from "../src/core/PathFinder.js";
import { FindPathRequest, FindPathRequestIds } from "../src/core/PathFinderRequest.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Game,
	IE,
	MovementState,
	PathFinderScheduler,
	Point,
	FindPathRequestPriority as Priority,
} from "../src/index.js";
import { fillSearchMap, makeTileProps, readSearchMap } from "./helpers/tileprops.js";

const pixel = (x, y = 1) => new Point(x * 16 + 8, y * 12 + 6);

function setup(mode = "queued") {
	const scheduler = new PathFinderScheduler({ mode });
	const game = new Game({ pathFinderScheduler: scheduler });
	const map = new AreaMap("area", null, {
		tileProps: makeTileProps({ width: 20, height: 3, flags: new Uint8Array(60).fill(F.PASSABLE) }),
		stepTime: 566,
		randomFlip: () => false,
	});
	game.addMap(map);
	return { game, map, scheduler };
}

function addActor(map, start, ea = IE.EA_NEUTRAL) {
	const actor = new Actor();
	actor.setPos(start);
	actor.activate();
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	actor.setBase(IE.IE_EA, ea);
	map.addActor(actor, true);
	return actor;
}

function makeRequest(map, actor, destination, priority) {
	return new FindPathRequest({
		priority,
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

test("path request IDs reserve zero and wrap without issuing 65535", () => {
	const ids = new FindPathRequestIds();
	for (let expected = 2; expected < 65535; expected++) assert.equal(ids.next(), expected);
	assert.equal(ids.next(), 1);
	assert.equal(ids.next(), 2);
});

test("queued paths dispatch at the end of a game tick and move after the next tick's sync", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(1), IE.EA_PC);
	const dest = pixel(10);
	const start = actor.Pos;
	actor.InParty = 1;

	game.pcs.push(actor);
	actor.walkTo(dest);
	const id = actor.pathRequestId;
	assert.notEqual(id, 0);
	assert.equal(actor.getMovementState(), MovementState.FindPathScheduled);

	game.updateScripts();
	assert.equal(scheduler.isRequestLive(id), true);
	assert.equal(actor.path.length, 0);
	game.updateScripts();
	assert.deepEqual(actor.Pos, start);
	assert.equal(actor.path.length, 0);

	game.updateScripts();
	assert.equal(scheduler.isRequestLive(id), false);
	assert.equal(actor.getMovementState(), MovementState.Moving);
	assert.ok(actor.Pos.x > start.x);
	assert.deepEqual(actor.path.at(-1).point, dest);
});

test("immediate-priority requests bypass queues even in queued mode", () => {
	const { map, scheduler } = setup();
	const actor = addActor(map, pixel(1));
	const request = makeRequest(map, actor, pixel(10), Priority.Immediate);
	assert.equal(scheduler.requestPath(request), 0);
	assert.equal(actor.getMovementState(), MovementState.Moving);
	assert.deepEqual(actor.path.at(-1).point, pixel(10));
});

test("dispatch snapshots terrain and request coordinates without touching live search-map flags", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(1));
	const dest = pixel(10);
	const id = scheduler.requestPath(makeRequest(map, actor, dest, Priority.Normal));
	dest.x = 2;
	scheduler.sync(game.maps);
	// Live terrain rewrite paints the packed SEARCH_MAP channel cell by cell
	// (SetTileProp, TileProps.cpp:42–67) — there is no decoded-grid setter.
	fillSearchMap(map.tileProps, F.SIDEWALL);
	scheduler.sync(game.maps);
	const path = scheduler.takeCalculatedPath(id); // PathFinderScheduler.cpp:151–160
	assert.deepEqual(path.at(-1).point, pixel(10));
	assert.ok(readSearchMap(map.tileProps).every((flag) => flag === F.SIDEWALL));
	assert.deepEqual(
		scheduler.takeCalculatedPath(id),
		[],
		"the entry keeps an empty path (:183–188)",
	);
	scheduler.removeFoundPath(id); // :172–179
	assert.equal(scheduler.isRequestLive(id), false);
});

test("same-instigator orders supersede pending requests, and area deletion purges delivered results", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(1));
	const order = () => scheduler.requestPath(makeRequest(map, actor, pixel(10), Priority.Normal));
	const first = order();
	const second = order();
	assert.equal(scheduler.isRequestLive(first), false);
	scheduler.sync(game.maps);
	const third = order();
	// PathFinderScheduler.cpp:82–89 — `RequestPath` only *queues* the cancel of a request
	// already in `scheduledQueue` (`cancelledQueue.push_back`); the entry leaves the queues
	// in `Sync` (:520–547, steps 1.3/1.4). So the request is still live here and stops being
	// live at the next Sync. The port applied it eagerly (wave 19 W19-S2-05).
	assert.equal(scheduler.isRequestLive(second), true);
	scheduler.sync(game.maps);
	assert.equal(scheduler.isRequestLive(second), false);
	scheduler.sync(game.maps);
	assert.ok(scheduler.isRequestLive(third));
	const fourth = order();
	scheduler.onMapDeletion(map);
	assert.equal(scheduler.isPathCalculated(third), false, ":137–141 — entry purged with the map");
	assert.equal(scheduler.isRequestLive(fourth), false);
});

test("stopping cancels a queued result, and a vanished request releases the actor's movement state", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(1));
	actor.walkTo(pixel(10));
	const first = actor.pathRequestId;
	scheduler.sync(game.maps);
	actor.stop();
	scheduler.sync(game.maps);
	assert.equal(scheduler.isPathCalculated(first), false, "stop cancelled the result (:112–134)");
	actor.walkTo(pixel(12));
	scheduler.cancelPath(actor.pathRequestId);
	actor.doStep(100, 1, game);
	assert.equal(actor.getMovementState(), MovementState.NoMovement);
	assert.equal(actor.pathRequestId, 0);
});

test("party then combat then background requests complete first within the previous frame's batch", () => {
	const { game, map, scheduler } = setup();
	const background = addActor(map, pixel(1, 0));
	const combat = addActor(map, pixel(1, 1));
	const pc = addActor(map, pixel(1, 2), IE.EA_PC);
	combat.objects.LastTarget = pc.getGlobalID();
	assert.equal(background.getFindPathRequestPriority(), Priority.Normal);
	assert.equal(combat.getFindPathRequestPriority(), Priority.High);
	assert.equal(pc.getFindPathRequestPriority(), Priority.Highest);
	const searchOrder = [];
	for (const actor of [background, combat, pc]) {
		const request = makeRequest(
			map,
			actor,
			pixel(10, actor.SMPos.y),
			actor.getFindPathRequestPriority(),
		);
		Object.defineProperty(request, "pathfindingFlags", {
			get() {
				searchOrder.push(actor);
				return PF.SIGHT;
			},
			set(value) {
				assert.equal(value, PF.SIGHT);
			},
		});
		scheduler.requestPath(request);
	}
	scheduler.sync(game.maps);
	assert.deepEqual(searchOrder, []);
	scheduler.sync(game.maps);
	assert.deepEqual(searchOrder, [pc, combat, background]);
});

test("pending repaths keep the old route and trim a stale leading node only with a clear line", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(1));
	const oldGoal = pixel(9);
	const newGoal = pixel(12);
	actor.onPathCalculated([{ point: oldGoal, orient: 12 }], makeRequest(map, actor, oldGoal));
	actor.walkTo(newGoal, 0, true);
	const id = actor.pathRequestId;
	actor.doStep(100, 1, game);
	assert.equal(actor.getMovementState(), MovementState.FindPathScheduled);
	assert.ok(actor.Pos.x > pixel(1).x);
	assert.deepEqual(actor.path.at(-1).point, oldGoal);

	// Force a result with a stale source stub, as a detour search can produce.
	const request = makeRequest(map, actor, newGoal);
	request.source = pixel(1);
	const stale = { point: pixel(1), orient: 4 };
	const goal = { point: newGoal, orient: 4 };
	map.tileProps.paintSearchMap({ x: 8, y: 1 }, F.SIDEWALL);
	actor.onPathCalculated([stale, goal], request);
	assert.deepEqual(actor.path, [stale, goal]);
	map.tileProps.paintSearchMap({ x: 8, y: 1 }, F.PASSABLE);
	actor.onPathCalculated([stale, goal], request);
	assert.deepEqual(actor.path, [{ point: newGoal, orient: 12 }]);
	scheduler.cancelPath(id);
});

test("queued waypoint and flee requests install their respective paths on completion", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(3));
	const first = pixel(9);
	actor.onPathCalculated([{ point: first, orient: 12 }], makeRequest(map, actor, first));
	actor.addWayPoint(pixel(12));
	scheduler.sync(game.maps);
	scheduler.sync(game.maps);
	actor.doStep(100, 1, game);
	assert.equal(actor.path[0].waypoint, true);
	assert.deepEqual(actor.path.at(-1).point, pixel(12));

	actor.runAwayFrom(pixel(0), 2, true);
	assert.equal(actor.getMovementState(), MovementState.FindPathScheduled);
	assert.deepEqual(actor.path, []);
	scheduler.sync(game.maps);
	scheduler.sync(game.maps);
	actor.doStep(100, 2, game);
	assert.equal(actor.getMovementState(), MovementState.Moving);
	assert.ok(actor.path.at(-1).point.x > pixel(3).x);
});
