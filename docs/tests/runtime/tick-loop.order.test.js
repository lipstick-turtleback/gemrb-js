// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::Main's per-frame order (Interface.cpp:1030–1079) and Interface::GameLoop
// (Interface.cpp:1892–1913), driven through the real `mainLoopFrame`. The point is the
// order a player feels: timer sweep → HandleEvents/HandleGUIBehaviour → the 1000/15 ms
// gate → GameLoop (freeze-or-update, ChangeMap, UpdateScripts) → colour cycle → draw,
// with drawing happening on every frame and the script pass only on a due tick.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DF } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { globalColorCycle } from "../../../packages/engine/src/core/GUI/GUIAnimation.js";
import { mainLoopFrame, setEventFlagValue } from "../../../packages/engine/src/core/Interface.js";

const harness = (clock) => {
	const seq = [];
	const flagCalls = [];
	const gameControl = {
		getDialogueFlags: () => {
			// HandleGUIBehaviour reads the flags once per frame (:1919), GameLoop once more
			// (:1898) — the count is how the test tells the two passes apart.
			flagCalls.push(1);
			return gameControl.paused ? DF.FREEZE_SCRIPTS : 0;
		},
		changeMap: () => seq.push("changeMap"),
		paused: false,
	};
	const game = {
		selected: [{}],
		getFirstSelectedPC: () => ({ id: 1 }),
		updateScripts: () => seq.push("updateScripts"),
	};
	const timer = {
		update: () => {
			seq.push("timer.update");
			return true;
		},
		freeze: () => seq.push("timer.freeze"),
	};
	const opts = {
		getMilliseconds: () => clock.t,
		frameClock: {},
		gameControl,
		handleEvents: () => seq.push("handleEvents"),
		guiSeams: {},
		gameLoopSeams: { game, gameControl, timer },
		drawWindows: () => seq.push("drawWindows"),
		time: { ticksPerSec: 15 },
	};
	return { seq, opts, gameControl, timer, flagCalls };
};

test("a due frame runs the timer, events, GameLoop, the cycle and the draw in that order (Interface.cpp:1030–1079)", () => {
	setEventFlagValue(1); // EF_CONTROL is set at boot (Interface.h:366)
	const clock = { t: 100 };
	const { seq, opts, flagCalls } = harness(clock);
	const cycleTimes = [];
	const original = globalColorCycle.advanceTime;
	globalColorCycle.advanceTime = (t) => {
		cycleTimes.push(t);
		seq.push("cycle");
	};
	try {
		// 100 - 0 >= trunc(1000/15) = 66 -> the tick is due.
		assert.equal(mainLoopFrame(opts), true);
	} finally {
		globalColorCycle.advanceTime = original;
	}
	assert.deepEqual(seq, [
		"handleEvents",
		"timer.update",
		"changeMap",
		"updateScripts",
		"cycle",
		"drawWindows",
	]);
	assert.deepEqual(cycleTimes, [100], "GlobalColorCycle.AdvanceTime(time) after GameLoop");
	assert.equal(flagCalls.length, 2, "HandleGUIBehaviour then GameLoop read the flags");
	assert.equal(opts.frameClock.lastGameUpdate, 100, "lastGameUpdate is Main's own :1053 sample");
});

test("a frame inside the tick interval only draws (Interface.cpp:1055–1065)", () => {
	setEventFlagValue(0);
	const clock = { t: 100 };
	const { seq, opts, flagCalls } = harness(clock);
	assert.equal(mainLoopFrame(opts), true);
	seq.length = 0;

	clock.t = 150; // 150 - 100 = 50 < 66
	flagCalls.length = 0;
	assert.equal(mainLoopFrame(opts), false);
	assert.deepEqual(seq, ["drawWindows"], "no GameLoop, no cycle, but the frame is drawn");
	assert.equal(flagCalls.length, 1, "only HandleGUIBehaviour read the flags");

	clock.t = 166; // exactly 66 later
	assert.equal(mainLoopFrame(opts), true);
	assert.deepEqual(seq, [
		"drawWindows",
		"timer.update",
		"changeMap",
		"updateScripts",
		"drawWindows",
	]);
});

test("paused: the timer freezes and no scripts run, but ChangeMap still does (Interface.cpp:1898–1910)", () => {
	setEventFlagValue(0);
	const clock = { t: 200 };
	const { seq, opts, gameControl } = harness(clock);
	gameControl.paused = true;
	mainLoopFrame(opts);
	assert.deepEqual(seq, ["timer.freeze", "changeMap", "drawWindows"]);
	assert.ok(!seq.includes("updateScripts"), "a freeze never reaches UpdateScripts");
	assert.ok(seq.includes("changeMap"), "map retargeting is outside the do_update gate");
});

test("no selection: GameLoop never retargets the map (Interface.cpp:1904)", () => {
	setEventFlagValue(0);
	const clock = { t: 300 };
	const { seq, opts, gameControl } = harness(clock);
	opts.gameLoopSeams.game.selected = [];
	mainLoopFrame(opts);
	assert.deepEqual(seq, ["timer.update", "updateScripts", "drawWindows"]);
	assert.ok(!seq.includes("changeMap"));
	assert.equal(gameControl.paused, false);
});
