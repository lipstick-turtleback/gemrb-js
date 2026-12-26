// Universal-engine review (2026-12-14) — two refusals that returned without a log (rule 12).
// UE-WR-4: CheckPartyBanter without banttimg.2da (upstream asserts it, Game.cpp:2510) now logs
// once per Game. UE-PI-7: a CHU slider with no knob steps ignores a click (Slider.cpp:56–81
// divides by KnobStep; the guard is a port addition) and now says why.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Game } from "../src/core/Game.js";
import { Slider } from "../src/core/GUI/Slider.js";

function captureLogs(fn) {
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(m), flush() {} };
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer); // rule 21: the writer does not outlive the test
	}
	return lines.map((m) => `${m.owner ?? ""} ${m.message ?? m}`);
}

const pc = () => ({ validTarget: () => true, getCurrentArea: () => null });

test("UE-WR-4: a missing banttimg.2da refuses banter and logs once (Game.cpp:2510)", () => {
	const game = new Game({ rand: () => 1, gameData: { loadTable: () => null } });
	game.pcs = [pc(), pc()];
	game.gameTime = 10;
	const lines = captureLogs(() => {
		assert.equal(game.checkPartyBanter(), false);
		assert.equal(game.checkPartyBanter(), false);
	});
	const hits = lines.filter((l) => l.includes("banttimg.2da cannot be loaded"));
	assert.equal(hits.length, 1, "one line per Game, not one per tick");
});

test("UE-PI-7: a slider with no knob steps ignores the click and names the control (Slider.cpp:56–81)", () => {
	const slider = new Slider(new Region(0, 0, 60, 10), new Point(2, 3), 0, 0);
	const lines = captureLogs(() => slider.setPositionFromPoint({ x: 30 }));
	assert.equal(slider.getPosition(), 0);
	assert.ok(
		lines.some((l) => l.includes("no knob steps")),
		lines.join("\n"),
	);
});
