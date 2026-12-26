// SPDX-License-Identifier: GPL-2.0-or-later
// r2285 (SOAK-10): log arguments format like upstream's fmt — a Point prints through
// fmt::formatter<GemRB::Point> as "(x, y)" (Region.h:236–262), and FindPath's debug
// line names the requester (PathFinderScheduler.cpp:791–795, ActorPathContext.scriptName).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	log,
	setConsoleSink,
	setConsoleWindowLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { calculateRequestedPath } from "../src/core/PathFinderWorker.js";

function capture(fn) {
	const lines = [];
	setConsoleWindowLogLevel(LogLevel.DEBUG);
	setConsoleSink((msg) => lines.push(msg.message));
	try {
		fn();
	} finally {
		setConsoleSink(null);
	}
	return lines;
}

test("a Point argument prints as (x, y); plain objects keep the snapshot", () => {
	assert.equal(String(new Point(923, 655)), "(923, 655)");
	const lines = capture(() =>
		log(LogLevel.ERROR, "Test", "at {} with {}", new Point(1, 2), { plain: 3 }),
	);
	assert.deepEqual(lines, ['at (1, 2) with {"plain":3}']);
});

test("FindPath's debug line names the requester and its points", () => {
	const request = {
		actorCircleSize: 1,
		selfBumpable: true,
		instigatorScriptName: "IMOEN2",
		source: new Point(5, 6),
		destination: new Point(5, 6), // start == goal: FindPath returns right after its debug line
		minDistance: 0,
		pathfindingFlags: 0,
	};
	const tileProps = { size: { w: 4, h: 4, pointInside: () => true }, querySearchMap: () => 1 };
	setDebugMode(DebugMode.PATHFINDER);
	let lines;
	try {
		lines = capture(() => calculateRequestedPath({}, tileProps, request, {}));
	} finally {
		setDebugMode(DebugMode.NONE);
	}
	assert.ok(
		lines.includes(
			"caller = IMOEN2, source = (5, 6), destination = (5, 6), dist = 0, actorCircleSize = 1",
		),
		lines.join("\n"),
	);
});
