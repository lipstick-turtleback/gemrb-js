// SPDX-License-Identifier: GPL-2.0-or-later
// AddGameOverrides (core/Interface.cpp:208–283) — the home/profile arm upstream runs *before*
// the game folders. The port had only two of its seven sources and no way to name the EE
// profile folder, so a player's own portraits/characters/sounds/override were invisible
// (wave-13 finding S1-11).
import assert from "node:assert/strict";
import test from "node:test";
import { addGameOverrides, readEngineName } from "../src/core/Interface.js";

/** A ResourceManager stand-in that records (path, name, flags) in call order. */
function recorder() {
	const sources = [];
	return {
		sources,
		addSource(path, name, _factory, flags = 0, isPlainDirectory = false) {
			sources.push({ path, name, flags, isPlainDirectory });
			return true;
		},
	};
}

const config = {
	GamePath: "/games/bg2ee",
	GameLanguagePath: "lang/en_US",
	GameMoviesPath: "movies",
	GamePortraitsPath: "portraits",
	GameSoundsPath: "sounds",
	GameScriptsPath: "scripts",
	GameOverridePath: "override",
	GameProfile: "gemrb",
};

/** The engine.lua shape BG2:EE ships (Interface.cpp:232–242 reads `engine_name`). */
const ENGINE_LUA = `-- engine.lua
engine_name = "Baldur's Gate II - Enhanced Edition"
engine_version = "2.6"
`;

test("readEngineName reads engine_name with upstream's token walk (Interface.cpp:232–242)", () => {
	assert.equal(readEngineName(ENGINE_LUA), "Baldur's Gate II - Enhanced Edition");
	assert.equal(readEngineName(""), "");
	assert.equal(readEngineName("engine_name = 'single quoted'"), "", "no double quote → default");
	assert.equal(
		readEngineName('\n\nengine_name = "first"\nengine_name = "second"\n'),
		"first",
		"the first matching line wins",
	);
});

test("the home arm mounts the seven profile sources with RM_SILENT (Interface.cpp:216–282)", () => {
	const rm = recorder();
	const cfg = { ...config };
	addGameOverrides(rm, cfg, true, {
		userProfilePath: "/home/player/Documents",
		engineLuaText: ENGINE_LUA,
		dirExists: (p) => p === "/home/player/Documents/Baldur's Gate II - Enhanced Edition",
		makeDirectory: () => false,
	});
	assert.deepEqual(
		rm.sources.map((s) => s.name),
		["Movies", "Portraits", "Sounds", "Scripts", "Override"],
		"the profile arm mounts the five non-localized folders, in upstream order",
	);
	// ResourceManager.h:24 — RM_SILENT is 4
	for (const source of rm.sources) assert.equal(source.flags & 4, 4, `${source.name} is RM_SILENT`);
	assert.equal(
		rm.sources[0].path,
		"/home/player/Documents/Baldur's Gate II - Enhanced Edition/movies",
	);
	assert.equal(
		cfg.GameProfile,
		"Baldur's Gate II - Enhanced Edition",
		"the profile folder name becomes config.GameProfile (:253)",
	);
});

test("without engine.lua the game is not EE: no profile source at all (:226–227)", () => {
	const rm = recorder();
	addGameOverrides(rm, { ...config }, true, {
		userProfilePath: "/home/player/Documents",
		engineLuaText: null,
		dirExists: () => true,
	});
	assert.deepEqual(rm.sources, []);
});

test("an engine.lua without engine_name falls back to the literal folder and mkdirs it (:245–247)", () => {
	const rm = recorder();
	const made = [];
	const cfg = { ...config };
	addGameOverrides(rm, cfg, true, {
		userProfilePath: "/home/player/Documents",
		engineLuaText: "-- no name here\n",
		makeDirectory: (p) => {
			made.push(p);
			return true;
		},
		dirExists: (p) => p === "/home/player/Documents/Infinity Engine - Enhanced Edition",
	});
	assert.deepEqual(made, ["/home/player/Documents/Infinity Engine - Enhanced Edition"]);
	assert.equal(rm.sources.length, 5);
	assert.equal(cfg.GameProfile, "Infinity Engine - Enhanced Edition");
});

test("a missing profile folder mounts nothing (:252)", () => {
	const rm = recorder();
	addGameOverrides(rm, { ...config }, true, {
		userProfilePath: "/home/player/Documents",
		engineLuaText: ENGINE_LUA,
		dirExists: () => false,
	});
	assert.deepEqual(rm.sources, []);
});

test("no home directory means no profile arm (:221)", () => {
	const rm = recorder();
	addGameOverrides(rm, { ...config }, true, { userProfilePath: "", engineLuaText: ENGINE_LUA });
	assert.deepEqual(rm.sources, []);
});

test("the game arm keeps its seven sources including the localized pair (:255–282)", () => {
	const rm = recorder();
	addGameOverrides(rm, { ...config }, false);
	assert.deepEqual(
		rm.sources.map((s) => s.name),
		["Movies i18n", "Movies", "Portraits", "Sounds i18n", "Sounds", "Scripts", "Override"],
	);
	assert.deepEqual(
		rm.sources.map((s) => s.flags),
		[0, 0, 0, 0, 0, 0, 0],
		"the game arm is not silent (wave-6 W6-5)",
	);
	assert.equal(rm.sources[0].path, "/games/bg2ee/lang/en_US/movies");
});
