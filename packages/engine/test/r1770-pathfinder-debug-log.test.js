// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * r1770 — the pathfinder debug traces (plan §4 item 1.10).
 *
 * `LogDebugPathfinder` (PathFinder.h:31–38) is upstream's DEBUG channel gated on
 * the PATHFINDER debug bit, shared by the pathfinder and its scheduler "so
 * neither spams a plain debug build with per-request output". The port lacked it
 * entirely, which is why `Actor::NewPath` and `FindPath` read SHALLOW: their
 * bodies are mostly these traces. This file pins the gate and the two `NewPath`
 * lines (the abandon branch and the re-path branch), including their argument
 * order — the traces name the saved destination, because upstream's `WalkTo`
 * takes its first argument by reference.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { findPath, logDebugPathfinder } from "../src/core/PathFinder.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { MAX_PATH_TRIES } from "../src/core/Scriptable/Movable.js";
import { makeTileProps } from "./helpers/tileprops.js";

/** Capture DEBUG lines while `fn` runs (the ability-tables.test.js pattern). */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(m);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.DEBUG);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

/**
 * Set the PATHFINDER bit for one block, then clear it. BitOp has no UNSET
 * (globals.h:227–249: SET/AND/OR/XOR/NAND), so clearing is NAND — `value & ~flags`.
 */
function withPathfinderDebug(fn) {
	setDebugMode(DebugMode.PATHFINDER, BitOp.SET);
	try {
		return fn();
	} finally {
		setDebugMode(DebugMode.PATHFINDER, BitOp.NAND);
	}
}

/** The line's text, whichever shape the logger hands us. */
function lineText(m) {
	if (typeof m === "string") return m;
	return `${m.owner ?? ""} ${m.message ?? ""} ${JSON.stringify(m.args ?? [])}`;
}

test("logDebugPathfinder is silent unless the PATHFINDER debug bit is set", () => {
	const quiet = captureLogs(() => logDebugPathfinder("FindPath", "Pathing failed for {}", "BOB"));
	assert.deepEqual(quiet.lines, []);

	const loud = captureLogs(() =>
		withPathfinderDebug(() => logDebugPathfinder("FindPath", "Pathing failed for {}", "BOB")),
	);
	assert.equal(loud.lines.length, 1);
	const text = lineText(loud.lines[0]);
	assert.match(text, /FindPath/);
	assert.match(text, /Pathing failed for/);
	assert.match(text, /BOB/);
});

/** A stand-in Actor for `newPath`: the method only reads these fields. */
function newPathHarness({ pathTries, destination }) {
	const calls = [];
	const actor = {
		Destination: destination,
		Pos: new Point(100, 100),
		pathTries,
		InternalFlags: 0,
		pathfindingDistance: 4,
		requestedGoalDistance: 8,
		CurrentAction: { actionID: 42 },
		getScriptName: () => "HARNESS",
		getMovementState: () => 3,
		clearPath: (flag) => calls.push(["clearPath", flag]),
		resetPathTries: () => calls.push(["resetPathTries"]),
		walkTo: (...args) => calls.push(["walkTo", ...args]),
	};
	return { actor, calls };
}

test("NewPath's abandon branch logs the tries, the max and the action id, then clears", () => {
	const { actor, calls } = newPathHarness({
		pathTries: MAX_PATH_TRIES + 1,
		destination: new Point(200, 200),
	});
	const { lines } = captureLogs(() =>
		withPathfinderDebug(() => Actor.prototype.newPath.call(actor)),
	);
	assert.equal(lines.length, 1);
	const text = lineText(lines[0]);
	assert.match(text, /PATH-TRIES ABANDON/);
	assert.match(text, /HARNESS/);
	assert.match(text, /42/); // the action id rides the line
	assert.deepEqual(calls, [["clearPath", true], ["resetPathTries"]]);
});

test("the re-path branch logs minDist/requestedDist/state and walks the saved destination", () => {
	const destination = new Point(200, 200);
	const { actor, calls } = newPathHarness({ pathTries: 1, destination });
	const { lines } = captureLogs(() =>
		withPathfinderDebug(() => Actor.prototype.newPath.call(actor)),
	);
	assert.equal(lines.length, 1);
	const text = lineText(lines[0]);
	assert.match(text, /re-path at/);
	assert.match(text, /minDist=4/);
	assert.match(text, /requestedDist=8/);
	assert.match(text, /state=3/);
	// WalkTo gets the saved destination: upstream's comment says the argument is
	// taken by reference, so the debug line and the walk share one value.
	assert.equal(calls.length, 1);
	assert.equal(calls[0][0], "walkTo");
	assert.equal(calls[0][1], destination);
});

test("NewPath logs nothing when the destination already is the position", () => {
	const pos = new Point(100, 100);
	const { actor, calls } = newPathHarness({ pathTries: 1, destination: pos });
	const { lines } = captureLogs(() =>
		withPathfinderDebug(() => Actor.prototype.newPath.call(actor)),
	);
	assert.deepEqual(lines, []);
	assert.deepEqual(calls, []);
});

test("FindPath's 'can't fit' branch is traced only when the PATHFINDER bit is set", () => {
	// a 3x3 searchmap of impassable tiles: the goal has no room for the circle,
	// so upstream logs "can't fit in destination" and returns early
	const tileProps = makeTileProps({ width: 3, height: 3, props: new Array(9).fill(0) });
	const run = () =>
		findPath(
			tileProps,
			tileProps,
			{ x: 16, y: 16 },
			{ x: 160, y: 160 },
			{ circleSize: 2, scriptName: "CANTFIT" },
			0,
		);
	const quiet = captureLogs(run);
	const traced = captureLogs(() => withPathfinderDebug(run));
	assert.equal(quiet.lines.length, 0, "no trace without the PATHFINDER bit");
	const fit = traced.lines.map(lineText).filter((t) => /can't fit in destination/.test(t));
	assert.equal(fit.length, 1, traced.lines.map(lineText).join(" | "));
	assert.match(fit[0], /CANTFIT/);
});
