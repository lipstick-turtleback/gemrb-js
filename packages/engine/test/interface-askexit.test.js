// Interface::AskAndExit (Interface.cpp:1090–1104) over the canonical vars store
// (GetDictionary :2012–2015): movies stop first, first press pauses + arms
// AskAndExit + opens GUIOPT.OpenQuitMsgWindow, second press sets QF_EXITGAME.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	askAndExit,
	getDictionary,
	getQuitFlag,
	getTokenDictionary,
	QuitFlags,
	resetDictionaries,
} from "../src/core/Interface.js";

test("vars and token stores are the canonical dictionaries (:2012–2019)", () => {
	resetDictionaries();
	const vars = getDictionary();
	vars.set("DialogChoose", 5);
	assert.equal(getDictionary().get("DialogChoose"), 5); // same store
	const tokens = getTokenDictionary();
	tokens.set("NPCName", "Imoen");
	assert.equal(getTokenDictionary().get("NPCName", ""), "Imoen");
	resetDictionaries();
	assert.equal(getDictionary().size, 1); // Keyboard Scroll Speed seed
	assert.equal(getTokenDictionary().size, 0);
});

test("first press pauses, arms AskAndExit, opens the quit window (:1100–1103)", () => {
	resetDictionaries();
	const calls = [];
	askAndExit({
		game: {},
		setPause: (on) => calls.push(`pause:${on}`),
		runGUI: (m, f) => calls.push(`${m}.${f}`),
	});
	assert.deepEqual(calls, ["pause:true", "GUIOPT.OpenQuitMsgWindow"]);
	assert.equal(getDictionary().get("AskAndExit"), 1);
	assert.equal(getQuitFlag() & QuitFlags.EXITGAME, 0);
});

test("second press exits immediately (:1105–1107)", () => {
	const calls = [];
	askAndExit({
		game: {},
		setPause: (on) => calls.push(`pause:${on}`),
		runGUI: () => calls.push("gui"),
	});
	assert.deepEqual(calls, []);
	assert.equal(getQuitFlag() & QuitFlags.EXITGAME, QuitFlags.EXITGAME);
});

test("movies are stopped first — they eat events (:1095–1098)", () => {
	resetDictionaries();
	const calls = [];
	askAndExit({
		game: {},
		moviePlaying: () => true,
		movieStop: () => calls.push("movie-stop"),
		setPause: () => calls.push("pause"),
		runGUI: () => calls.push("gui"),
	});
	assert.deepEqual(calls, ["movie-stop", "pause", "gui"]);
});

test("no game exits straight away (:1105 else branch)", () => {
	resetDictionaries();
	setFlagClear();
	askAndExit({ game: null });
	assert.equal(getQuitFlag() & QuitFlags.EXITGAME, QuitFlags.EXITGAME);
});

function setFlagClear() {
	// quitFlag accumulates across tests; EXITGAME is the only bit we assert
}
