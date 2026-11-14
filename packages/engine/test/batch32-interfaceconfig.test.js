// Batch 32 InterfaceConfig CoreSettings (round 408, partial): the engine
// configuration data shape with upstream defaults, CoreInitializationException,
// MAX_CD. The loaders (LoadFromArgs/Dictionary/CFG) are stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CoreInitializationException,
	CoreSettings,
	loadFromDictionary,
	MAX_CD,
	StringMap,
} from "../src/index.js";

test("CoreSettings path defaults (InterfaceConfig.h:27–47)", () => {
	const c = new CoreSettings();
	assert.equal(c.GamePath, ".");
	assert.equal(c.GameDataPath, "data");
	assert.equal(c.GameOverridePath, "override");
	assert.equal(c.GameLanguagePath, "lang/en_US");
	assert.equal(c.CachePath, "./Cache2");
	assert.equal(c.CD.length, MAX_CD);
	assert.equal(MAX_CD, 6);
	assert.ok(Array.isArray(c.CD[0]));
});

test("CoreSettings video/gameplay defaults (InterfaceConfig.h:64–86)", () => {
	const c = new CoreSettings();
	assert.equal(c.Width, 640);
	assert.equal(c.Height, 480);
	assert.equal(c.Bpp, 32);
	assert.equal(c.MaxPartySize, 6);
	assert.equal(c.GUIEnhancements, 23);
	assert.equal(c.Logging, true);
	assert.equal(c.LogColor, -1);
	assert.equal(c.SaveAsOriginal, 1);
	assert.equal(c.CaseSensitive, true);
});

test("CoreSettings input/pathfinder defaults (InterfaceConfig.h:55–101)", () => {
	const c = new CoreSettings();
	assert.equal(c.GamepadSupport, 1);
	assert.equal(c.DoubleClickDelay, 250);
	assert.equal(c.ActionRepeatDelay, 250);
	assert.equal(c.TouchInput, -1);
	assert.equal(c.SystemEncoding, "UTF-8");
	assert.equal(c.PathfinderThreadsCount, -1);
	assert.equal(c.PathfinderMainThreadMode, "immediate");
	assert.ok(c.vars instanceof StringMap);
});

test("CoreSettings fields are mutable", () => {
	const c = new CoreSettings();
	c.Width = 1024;
	c.GameType = "bg2";
	c.vars.set("Foo", 1);
	assert.equal(c.Width, 1024);
	assert.equal(c.GameType, "bg2");
	assert.equal(c.vars.get("Foo"), 1);
});

test("CoreInitializationException is an Error (InterfaceConfig.h:13–16)", () => {
	const e = new CoreInitializationException("bad config");
	assert.ok(e instanceof Error);
	assert.equal(e.name, "CoreInitializationException");
	assert.equal(e.message, "bad config");
});

// ── stage 2: LoadFromDictionary ─────────────────────────────────────────────

const cfgOf = (obj) => {
	const m = new StringMap();
	for (const [k, v] of Object.entries(obj)) m.set(k, String(v));
	return m;
};

test("LoadFromDictionary maps int + string keys (InterfaceConfig.cpp:154–224)", () => {
	const cfg = loadFromDictionary(
		cfgOf({ Width: "1024", Height: "768", GameType: "bg2", Bpp: "16" }),
	);
	assert.equal(cfg.Width, 1024);
	assert.equal(cfg.Height, 768);
	assert.equal(cfg.Bpp, 16);
	assert.equal(cfg.GameType, "bg2");
});

test("LoadFromDictionary clamps MaxPartySize to [1,10] (InterfaceConfig.cpp:175)", () => {
	assert.equal(loadFromDictionary(cfgOf({ MaxPartySize: "0" })).MaxPartySize, 1);
	assert.equal(loadFromDictionary(cfgOf({ MaxPartySize: "99" })).MaxPartySize, 10);
	assert.equal(loadFromDictionary(cfgOf({ MaxPartySize: "6" })).MaxPartySize, 6);
});

test("LoadFromDictionary GamePath guessing via chitin.key (InterfaceConfig.cpp:249–281)", () => {
	const cfg = loadFromDictionary(cfgOf({ GamePath: "/bad" }), {
		fileExists: (p) => p === "../chitin.key",
		pathJoin: (...p) => p.join("/"),
	});
	assert.equal(cfg.GamePath, "..");
});

test("LoadFromDictionary pathfinder threads + mode (InterfaceConfig.cpp:305–326)", () => {
	const cfg = loadFromDictionary(
		cfgOf({ PathfinderThreadsCount: "-1", PathfinderMainThreadMode: "bogus" }),
		{
			detectPathfinderThreadsCount: () => 4,
		},
	);
	assert.equal(cfg.PathfinderThreadsCount, 4, "auto-detect");
	assert.equal(cfg.PathfinderMainThreadMode, "immediate", "invalid mode reset");
	assert.equal(
		loadFromDictionary(cfgOf({ PathfinderThreadsCount: "99999" })).PathfinderThreadsCount,
		65535,
	);
});

test("LoadFromDictionary CD defaults + remaining vars (InterfaceConfig.cpp:328–358)", () => {
	const cfg = loadFromDictionary(cfgOf({ GamePath: "/game", MyVar: "42" }), {
		pathJoin: (...p) => p.join("/"),
	});
	assert.deepEqual(cfg.CD[0], ["/game/CD1", "/game/data/CD1"]);
	assert.equal(cfg.vars.get("MyVar"), 42);
});
