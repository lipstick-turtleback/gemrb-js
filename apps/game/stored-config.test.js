// SPDX-License-Identifier: GPL-2.0-or-later
// CONFSTORE-1: the settings page writes every key of gem-baldur.ini, and a reload reads them back.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { FIRST_CONFIG, readStoredConfig, writeStoredConfig } from "./stored-config.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const path = decodeURIComponent(
	new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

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
	assert.equal(first.dictionary.get("Volume SFX"), 65);
	assert.equal(first.dictionary.get("Volume Voices"), 100, "the rest is GemRB's");
	assert.equal(first.dictionary.get("Maximum HP"), 0);
	// DIFFSTART-1: a game nobody has configured starts at Core Rules, not at the easiest level.
	assert.equal(first.game.difficulty, 2);
	first.dictionary.set("Maximum HP", 1);
	first.setGameplayOption("Difficulty Level", 4);
	assert.equal(writeStoredConfig(first.getConfigText(), storage), true);

	// The dictionary belongs to the page, so a reload starts with an empty one.
	first.dictionary.clear();
	const second = await boot(readStoredConfig(storage));
	assert.equal(second.dictionary.get("Maximum HP"), 1);
	assert.equal(second.dictionary.get("Difficulty Level"), 4);
	assert.equal(second.game.difficulty, 4);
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

test("a storage that refuses is reported, not thrown", () => {
	const refuse = () => {
		throw new Error("denied");
	};
	assert.equal(readStoredConfig(refuse), null);
	assert.equal(writeStoredConfig("[Game Options]\n", refuse), false);
	assert.equal(writeStoredConfig(null, memoryStorage()), false);
});
