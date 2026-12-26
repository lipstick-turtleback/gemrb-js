// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { pathFinderWorkerFactory } from "@gemrb-js/platform-node/pathfinder-worker";
import { PF } from "../src/core/PathFinder.js";
import { calculateQueuedPath, createPathFinderWorker } from "../src/core/PathFinderWorker.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Game,
	IE,
	MovementState,
	PathFinderScheduler,
	Point,
} from "../src/index.js";
import { fillSearchMap, makeTileProps, readSearchMap } from "./helpers/tileprops.js";

const createNodeWorker = pathFinderWorkerFactory(
	import.meta.resolve("../src/core/PathFinderWorker.js"),
);
const pixel = (x, y = 1) => new Point(x * 16 + 8, y * 12 + 6);

function setup(createWorker, workerCount = 1) {
	const scheduler = new PathFinderScheduler({ mode: "queued", createWorker, workerCount });
	const game = new Game({ pathFinderScheduler: scheduler });
	const map = new AreaMap("area", null, {
		tileProps: makeTileProps({ width: 20, height: 3, flags: new Uint8Array(60).fill(F.PASSABLE) }),
		stepTime: 566,
	});
	game.addMap(map);
	return { scheduler, game, map };
}

function addActor(map, y, ea = IE.EA_NEUTRAL) {
	const actor = new Actor({ InParty: Number(ea === IE.EA_PC) });
	actor.setPos(pixel(1, y));
	actor.activate();
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	actor.setBase(IE.IE_EA, ea);
	map.addActor(actor, true);
	return actor;
}

function controlledWorker() {
	const jobs = [];
	const calculate = createPathFinderWorker();
	const worker = {
		run(job) {
			const deferred = Promise.withResolvers();
			const input = structuredClone(job);
			jobs.push({
				input,
				complete: () => deferred.resolve(structuredClone(calculate(input))),
				fail: deferred.reject,
			});
			return deferred.promise;
		},
		stop() {},
	};
	return { worker, jobs };
}

test("worker results publish before actor steps and restore Point methods across a Node worker channel", {
	timeout: 5000,
}, async (t) => {
	const finished = Promise.withResolvers();
	const { scheduler, game, map } = setup(() => {
		const worker = createNodeWorker();
		return {
			run(job) {
				return worker.run(job).then(
					(result) => {
						finished.resolve();
						return result;
					},
					(error) => {
						finished.reject(error);
						throw error;
					},
				);
			},
			stop: worker.stop,
		};
	});
	t.after(() => scheduler.stop());
	const actor = addActor(map, 1, IE.EA_PC);
	game.pcs.push(actor);
	actor.walkTo(pixel(10));
	const id = actor.pathRequestId;
	assert.ok(id);
	game.updateScripts();
	assert.equal(actor.getMovementState(), MovementState.FindPathScheduled);
	await finished.promise;
	await Promise.resolve(); // allow the scheduler's continuation to publish
	assert.equal(scheduler.isRequestLive(id), true);
	assert.equal(scheduler.isPathCalculated(id), false);
	game.updateScripts();
	assert.equal(scheduler.isRequestLive(id), false);
	assert.equal(actor.getMovementState(), MovementState.Moving);
	assert.ok(actor.Pos.x > pixel(1).x);
	assert.ok(actor.path.at(-1).point.equals(pixel(10)));
});

test("worker slots claim oldest requests by tier and reuse the same snapshot", async () => {
	const { worker, jobs } = controlledWorker();
	const { scheduler, game, map } = setup(() => worker);
	const npc = addActor(map, 0);
	const pc = addActor(map, 2, IE.EA_PC);
	npc.walkTo(pixel(10, 0));
	pc.walkTo(pixel(10, 2));
	scheduler.sync(game.maps);
	assert.equal(jobs.length, 1);
	assert.equal(jobs[0].input.request.instigatorIdentity, pc.getGlobalID());
	assert.ok(jobs[0].input.snapshot);
	jobs[0].complete();
	await Promise.resolve();
	assert.equal(jobs[1].input.request.instigatorIdentity, npc.getGlobalID());
	assert.equal(jobs[1].input.snapshot, undefined);
	jobs[1].complete();
	await Promise.resolve();
	scheduler.drainCompletedPathsEarly();
	assert.ok(scheduler.takeCalculatedPath(npc.pathRequestId).length);
	assert.ok(scheduler.takeCalculatedPath(pc.pathRequestId).length);
	scheduler.stop();
});

test("an idle slot starts a second job and claim time selects the latest published terrain", async () => {
	const first = controlledWorker();
	const second = controlledWorker();
	const { scheduler, game, map } = setup((index) => [first, second][index].worker, 2);
	const north = addActor(map, 0);
	const center = addActor(map, 1);
	const south = addActor(map, 2);
	north.walkTo(pixel(10, 0));
	center.walkTo(pixel(10, 1));
	south.walkTo(pixel(10, 2));
	scheduler.sync(game.maps);
	assert.equal(first.jobs.length, 1);
	assert.equal(second.jobs.length, 1);
	// Live terrain rewrite paints the packed SEARCH_MAP channel (SetTileProp, TileProps.cpp:42–67).
	fillSearchMap(map.tileProps, F.SIDEWALL);
	north.clearPath();
	north.walkTo(pixel(12, 0));
	scheduler.sync(game.maps);
	second.jobs[0].complete();
	await Promise.resolve();
	assert.equal(second.jobs.length, 2);
	assert.equal(second.jobs[1].input.request.instigatorIdentity, south.getGlobalID());
	// The snapshot carries the packed copy (PathFinderScheduler.cpp:657) — R is the searchmap.
	assert.ok(
		second.jobs[1].input.snapshot.terrain.props.every((pixel) => pixel >>> 24 === F.SIDEWALL),
	);
	scheduler.stop();
});

test("expired requests publish an empty result after 60 syncs and late paths are dropped", async () => {
	const { worker, jobs } = controlledWorker();
	const { scheduler, game, map } = setup(() => worker);
	const actor = addActor(map, 1);
	actor.walkTo(pixel(10));
	const id = actor.pathRequestId;
	scheduler.sync(game.maps);
	for (let frame = 0; frame < 59; frame++) scheduler.sync(game.maps);
	assert.equal(scheduler.isPathCalculated(id), false);
	scheduler.sync(game.maps);
	assert.equal(scheduler.isPathCalculated(id), true, "timeout publishes an empty result");
	assert.deepEqual(scheduler.takeCalculatedPath(id), []);
	scheduler.removeFoundPath(id);
	jobs[0].complete();
	await Promise.resolve();
	scheduler.drainCompletedPathsEarly();
	assert.equal(scheduler.isRequestLive(id), false);
	scheduler.stop();
});

test("a ready result at the expiration boundary wins over timeout", async () => {
	const { worker, jobs } = controlledWorker();
	const { scheduler, game, map } = setup(() => worker);
	const actor = addActor(map, 1);
	actor.walkTo(pixel(10));
	scheduler.sync(game.maps);
	for (let frame = 0; frame < 59; frame++) scheduler.sync(game.maps);
	jobs[0].complete();
	await Promise.resolve();
	scheduler.sync(game.maps);
	assert.ok(scheduler.takeCalculatedPath(actor.pathRequestId).length);
	scheduler.stop();
});

test("map eviction, cancellation and stop discard results from running jobs", async () => {
	const { worker, jobs } = controlledWorker();
	const { scheduler, game, map } = setup(() => worker);
	const actor = addActor(map, 1);
	const cancels = [
		() => scheduler.cancelPath(actor.pathRequestId),
		() => scheduler.onMapDeletion(map),
		() => scheduler.stop(),
	];
	for (const cancel of cancels) {
		actor.clearPath();
		actor.walkTo(pixel(10));
		const id = actor.pathRequestId;
		scheduler.sync(game.maps);
		cancel();
		jobs.at(-1).complete();
		await Promise.resolve();
		scheduler.drainCompletedPathsEarly();
		// `CancelPath` only *queues* the cancel of a scheduled request
		// (PathFinderScheduler.cpp:82–89) and `Sync` is what drains that queue (:520–534);
		// `DrainCompletedPathsEarly` publishes the result but cannot touch the scheduled queues
		// without the queue lock (:495–512). So after `cancelPath` the entry is still scheduled
		// until the next Sync, while map deletion and `stop()` drop the whole queue at once
		// (wave 19 W19-S2-05: the port applied the cancel eagerly).
		if (cancel === cancels[0]) {
			assert.equal(scheduler.isRequestLive(id), true, "a queued cancel is not an applied cancel");
			scheduler.sync(game.maps);
		}
		assert.equal(
			scheduler.isRequestLive(id),
			false,
			`live after drain, canceller #${cancels.indexOf(cancel)}`,
		);
		assert.equal(
			scheduler.isPathCalculated(id),
			false,
			`calculated after drain, canceller #${cancels.indexOf(cancel)}`,
		);
	}
	scheduler.start({ mode: "immediate" });
	actor.clearPath();
	actor.walkTo(pixel(11));
	assert.equal(actor.pathRequestId, 0);
	assert.ok(actor.path.length);
});

test("worker snapshots retain nonblocking actors for the canonical restore filter", async () => {
	const { worker, jobs } = controlledWorker();
	const { scheduler, game, map } = setup(() => worker);
	const mover = addActor(map, 1, IE.EA_PC);
	const ghost = addActor(map, 0);
	ghost.blocksSearchMap = () => false;
	mover.walkTo(pixel(10));
	scheduler.sync(game.maps);
	const actors = jobs[0].input.snapshot.actors;
	assert.equal(actors.length, 2);
	assert.equal(
		actors.find((actor) => actor.identity === ghost.getGlobalID()).blocksSearchMap,
		false,
	);
	assert.equal(
		actors.find((actor) => actor.identity === mover.getGlobalID()).blocksSearchMap,
		true,
	);
	jobs[0].complete();
	await Promise.resolve();
	scheduler.stop();
});

test("worker repaint restores only snapshot actors that block the search map", () => {
	const snapshot = {
		// The snapshot's terrain is the packed prop buffer (PathFinderScheduler.cpp:657);
		// R = searchmap, so a passable row is F.PASSABLE << 24 in every cell.
		terrain: { width: 3, height: 1, props: new Uint32Array(3).fill(F.PASSABLE << 24) },
		traversability: new Uint8Array(3),
		actors: [
			{
				identity: 2,
				pos: pixel(1, 0),
				smPos: { x: 1, y: 0 },
				circleSize: 1,
				isPC: false,
				blocksSearchMap: false,
			},
		],
	};
	const request = {
		instigatorIdentity: 1,
		source: pixel(0, 0),
		destination: pixel(1, 0),
		actorSMPos: { x: 0, y: 0 },
		actorCircleSize: 1,
		minDistance: 0,
		selfBumpable: true,
		pathfindingFlags: PF.SIGHT | PF.ACTORS_ARE_BLOCKING,
		canRePathIgnoringActors: false,
		blocksSearchMaps: true,
	};
	const options = { randomFlip: () => true };
	assert.deepEqual(calculateQueuedPath(snapshot, request, options).at(-1).point, pixel(1, 0));
	snapshot.actors[0].blocksSearchMap = true;
	assert.notDeepEqual(calculateQueuedPath(snapshot, request, options).at(-1)?.point, pixel(1, 0));
});

test("worker failures fall back to queued calculation and startup failure respects immediate mode", async () => {
	const { worker, jobs } = controlledWorker();
	const { scheduler, game, map } = setup(() => worker);
	const actor = addActor(map, 1);
	actor.walkTo(pixel(10));
	scheduler.sync(game.maps);
	jobs[0].fail(new Error("worker failed"));
	await Promise.resolve();
	scheduler.sync(game.maps);
	assert.ok(scheduler.takeCalculatedPath(actor.pathRequestId).length);
	scheduler.stop();

	const immediate = new PathFinderScheduler({
		createWorker: () => {
			throw new Error("spawn");
		},
	});
	game.pathFinderScheduler = immediate;
	actor.clearPath();
	actor.walkTo(pixel(10));
	assert.equal(actor.getMovementState(), MovementState.Moving);
	assert.equal(actor.pathRequestId, 0);
});
