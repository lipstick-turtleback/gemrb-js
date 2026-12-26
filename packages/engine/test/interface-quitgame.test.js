// Interface::QuitGame (Interface.cpp:2476–2496): music/ambients end BEFORE the
// game is deleted, BackToMain re-arms the Start script, GSUpdate(true) restarts
// the clock. GetSaveGameIterator store (:1983–1987).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	getNextScript,
	getQuitFlag,
	getSaveGameIterator,
	QuitFlags,
	quitGame,
	setQuitFlag,
	setSaveGameIterator,
} from "../src/core/Interface.js";

test("QuitGame order: cutscene off, music first, then resets (:2478–2492)", () => {
	const calls = [];
	quitGame(false, {
		setCutSceneMode: (off) => calls.push(`cutscene:${off}`),
		music: { hardEnd: () => calls.push("music") },
		audioDriver: {},
		ambientManager: { deactivate: () => calls.push("ambient") },
		musicLoop: { stop: () => calls.push("loop") },
		gameReset: () => calls.push("game"),
		worldmapReset: () => calls.push("worldmap"),
		timer: { update: () => calls.push("timer:update") },
	});
	assert.deepEqual(calls, [
		"cutscene:false",
		"music",
		"ambient",
		"loop",
		"game",
		"worldmap",
		"timer:update",
	]);
});

test("BackToMain re-arms Start via QF_CHANGESCRIPT (:2494–2496)", () => {
	setQuitFlag(QuitFlags.NORMAL);
	quitGame(true, { gameReset: () => {}, timer: { update: () => true } });
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, QuitFlags.CHANGESCRIPT);
	assert.equal(getNextScript(), "Start");
});

test("no audio driver skips the ambient half (:2486 guard)", () => {
	const calls = [];
	quitGame(false, { gameReset: () => calls.push("game"), timer: { update: () => true } });
	assert.deepEqual(calls, ["game"]);
});

test("a missing game-reset seam is logged (rule 12)", () => {
	toggleLogging(true);
	const logs = [];
	addLogWriter({
		writeLogMessage: (m) => logs.push(typeof m === "string" ? m : (m.message ?? "")),
		flush: () => {},
	});
	quitGame(false, {});
	assert.ok(logs.some((l) => l.includes("no game-reset seam")));
});

test("GetSaveGameIterator store (:1983–1987)", () => {
	const it = { getName: () => "iterator" };
	setSaveGameIterator(it);
	assert.equal(getSaveGameIterator(), it);
	setSaveGameIterator(null);
	assert.equal(getSaveGameIterator(), null);
});
