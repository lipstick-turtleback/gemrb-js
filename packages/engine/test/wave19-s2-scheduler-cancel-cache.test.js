// Wave 19 W19-S2-04 / W19-S2-05 — the two places the scheduler fold was not limb-for-limb.
//
// S2-04: the traversability-cache refresh gate. Upstream refreshes when
// `lastRequestFrameNumber >= lastCacheUpdateFrameNumber` (PathFinderScheduler.cpp:449–452, 479–482,
// 642) — "a request arrived at or after the last refresh", which is also true on the first Sync
// (`0 >= 0`) and after a request that was cancelled before its Sync. The port refreshed only when
// `#incoming.size` was non-zero, i.e. only on frames that still had a pending request, so the
// worker grid could be one frame stale at session start.
//
// S2-05: RequestPath records "drop the previous request from this instigator" only as a *queued*
// cancellation (`cancelledQueue.push_back`, :87–90) which the next Sync applies (:520–547); the id
// stays live until then. So does CancelPath's scheduled limb (:127–131). The port erased in place.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Game } from "../src/core/Game.js";
import { AreaMap } from "../src/core/Map.js";
import { PF } from "../src/core/PathFinder.js";
import {
	FindPathRequest,
	FindPathRequestPriority as Priority,
} from "../src/core/PathFinderRequest.js";
import { PathFinderScheduler } from "../src/core/PathFinderScheduler.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { makeTileProps } from "./helpers/tileprops.js";

const pixel = (x, y = 1) => new Point(x * 16 + 8, y * 12 + 6);

function setup() {
	const scheduler = new PathFinderScheduler({ mode: "queued" });
	const game = new Game({ pathFinderScheduler: scheduler });
	const map = new AreaMap("area", null, {
		tileProps: makeTileProps({ width: 20, height: 3, flags: new Uint8Array(60).fill(F.PASSABLE) }),
		stepTime: 566,
		randomFlip: () => false,
	});
	game.addMap(map);
	return { game, map, scheduler };
}

function addActor(map, start) {
	const actor = new Actor();
	actor.setPos(start);
	actor.activate();
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	map.addActor(actor, true);
	return actor;
}

function makeRequest(map, actor, destination) {
	return new FindPathRequest({
		priority: Priority.Normal,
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

/** Count `UpdateTraversabilityCache()` calls (PathFinderScheduler.cpp:479) on a real map. */
function countCacheRefreshes(map) {
	const counter = { count: 0 };
	const update = map.updateTraversabilityCache.bind(map);
	map.updateTraversabilityCache = () => {
		counter.count++;
		return update();
	};
	return counter;
}

test("W19-S2-04: the refresh gate is lastRequestFrameNumber >= lastCacheUpdateFrameNumber", () => {
	const { map, scheduler } = setup();
	const refreshes = countCacheRefreshes(map);

	// (1) zero-zero: the FIRST Sync refreshes with no request in sight (:475, `0 >= 0`). The old
	// `#incoming.size` gate never did, which is the one-frame staleness at session start.
	scheduler.sync([map]);
	assert.equal(refreshes.count, 1, "the first Sync refreshes: 0 >= 0");

	// (2) no request since the refresh → `lastRequestFrameNumber < lastCacheUpdateFrameNumber`.
	scheduler.sync([map]);
	assert.equal(refreshes.count, 1, "an idle frame does not refresh again");

	// (3) a request that is CANCELLED before its Sync still refreshes: RequestPath stamped the
	// frame number (:68) and the gate reads that, not the queue's size.
	const actor = addActor(map, pixel(1));
	const id = scheduler.requestPath(makeRequest(map, actor, pixel(10)));
	scheduler.cancelPath(id);
	assert.equal(scheduler.isRequestLive(id), false, "an incoming cancel is applied in place (:118)");
	scheduler.sync([map]);
	assert.equal(refreshes.count, 2, "the cancellation does not hide the request frame");

	// (4) and the frame after that is idle again.
	scheduler.sync([map]);
	assert.equal(refreshes.count, 2);
});

test("W19-S2-05: a superseded same-instigator request stays live until the next Sync", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(1));
	const first = scheduler.requestPath(makeRequest(map, actor, pixel(10)));
	scheduler.sync(game.maps); // `first` moves into the scheduled queue (:617–625)
	assert.equal(scheduler.isRequestLive(first), true);

	const second = scheduler.requestPath(makeRequest(map, actor, pixel(12)));
	// :87–90 — the old id only joins cancelledQueue; the entry is still in the scheduled queue.
	assert.equal(scheduler.isRequestLive(first), true, "a queued cancel is not an applied cancel");
	assert.equal(scheduler.isRequestLive(second), true);

	scheduler.sync(game.maps); // 1.2/1.3 erase it from the queues, 1.4 drops any result (:520–547)
	assert.equal(scheduler.isRequestLive(first), false, "the next Sync applies the cancel");
	assert.equal(scheduler.isRequestLive(second), true);
	// The zero-worker pass computes the old request before the cancel is drained, exactly like a
	// worker that finished first — and 1.4 drops that result instead of publishing it.
	assert.equal(
		scheduler.isPathCalculated(first),
		false,
		"a cancelled result is dropped (:545–547)",
	);
});

test("W19-S2-05: CancelPath defers a scheduled request and applies incoming/found in place", () => {
	const { game, map, scheduler } = setup();
	const actor = addActor(map, pixel(1));

	// incoming: erased here (:118).
	const incoming = scheduler.requestPath(makeRequest(map, actor, pixel(10)));
	scheduler.cancelPath(incoming);
	assert.equal(scheduler.isRequestLive(incoming), false);

	// scheduled: only queued (:127–131), so the id stays live across the cancel.
	const scheduled = scheduler.requestPath(makeRequest(map, actor, pixel(12)));
	scheduler.sync(game.maps);
	assert.equal(scheduler.isRequestLive(scheduled), true);
	scheduler.cancelPath(scheduled);
	assert.equal(scheduler.isRequestLive(scheduled), true, "queued, not applied");
	scheduler.sync(game.maps);
	assert.equal(scheduler.isRequestLive(scheduled), false, "applied by the Sync");

	// found: a delivered result is dropped here, with no Sync in between (:132–135).
	const found = scheduler.requestPath(makeRequest(map, actor, pixel(9)));
	scheduler.sync(game.maps); // scheduled
	scheduler.sync(game.maps); // the zero-worker pass publishes it
	assert.equal(scheduler.isPathCalculated(found), true);
	scheduler.cancelPath(found);
	assert.equal(scheduler.isPathCalculated(found), false, "a found path goes immediately");
	assert.equal(scheduler.isRequestLive(found), false);
});

test("W19-S2-04: a map with no tile grid yet is visited and reports 'not updated'", () => {
	// PathFinderScheduler.cpp:477–481 walks *every* map (`for (auto* map : allMaps)`); upstream's Map
	// is only ever constructed together with its TileProps, while AreaMap exists before a WED is
	// loaded. The first Sync (`0 >= 0`) therefore reaches a map whose tileProps are still null: it
	// must log and answer false instead of dereferencing the grid (port addition, rule 12).
	const scheduler = new PathFinderScheduler({ mode: "queued" });
	const game = new Game({ pathFinderScheduler: scheduler });
	const bare = new AreaMap("bare", null);
	game.addMap(bare);
	assert.equal(bare.tileProps, null, "the fixture really has no tile grid");
	assert.equal(bare.updateTraversabilityCache(), false);
	assert.doesNotThrow(() => scheduler.sync(game.maps), "the Sync visits it without throwing");
});
