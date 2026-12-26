// r1356 — rule-12 sweep of ported catch blocks: three silent failure paths now log.
//  1. PROImporter.open on a bad record logs the upstream "not a valid PRO File"
//     (PROImporter.cpp:29–32) instead of a silent `return false`.
//  2. ZLibManager.decompress on corrupt zlib data logs a marked port addition
//     (upstream ZLibManager.cpp is silent; rule 12 requires the log) and still
//     returns GEM_ERROR.
//  3. PathFinderScheduler worker-seam failures log (marked port addition — the
//     host worker pool has no upstream counterpart): a worker that fails to start,
//     and a worker whose run() rejects mid-request.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GEM_ERROR } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { setZLibCodec, ZLibManager } from "@gemrb-js/formats/plugins/ZLibManager/ZLibManager.js";
import { PF } from "../src/core/PathFinder.js";
import { FindPathRequest } from "../src/core/PathFinderRequest.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Game,
	IE,
	PathFinderScheduler,
	Point,
	FindPathRequestPriority as Priority,
} from "../src/index.js";
import { PROImporter } from "../src/plugins/PROImporter/PROImporter.js";
import { makeTileProps } from "./helpers/tileprops.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
}

test("r1356 PROImporter.open logs the upstream invalid-PRO error and still returns false", () => {
	const imp = new PROImporter();
	const bad = new Uint8Array(64); // no "PRO V1.0" signature
	const { lines, result } = capture(() => imp.open({ bytes: bad, name: "BADPRO" }));
	assert.equal(result, false, "open still refuses the bad file");
	assert.ok(
		lines.some((l) => l.includes("PROImporter") && l.includes("not a valid PRO File")),
		`upstream log emitted (PROImporter.cpp:29–32): ${lines}`,
	);
});

test("r1356 ZLibManager.decompress logs a marked port addition on inflate failure", () => {
	setZLibCodec({
		inflateSync: () => {
			throw new Error("incorrect header check");
		},
	});
	const mgr = new ZLibManager();
	const src = new MemoryStream("x.z", new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
	const dest = new MemoryStream("y", new Uint8Array(16));
	const { lines, result } = capture(() => mgr.decompress(dest, src, 4));
	assert.equal(result, GEM_ERROR, "GEM_ERROR preserved");
	assert.ok(
		lines.some((l) => l.includes("ZLibManager") && l.includes("inflate failed")),
		`rule-12 log emitted: ${lines}`,
	);
	setZLibCodec(null);
});

test("r1356 PathFinderScheduler logs worker start failure (host seam, marked port addition)", () => {
	const { lines, result } = capture(
		() =>
			new PathFinderScheduler({
				mode: "queued",
				workerCount: 2,
				createWorker: () => {
					throw new Error("no worker host");
				},
			}),
	);
	assert.ok(result, "scheduler still constructs in main-thread fallback");
	assert.ok(
		lines.some((l) => l.includes("PathFinderScheduler") && l.includes("failed to start")),
		`rule-12 log emitted: ${lines}`,
	);
});

test("r1356 PathFinderScheduler logs a worker crash mid-request instead of dropping it silently", async () => {
	const scheduler = new PathFinderScheduler({
		mode: "queued",
		workerCount: 1,
		createWorker: () => ({
			run: () => Promise.reject(new Error("boom")),
			stop() {},
		}),
	});
	const game = new Game({ pathFinderScheduler: scheduler });
	const map = new AreaMap("area", null, {
		tileProps: makeTileProps({ width: 20, height: 3, flags: new Uint8Array(60).fill(F.PASSABLE) }),
		stepTime: 566,
		randomFlip: () => false,
	});
	game.addMap(map);
	const actor = new Actor();
	actor.setPos(new Point(24, 18));
	actor.activate();
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	actor.setBase(IE.IE_EA, IE.EA_PC);
	map.addActor(actor, true);
	game.pcs.push(actor);
	const request = new FindPathRequest({
		priority: Priority.Party,
		map,
		instigatorIdentity: actor,
		source: actor.Pos,
		destination: new Point(168, 18),
		actorSMPos: actor.SMPos,
		actorCircleSize: actor.circleSize,
		minDistance: 0,
		pathfindingFlags: PF.SIGHT,
		blocksSearchMaps: actor.blocksSearchMap(),
	});
	scheduler.requestPath(request);
	// the worker rejection is handled on a microtask, so keep the capture open across it
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		game.updateScripts();
		await new Promise((r) => setImmediate(r));
		await new Promise((r) => setImmediate(r));
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	assert.ok(
		lines.some((l) => l.includes("PathFinderScheduler") && l.includes("path computation failed")),
		`rule-12 log emitted on worker crash: ${lines}`,
	);
	scheduler.stop();
});
