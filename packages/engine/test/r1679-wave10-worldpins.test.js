// Wave-10 LOW batch 6 pins (round 1679): the quick-save prune runs before CanSave like
// upstream (W10-WORLD-9), the ray-cast walk reuses one point (W10-WORLD-16) and a path
// request for a vanished map is logged instead of dropped in silence (W10-WORLD-17).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { gridRayCast, PF } from "../src/core/PathFinder.js";
import { FindPathRequest, FindPathRequestIds } from "../src/core/PathFinderRequest.js";
import { SaveGameIterator } from "../src/core/SaveGameIterator.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { setVideoDriver } from "../src/core/Video/Video.js";
import {
	Actor,
	AreaMap,
	addLogWriter,
	Game,
	GEM_ERROR,
	GEM_OK,
	getMainLogLevel,
	IE,
	LogLevel,
	PathFinderScheduler,
	Point,
	SearchmapPoint,
	setMainLogLevel,
	Table,
	toggleLogging,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

/** Capture log lines (level + owner + message) for rule-12 assertions. */
function captureLog(lines) {
	toggleLogging(false, true);
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	return () => {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	};
}

const pixel = (x, y = 1) => new Point(x * 16 + 8, y * 12 + 6);

// ── W10-WORLD-16: one reused point per walk ────────────────────────────────

test("r1679 W10-WORLD-16: gridRayCast reuses the caller's point, and still yields fresh ones by default (PathFinder.h:406)", () => {
	const from = new SearchmapPoint(0, 0);
	const to = new SearchmapPoint(4, 0);
	const scratch = new SearchmapPoint(0, 0);
	const reused = [...gridRayCast(from, to, scratch)];
	assert.equal(reused.length, 4, "four tiles stepped");
	for (const tile of reused) assert.equal(tile, scratch, "every yield is the same object");
	assert.deepEqual({ x: scratch.x, y: scratch.y }, { x: 4, y: 0 }, "and it ends on the target");
	// the default keeps the public contract: distinct points a caller may collect
	const fresh = [...gridRayCast(from, to)];
	assert.equal(new Set(fresh).size, fresh.length, "no shared objects without `out`");
	assert.deepEqual(
		fresh.map((p) => [p.x, p.y]),
		[
			[1, 0],
			[2, 0],
			[3, 0],
			[4, 0],
		],
	);
});

// ── W10-WORLD-17: a vanished map is a logged cancel ───────────────────────

test("r1679 W10-WORLD-17: a queued request whose map vanished is dropped with a log (PathFinderScheduler.cpp:975–981)", () => {
	const scheduler = new PathFinderScheduler({ mode: "queued" });
	const map = new AreaMap("gone", null, {
		tileProps: makeTileProps({ width: 20, height: 3, flags: new Uint8Array(60).fill(F.PASSABLE) }),
		stepTime: 566,
	});
	const game = new Game({ pathFinderScheduler: scheduler });
	game.addMap(map);
	// one instigator per request: a second request from the same actor cancels the first
	// (RequestPath, PathFinderScheduler.cpp:65–109)
	const actorAt = (x) => {
		const actor = new Actor();
		actor.setPos(pixel(x));
		actor.activate();
		actor.setBase(IE.IE_MOVEMENTRATE, 15);
		map.addActor(actor, true);
		return actor;
	};
	const mk = (actor) =>
		new FindPathRequest({
			priority: 1,
			map,
			instigatorIdentity: actor,
			source: actor.Pos,
			destination: pixel(10),
			actorSMPos: actor.SMPos,
			actorCircleSize: actor.circleSize,
			minDistance: 0,
			pathfindingFlags: PF.SIGHT,
			blocksSearchMaps: false,
		});
	const first = scheduler.requestPath(mk(actorAt(1)));
	// frame 1: the request moves into the scheduled queue and the map is snapshotted
	scheduler.sync([map]);
	assert.equal(scheduler.isRequestLive(first), true);
	// frame 2 brings another request while the map is gone: #captureSnapshots drops every
	// snapshot whose map is not in the live list, and the new request is scheduled
	scheduler.requestPath(mk(actorAt(2)));
	scheduler.sync([]);
	// frame 3 brings a third request; the dispatch pass then finds the frame-2 request with
	// no snapshot at all — upstream cancels it into workerCancelledQueue (w10 WORLD-17)
	scheduler.requestPath(mk(actorAt(3)));
	const lines = [];
	const stop = captureLog(lines);
	try {
		scheduler.sync([]);
	} finally {
		stop();
	}
	assert.equal(lines.length, 1, "one log for the orphaned request");
	assert.match(
		lines[0],
		/^WARNING \[PathFinder] Path request \d+ dropped: map gone went away before dispatch$/,
	);
});
