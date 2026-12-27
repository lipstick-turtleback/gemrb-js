// SPDX-License-Identifier: GPL-2.0-or-later
// Opening a game folder is the ordinary entry: the engine's armed Start script runs the
// game's own start flow (Interface.cpp:408 `SetNextScript("Start")`). Only the explicit dev
// URL params skip it, and they must never become the default for any game family — the
// regression this pins: a BG:EE / IWD:EE folder used to quickstart into its start area with
// a host-built fighter because the pre-game phase was gated on the BG2 game family.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEntry } from "./boot-entry.js";

const entry = (search, { saveSlot = null, rollsHeroes = true } = {}) =>
	bootEntry({ saveSlot, params: new URLSearchParams(search), rollsHeroes });

test("a plain folder open runs the pre-game start flow for every game family", () => {
	for (const rollsHeroes of [true, false]) {
		const e = entry("", { rollsHeroes });
		assert.deepEqual(e, { debugMode: false, randomHero: false, provisional: false, pregame: true });
	}
	// the dev params of other features must not switch the entry
	assert.equal(entry("?sdl=webgl&nocache=1&area=AR0602").pregame, true);
	assert.equal(entry("?chargen=1").pregame, true);
});

test("only the explicit dev entries skip the pre-game phase", () => {
	assert.deepEqual(entry("?debug=1"), {
		debugMode: true,
		randomHero: false,
		provisional: false,
		pregame: false,
	});
	assert.deepEqual(entry("?chargen=0"), {
		debugMode: false,
		randomHero: false,
		provisional: true,
		pregame: false,
	});
	assert.deepEqual(entry("?hero=random"), {
		debugMode: false,
		randomHero: true,
		provisional: false,
		pregame: false,
	});
	assert.equal(entry("", { saveSlot: "000000001-Quick-Save" }).pregame, false);
});

test("the random-hero shortcut is only for games whose creation it knows, and never wins over debug or a save", () => {
	assert.equal(entry("?hero=random", { rollsHeroes: false }).randomHero, false);
	assert.equal(entry("?hero=random", { rollsHeroes: false }).pregame, true);
	assert.equal(entry("?debug=1&hero=random").randomHero, false);
	assert.equal(entry("?hero=random", { saveSlot: "slot" }).randomHero, false);
	assert.equal(entry("?chargen=0", { saveSlot: "slot" }).provisional, false);
});
