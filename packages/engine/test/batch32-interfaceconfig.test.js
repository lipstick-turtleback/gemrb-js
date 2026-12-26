// Batch 32 InterfaceConfig CoreSettings (round 408, partial): the engine
// configuration data shape with upstream defaults, CoreInitializationException,
// MAX_CD. The loaders (LoadFromArgs/Dictionary/CFG) are stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CoreInitializationException,
	CoreSettings,
	loadFromArgs,
	loadFromCFG,
	loadFromDictionary,
	loadFromStream,
	MAX_CD,
	StringMap,
	sanityCheck,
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

test("CoreInitializationException (InterfaceConfig.h:28–31) is an Error", () => {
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

// ── stage 3: LoadFromStream / LoadFromCFG / LoadFromArgs / SanityCheck ──────

test("LoadFromStream parses key=value, skips comments (InterfaceConfig.cpp:41–70)", () => {
	const s = loadFromStream(
		"# comment\nWidth = 800\n\nHeight=600\nbad line\nGameType = bg2 = extra",
	);
	assert.equal(s.get("Width"), "800");
	assert.equal(s.get("Height"), "600");
	assert.equal(s.get("GameType"), "bg2 = extra", "split on first = only");
	assert.equal(s.contains("bad line"), false);
});

test("LoadFromCFG reads via injected reader, throws when missing (InterfaceConfig.cpp:406–414)", () => {
	const s = loadFromCFG("gemrb.cfg", { readFile: () => "Width=1024" });
	assert.equal(s.get("Width"), "1024");
	assert.throws(
		() => loadFromCFG("missing.cfg", { readFile: () => null }),
		CoreInitializationException,
	);
});

test("LoadFromArgs parses CLI flags (InterfaceConfig.cpp:362–404)", () => {
	const cfg = loadFromArgs(["/usr/bin/gemrb", "-q", "-f", "--color", "3", "/game"], {
		pathJoin: (...p) => p.join("/"),
	});
	assert.equal(cfg.AudioDriverName, "none", "-q");
	assert.equal(cfg.FullScreen, true, "-f");
	assert.equal(cfg.LogColor, 3, "--color");
	assert.equal(cfg.GamePath, "/game");
	// AbsoluteGemRBPath is set by LoadFromArgs but not mapped by
	// LoadFromDictionary — it falls through into vars (kept verbatim).
	assert.equal(cfg.AbsoluteGemRBPath, "");
});

test("LoadFromArgs -c loads CFG (InterfaceConfig.cpp:380–384)", () => {
	const cfg = loadFromArgs(["gemrb", "-c", "my.cfg"], {
		readFile: (f) => (f === "my.cfg" ? "Width=320" : null),
		pathJoin: (...p) => p.join("/"),
	});
	assert.equal(cfg.Width, 320);
});

test("a bad GamePath is reported before the guess (InterfaceConfig.cpp:254–257, :270)", async () => {
	const { addLogWriter, toggleLogging, setMainLogLevel, getMainLogLevel } = await import(
		"@gemrb-js/formats/core/Logging/Logging.js"
	);
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(String(m?.message ?? m));
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(-1);
	try {
		loadFromDictionary(cfgOf({ GamePath: "nowhere", GemRBPath: "." }), {
			fileExists: () => false,
		});
	} finally {
		setMainLogLevel(previous);
	}
	assert.ok(
		lines.some((l) => l.includes("Invalid GamePath detected")),
		`expected the upstream warning, got ${JSON.stringify(lines.slice(0, 4))}`,
	);
});

test("SanityCheck logs a version mismatch and keeps going (InterfaceConfig.cpp:35–40)", () => {
	assert.doesNotThrow(() => sanityCheck("0.9.0", "0.9.0"));
	// upstream calls error() and returns (:37–39) — no exception, the boot continues
	assert.doesNotThrow(() => sanityCheck("0.8.0", "0.9.0"));
});
