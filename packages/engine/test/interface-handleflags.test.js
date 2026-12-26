// Interface::SetupLoadGame (Interface.cpp:2500–2504) and the HandleFlags law
// (:817–894): flag order, the EXITGAME→KILL short-circuit, the queued-save
// reset (:849), "No game to enter..." (:886–887), and CHANGESCRIPT dispatch.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	EventFlags,
	getEventFlag,
	getQuitFlag,
	handleFlags,
	QuitFlags,
	setNextScript,
	setQuitFlag,
	setupLoadGame,
} from "../src/core/Interface.js";
import { GAMVersion } from "../src/core/versions.js";

const fakeSave = {
	getName: () => "quick",
	getGame: () => "g",
	getSave: () => "s",
	getWmap: () => null,
};

test("SetupLoadGame queues the save and sets QF_LOADGAME (:2500–2504)", () => {
	setQuitFlag(QuitFlags.NORMAL);
	setupLoadGame(fakeSave, GAMVersion.BG2);
	assert.equal(getQuitFlag() & QuitFlags.LOADGAME, QuitFlags.LOADGAME);
});

test("HandleFlags drains LOADGAME and clears the queued holder (:845–851)", () => {
	setQuitFlag(QuitFlags.NORMAL);
	setupLoadGame(fakeSave);
	const loaded = [];
	handleFlags({ loadGame: (save, ver) => loaded.push({ save, ver }) });
	assert.equal(loaded[0].save, fakeSave);
	assert.equal(loaded[0].ver, GAMVersion.GemRB);
	assert.equal(getQuitFlag() & QuitFlags.LOADGAME, 0);
	// second pump: holder was reset, nothing loads again
	handleFlags({ loadGame: (save) => loaded.push({ save }) });
	assert.equal(loaded.length, 1);
	assert.equal(getEventFlag(), EventFlags.CONTROL); // :819 context clear
});

test("PR57-7: a second SetupLoadGame before the frame replaces the first (:2500–2504)", () => {
	setQuitFlag(QuitFlags.NORMAL);
	const other = { ...fakeSave, getName: () => "B" };
	setupLoadGame(fakeSave);
	setupLoadGame(other, GAMVersion.BG2);
	const loaded = [];
	handleFlags({ loadGame: (save, ver) => loaded.push({ save, ver }) });
	assert.deepEqual(loaded, [{ save: other, ver: GAMVersion.BG2 }], "one load, the last request");
});

test("EXITGAME tears down then becomes KILL (:821–843)", () => {
	setQuitFlag(QuitFlags.EXITGAME);
	const calls = [];
	handleFlags({
		closeAllWindows: () => calls.push("close"),
		quitGame: (exit) => calls.push(`quit:${exit}`),
		loadGame: () => calls.push("load"),
	});
	assert.deepEqual(calls, ["close", "quit:true"]); // windows BEFORE teardown (:824)
	assert.equal(getQuitFlag(), QuitFlags.KILL);
	assert.ok(!calls.includes("load")); // :842 return — no load even if queued
});

test("ENTERGAME without a game logs and falls back to QUITGAME (:886–887)", () => {
	toggleLogging(true);
	const logs = [];
	addLogWriter({
		writeLogMessage: (m) => logs.push(typeof m === "string" ? m : (m.message ?? "")),
		flush: () => {},
	});
	setQuitFlag(QuitFlags.ENTERGAME);
	handleFlags({ game: null });
	assert.ok(logs.some((l) => l.includes("No game to enter")));
	assert.equal(getQuitFlag() & QuitFlags.QUITGAME, QuitFlags.QUITGAME);
});

test("CHANGESCRIPT dispatches the GUI script (:889–893)", () => {
	setQuitFlag(QuitFlags.NORMAL);
	setNextScript("Start");
	const calls = [];
	handleFlags({
		guiscript: { loadScript: (s) => calls.push(s), runFunction: (s, f) => calls.push(`${s}:${f}`) },
	});
	assert.deepEqual(calls, ["Start", "Start:OnLoad"]);
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, 0);
});
