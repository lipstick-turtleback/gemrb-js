// SPDX-License-Identifier: GPL-2.0-or-later
// CONFSTORE-1: the settings page writes every key of gem-baldur.ini, and a reload reads them back.

import assert from "node:assert/strict";
import test from "node:test";
import { AUTOPAUSE, bootEngine, SK } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { FIRST_CONFIG, readStoredConfig, writeStoredConfig } from "./stored-config.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const path = gameFolder("Baldur's Gate II Enhanced Edition/");

function memoryStorage(entries = []) {
	const map = new Map(entries);
	const store = {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => map.set(key, String(value)),
	};
	return () => store;
}

const boot = (iniText) =>
	bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path, iniText },
		logger: quiet,
	});

test("a setting changed on the settings page is still changed after a reload", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const storage = memoryStorage();
	assert.equal(readStoredConfig(storage), null);
	const first = await boot(readStoredConfig(storage) ?? FIRST_CONFIG);
	assert.equal(first.dictionary.get("Volume Music"), 50);
	assert.equal(first.dictionary.get("Volume SFX"), 50);
	assert.equal(first.dictionary.get("Volume Ambients"), 50);
	assert.equal(first.dictionary.get("Volume Movie"), 70);
	assert.equal(first.dictionary.get("Gore"), 1, "as the original starts (owner)");
	assert.equal(first.dictionary.get("Volume Voices"), 100, "the rest is GemRB's");
	const firstSettings = {
		GUIEnhancements: 63,
		"Auto Pause Center": 1,
		"Critical Hit Screen Shake": 0,
		"Hotkeys On Tooltips": 1,
		"Nightmare Mode": 0,
		"Story Mode": 0,
		"Display Movie Subtitles": 1,
		"Display Subtitles": 1,
		Subtitles: 1,
		Tooltips: 20,
		"Bored Timeout": 3000,
		"Zoom Lock": 0,
		"Always Dither": 1,
		Cheats: 0,
	};
	for (const [key, value] of Object.entries(firstSettings))
		assert.equal(first.dictionary.get(key), value, key);
	const paused = first.dictionary.get("Auto Pause State");
	const reasons = Object.keys(AUTOPAUSE).filter((name) => paused & (1 << AUTOPAUSE[name]));
	assert.deepEqual(reasons, ["WOUNDED", "DEAD", "ENEMY", "TRAP"]);
	assert.equal(first.dictionary.get("Maximum HP"), 0);
	// FIRSTSET-1: on this page a new player starts at Normal; the engine's own start is Core Rules.
	assert.equal(first.game.difficulty, 1);
	// KEYSCROLL-1: a value the options slider can hold (0 to 50 in steps of 5).
	assert.equal(first.dictionary.get("Keyboard Scroll Speed"), 20);
	first.dictionary.set("Auto Pause State", 0);
	first.dictionary.set("Maximum HP", 1);
	first.dictionary.set("Critical Hit Screen Shake", 1);
	first.dictionary.set("GUIEnhancements", 16);
	first.setGameplayOption("Keyboard Scroll Speed", 35);
	first.setGameplayOption("Difficulty Level", 4);
	assert.equal(writeStoredConfig(first.getConfigText(), storage), true);

	// The dictionary belongs to the page, so a reload starts with an empty one.
	first.dictionary.clear();
	const second = await boot(readStoredConfig(storage));
	assert.equal(second.dictionary.get("Auto Pause State"), 0);
	assert.equal(second.dictionary.get("GUIEnhancements"), 16);
	assert.equal(second.dictionary.get("Critical Hit Screen Shake"), 1);
	assert.equal(second.dictionary.get("Maximum HP"), 1);
	assert.equal(second.dictionary.get("Difficulty Level"), 4);
	assert.equal(second.game.difficulty, 4);
	const gc = second.control;
	gc.scrollKeysActive = SK.RIGHT;
	assert.equal(gc.services.getDictionary("Zoom Lock", 1), 0, "the wheel zooms");
	gc.applyKeyScrolling();
	assert.equal(gc.vpVector.x, 35, "the arrow keys move by the stored speed (KEYSCROLL-1)");
	assert.equal(second.dictionary.get("HP Over Head"), 0, "an untouched setting keeps its default");
});

test("settings stored by an older version are taken over", () => {
	const old = JSON.stringify({ Gore: 1, "Volume Music": 35, Weather: -1, "Difficulty Level": 0 });
	const text = readStoredConfig(memoryStorage([["grb.gameplayOptions", old]]));
	assert.match(text, /^Gore = 1$/mu);
	assert.match(text, /^Volume Music = 35$/mu);
	assert.match(text, /^Weather = 1$/mu, "a value the old reader refused stays at the default");
	assert.match(text, /^\[Game Options\]$/mu);
	assert.match(text, /^Difficulty Level = 2\b/mu, "the unset 0 of the old store is no choice");
});

test("KEYSCROLL-1: a scroll speed nobody chose is dropped once, a chosen one stays", () => {
	const text = (speed) => `[Program Options]\nKeyboard Scroll Speed = ${speed}\nVolume SFX = 65\n`;
	const before = (speed) => readStoredConfig(memoryStorage([["grb.config.ini", text(speed)]]));
	for (const speed of [0, 64])
		assert.equal(
			before(speed),
			"[Program Options]\nVolume SFX = 65\n",
			`${speed} was never chosen`,
		);
	assert.equal(before(30), text(30));

	const storage = memoryStorage();
	writeStoredConfig(text(0), storage);
	assert.match(readStoredConfig(storage), /^Keyboard Scroll Speed = 0$/mu, "0 is a choice now");

	const old = memoryStorage([
		["grb.gameplayOptions", JSON.stringify({ "Keyboard Scroll Speed": 64 })],
	]);
	assert.match(readStoredConfig(old), /^Keyboard Scroll Speed = 20\b/mu);
});

test("ZOOMLOCK-1: a zoom lock nobody chose is lifted once, a chosen one stays", () => {
	const text = "[Graphics]\nZoom Lock = 1\nGore = 1\n";
	const stored = (value) => readStoredConfig(memoryStorage([["grb.config.ini", value]]));
	assert.equal(stored(text), "[Graphics]\nZoom Lock = 0\nGore = 1\n");
	const second = `; stored settings, version 2\n${text}Keyboard Scroll Speed = 0\n`;
	assert.match(stored(second), /^Zoom Lock = 0$/mu);
	assert.match(stored(second), /^Keyboard Scroll Speed = 0$/mu, "version 2 stored it by choice");
	const oldest = memoryStorage([["grb.gameplayOptions", JSON.stringify({ Gore: 1 })]]);
	assert.match(readStoredConfig(oldest), /^Zoom Lock = 0\b/mu);

	const storage = memoryStorage();
	writeStoredConfig(text, storage);
	assert.match(readStoredConfig(storage), /^Zoom Lock = 1$/mu, "locked by the player");
});

test("INFRAOPT-1: group infravision nobody turned on is off once, a chosen one stays", () => {
	const text = "[Game Options]\nInfravision = 1\nZoom Lock = 1\n";
	const storage = memoryStorage([["grb.config.ini", `; stored settings, version 3\n${text}`]]);
	const read = readStoredConfig(storage);
	assert.match(read, /^Infravision = 0$/mu);
	assert.match(read, /^Zoom Lock = 1$/mu, "version 3 stored it by choice");

	writeStoredConfig(text, storage);
	assert.match(readStoredConfig(storage), /^Infravision = 1$/mu, "turned on by the player");
});

test("a storage that refuses is reported, not thrown", () => {
	const refuse = () => {
		throw new Error("denied");
	};
	assert.equal(readStoredConfig(refuse), null);
	assert.equal(writeStoredConfig("[Game Options]\n", refuse), false);
	assert.equal(writeStoredConfig(null, memoryStorage()), false);
});

test("the first BG2:EE session pauses on serious injuries, death, enemies and traps", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const eng = await boot(FIRST_CONFIG);
	await eng.loadCampaignTemplate();
	const actor = eng.createPartyMember({ classId: 2, level: 1, animId: 0x6000, name: "F" });
	const pause = actor.svc().autopause;
	for (const flag of [AUTOPAUSE.TRAP, AUTOPAUSE.WOUNDED, AUTOPAUSE.ENEMY, AUTOPAUSE.DEAD]) {
		assert.equal(pause(AUTOPAUSE.HIT, actor), false);
		assert.equal(pause(flag, actor), true);
		assert.equal(eng.isPaused(), true);
		eng.togglePause();
		assert.equal(eng.isPaused(), false);
	}
});
