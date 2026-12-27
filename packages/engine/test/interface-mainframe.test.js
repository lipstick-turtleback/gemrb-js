// One frame of Interface::Main (Interface.cpp:995–1081): the tick gate
// (oneTick = 1000/Time.ticksPerSec, :1054–1055), flag drain while quitting is
// pending (:1041–1043), events only with a game control (:1045–1050), and the
// DrawFPS counter math (:1066–1074).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EventFlags,
	getQuitFlag,
	mainLoopFrame,
	QuitFlags,
	setEventFlag,
	setNextScript,
	setQuitFlag,
	setTimer,
	setTimerClock,
} from "../src/core/Interface.js";

test("the tick gate runs GameLoop only once per oneTick (:1054–1060)", () => {
	let now = 1000;
	const gc = { getDialogueFlags: () => 0, changeMap: () => true };
	const calls = [];
	const opts = {
		getMilliseconds: () => now,
		gameControl: gc,
		gameLoopSeams: {
			game: { selected: [], updateScripts: () => calls.push("scripts") },
			gameControl: gc,
			timer: {
				update: () => {
					calls.push("tick");
					return true;
				},
			},
		},
		time: { ticksPerSec: 15 }, // oneTick = 66ms
		lastGameUpdate: 0,
	};
	assert.equal(mainLoopFrame(opts), true); // 1000 - 0 >= 66
	assert.equal(mainLoopFrame(opts), false); // same instant, gated
	now += 66;
	assert.equal(mainLoopFrame(opts), true); // tick fires again
	assert.deepEqual(calls, ["tick", "scripts", "tick", "scripts"]);
});

test("HandleFlags is drained while quitting is pending, never past KILL (:1041–1043)", () => {
	setQuitFlag(QuitFlags.NORMAL);
	setNextScript("Start");
	setQuitFlag(QuitFlags.CHANGESCRIPT);
	const seen = [];
	mainLoopFrame({
		flagsSeams: { guiscript: { loadScript: (s) => seen.push(s), runFunction: () => {} } },
	});
	assert.deepEqual(seen, ["Start"]); // CHANGESCRIPT drained (nextScript default Start)
	assert.equal(getQuitFlag(), QuitFlags.NORMAL);

	setQuitFlag(QuitFlags.KILL);
	const seen2 = [];
	mainLoopFrame({
		flagsSeams: { guiscript: { loadScript: (s) => seen2.push(s), runFunction: () => {} } },
	});
	assert.deepEqual(seen2, []); // KILL: the while-loop must not run
	assert.equal(getQuitFlag(), QuitFlags.KILL);
});

test("events and GUI behaviour need a game control (:1045–1050)", () => {
	setEventFlag(EventFlags.ACTION);
	const calls = [];
	mainLoopFrame({
		gameControl: null,
		handleEvents: () => calls.push("events"),
		guiSeams: { vars: { get: () => -3, set: () => {} }, runGUI: (m, f) => calls.push(`${m}.${f}`) },
	});
	assert.deepEqual(calls, []);
	const gc = { getDialogueFlags: () => 0, setDialogueFlags: () => {} };
	mainLoopFrame({
		gameControl: gc,
		handleEvents: () => calls.push("events"),
		guiSeams: { vars: { get: () => -3, set: () => {} } },
	});
	assert.deepEqual(calls, ["events"]); // flags cleared by drain? still set — ran once
});

test("DrawFPS counters (:1066–1074)", () => {
	let now = 0;
	const drawn = [];
	const fpsState = { frame: 0, timebase: 0, frames: 0, text: "???.??? fps" };
	const opts = { getMilliseconds: () => now, fpsState, drawFPS: (t) => drawn.push(t) };
	mainLoopFrame(opts);
	assert.equal(fpsState.frame, 1);
	assert.equal(drawn.length, 1);
	now = 1500; // > 1s since timebase
	mainLoopFrame(opts);
	assert.equal(fpsState.frames, (2 * 1000) / 1500); // 2 frames over 1500ms
	assert.equal(fpsState.frame, 0);
	assert.equal(fpsState.timebase, 1500);
	assert.equal(fpsState.text, "1.333 fps");
});

test("r1740 S1-18: the timer sweep uses the previous frame's sample, not a fresh one", () => {
	let fired = 0;
	let clockNow = 5000;
	setTimerClock(() => clockNow);
	const timer = setTimer(() => fired++, 1000); // fireDate = 6000
	let now = 9000;
	const frameClock = { now: 5000 }; // Main's `time` from the previous iteration (:1024 seed)
	const opts = { getMilliseconds: () => now, frameClock, time: { ticksPerSec: 15 } };
	mainLoopFrame(opts);
	assert.equal(fired, 0, "the sweep ran at 5000, before the timer's 6000 fire date");
	assert.equal(frameClock.now, 9000, "the new sample becomes Main's `time` (:1052)");
	clockNow = 9200; // so the fire at the next sweep re-arms to 10200
	mainLoopFrame(opts); // sweep now at 9000 → the timer fires
	assert.equal(fired, 1);
	now = 9010;
	mainLoopFrame(opts);
	assert.equal(fired, 1, "it re-arms, so it does not fire again yet");
	timer.invalidate();
});

test("SCRIPTCHAIN-1: scripts that hand on while they load all run in one frame (Interface.cpp:1040–1043)", {
	timeout: 5000,
}, () => {
	const next = { Skills: "Proficiencies", Proficiencies: "Name" };
	const run = (first, chain) => {
		const loaded = [];
		const guiscript = {
			loadScript() {},
			runFunction(name) {
				loaded.push(name);
				if (chain[name]) setNextScript(chain[name]);
			},
		};
		setQuitFlag(QuitFlags.NORMAL); // an earlier test leaves KILL
		setNextScript(first);
		try {
			mainLoopFrame({ flagsSeams: { guiscript } });
			return [loaded, getQuitFlag()];
		} finally {
			setQuitFlag(QuitFlags.NORMAL);
		}
	};
	assert.deepEqual(run("Skills", next), [["Skills", "Proficiencies", "Name"], QuitFlags.NORMAL]);
	// two that ask for each other would hold upstream for ever; here the next frame goes on
	assert.deepEqual(run("A", { A: "B", B: "A" }), [["A", "B"], QuitFlags.CHANGESCRIPT]);
	assert.deepEqual(run("A", { A: "A" }), [["A"], QuitFlags.CHANGESCRIPT]);
});

test("UE-LOOP-1: a HandleFlags pass that clears nothing ends the drain with a log", {
	timeout: 5000,
}, () => {
	// Bit 64 is no QuitFlags member, so no HandleFlags arm clears it (Interface.cpp:815–857):
	// upstream's `while (QuitFlag && QuitFlag != QF_KILL)` (:1041) would spin on it forever.
	setQuitFlag(64);
	try {
		assert.doesNotThrow(() => mainLoopFrame({ flagsSeams: {} }));
		assert.equal(getQuitFlag(), 64, "the flag is left for the next frame");
	} finally {
		setQuitFlag(QuitFlags.NORMAL);
	}
});

test("the loop stands still while a film plays, as PlayMovie blocks it upstream (MOVIE-4)", () => {
	let now = 1000;
	let playing = true;
	let ticks = 0;
	const gameControl = { getDialogueFlags: () => 0, changeMap: () => true };
	const frameClock = {};
	const frame = () => {
		now += 100;
		return mainLoopFrame({
			moviePending: () => playing,
			getMilliseconds: () => now,
			gameControl,
			frameClock,
			gameLoopSeams: {
				game: { selected: [], updateScripts() {} },
				gameControl,
				timer: { update: () => Boolean(++ticks) },
			},
			time: { ticksPerSec: 15 },
			lastGameUpdate: 0,
		});
	};
	for (let i = 0; i < 50; i++) assert.equal(frame(), false);
	assert.equal(ticks, 0);
	assert.equal(frameClock.now, now, "the time of the film is not made up for");
	playing = false;
	frame();
	assert.equal(ticks, 1);
});
