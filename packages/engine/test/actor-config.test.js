// UpdateActorConfig (Actor.cpp:1570–1633) — CFGCache difficulty/nightmare/story law.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { CFGCache, Difficulty, updateActorConfig } from "../src/core/Scriptable/Actor.js";

// difflvls.2da stand-in: mod rows 0=damage, 2=luck, 3=save keyed by difficulty.
const mockGameData = {
	getDifficultyMod: (mod, difficulty) => mod * 100 + difficulty,
};

test("UpdateActorConfig: slider 0 -> Easy, mods from difflvls (Actor.cpp:1601,1625–1627)", () => {
	updateActorConfig({ gameData: mockGameData, getDictionaryValue: (_n, d) => d });
	assert.equal(CFGCache.gameDifficulty, Difficulty.Easy, "slider 0 -> level 1 (Easy)");
	assert.equal(CFGCache.difficultyDamageMod, mockGameData.getDifficultyMod(0, Difficulty.Easy));
	assert.equal(CFGCache.difficultyLuckMod, mockGameData.getDifficultyMod(2, Difficulty.Easy));
	assert.equal(CFGCache.difficultySaveMod, mockGameData.getDifficultyMod(3, Difficulty.Easy));
});

test("UpdateActorConfig: Difficulty Level slider maps +1 (Actor.cpp:1601)", () => {
	updateActorConfig({
		gameData: mockGameData,
		getDictionaryValue: (n, d) => (n === "Difficulty Level" ? 3 : d),
	});
	assert.equal(CFGCache.gameDifficulty, Difficulty.Hard, "slider 3 -> level 4 (Hard)");
});

test("UpdateActorConfig: Nightmare Mode forces Insane + HOFMode (Actor.cpp:1593–1599)", () => {
	const game = { hofMode: false, getPartySize: () => 0, getPC: () => null };
	let setVal = null;
	updateActorConfig({
		game,
		gameData: mockGameData,
		getDictionaryValue: (n, d) => (n === "Nightmare Mode" ? 1 : d),
		setDictionaryValue: (n, v) => {
			if (n === "Difficulty Level") setVal = v;
		},
	});
	assert.equal(CFGCache.gameDifficulty, Difficulty.Insane);
	assert.equal(game.hofMode, true);
	assert.equal(setVal, Difficulty.Hard, "GUIOPT Difficulty Level set to Hard");
});

test("UpdateActorConfig: clamps to Easy..Insane (Actor.cpp:1623)", () => {
	updateActorConfig({
		gameData: mockGameData,
		getDictionaryValue: (n, d) => (n === "Difficulty Level" ? 99 : d),
	});
	assert.equal(CFGCache.gameDifficulty, Difficulty.Insane, "clamped high");
});

test("UpdateActorConfig: Story Mode applies OHSMODE1 and sets Easy (Actor.cpp:1604–1614)", () => {
	const pc = { name: "PC" };
	const game = { hofMode: false, getPartySize: () => 1, getPC: () => pc };
	const cast = [];
	// reset storyMode latch so the transition fires
	CFGCache.storyMode = 0;
	updateActorConfig({
		game,
		gameData: mockGameData,
		applySpell: (ref, target) => cast.push([ref, target]),
		getDictionaryValue: (n, d) => (n === "Story Mode" ? 1 : d),
		setDictionaryValue: () => {},
	});
	assert.equal(CFGCache.gameDifficulty, Difficulty.Easy);
	assert.deepEqual(cast, [["OHSMODE1", pc]], "story mode casts OHSMODE1 on each PC");
	assert.equal(CFGCache.storyMode, 1);
});
