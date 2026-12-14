// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/runtime/configuration.md — the CFG parse and the clamps.
//
// `packages/engine/test/batch32-interfaceconfig.test.js` and
// `wave19-s1-interfaceconfig-cfg.test.js` already pin the field-by-field mapping, the
// warning on a bad line, the auto-detect's log line and the 65535 ceiling; this file
// pins the page's own sentences: the first-`=` split, the trim, `atoi`-then-cast, the
// erase law that keeps consumed keys out of `vars`, the literal clamp arithmetic and the
// constructed CD candidates (`core/InterfaceConfig.cpp:42–73,154–216,306–352`).
import assert from "node:assert/strict";
import test from "node:test";
import {
	loadFromDictionary,
	loadFromStream,
} from "../../../packages/engine/src/core/InterfaceConfig.js";
import { StringMap } from "../../../packages/engine/src/core/Strings/StringMap.js";

function cfgOf(values) {
	const map = new StringMap();
	for (const [key, value] of Object.entries(values)) map.set(key, value);
	return map;
}

// `fileExists: () => true` keeps the `GamePath/chitin.key` probe from reaching its demo
// fallback (and logging) in the cases that do not care about it.
const quiet = { fileExists: () => true };

test("the parser splits on the first `=` only and trims both sides (:51–69)", () => {
	const s = loadFromStream(
		"# a comment\n\n   # indented comment\nWidth = 640 \nGamePath = C:\\a=b\n  Height=480\n",
	);
	assert.equal(s.get("Width"), "640", "the value is trimmed");
	assert.equal(s.get("GamePath"), "C:\\a=b", "only the first `=` splits");
	assert.equal(s.get("Height"), "480", "the key is trimmed");
	assert.equal(s.contains("a comment"), false, "the comment line produced no key");
});

test("a line without `=` is dropped, and the lines around it still parse (:59–62)", () => {
	const s = loadFromStream("Width = 800\nthis line has no equals\nHeight=600\n");
	assert.equal(s.get("Width"), "800");
	assert.equal(s.get("Height"), "600");
	assert.equal(s.contains("this line has no equals"), false);
});

test("CONFIG_INT is atoi-then-cast: garbage is 0, a bool field is `v != 0` (:158–165, :179)", () => {
	const c = loadFromDictionary(
		cfgOf({ Width: "abc", Logging: "2", EnableCheatKeys: "0", MaxPartySize: "20" }),
		quiet,
	);
	assert.equal(c.Width, 0, "garbage parses as 0");
	assert.equal(
		loadFromDictionary(cfgOf({ Width: "640px" }), quiet).Width,
		640,
		"atoi reads the leading digits and ignores the rest",
	);
	assert.equal(c.Logging, true, "2 != 0");
	assert.equal(c.CheatFlag, false, "the cfg key is `EnableCheatKeys`, the field is `CheatFlag`");
	assert.equal(c.MaxPartySize, 10, "clamped down to 10");
	assert.equal(loadFromDictionary(cfgOf({ MaxPartySize: "0" }), quiet).MaxPartySize, 1);
});

test("pathfinder threads: detect is Clamp(threads-1, 2, 8), the ceiling is 65535 (:28–32, :306–318)", () => {
	const detected = (hardware) =>
		loadFromDictionary(cfgOf({ PathfinderThreadsCount: "-1" }), {
			...quiet,
			hardwareConcurrency: () => hardware,
		}).PathfinderThreadsCount;
	assert.equal(detected(1), 2, "0 workers is floored to 2");
	assert.equal(detected(8), 7);
	assert.equal(detected(64), 8, "the ceiling is 8");
	assert.equal(
		loadFromDictionary(cfgOf({ PathfinderThreadsCount: "65536" }), quiet).PathfinderThreadsCount,
		65535,
	);
	// a positive value is taken as-is
	assert.equal(
		loadFromDictionary(cfgOf({ PathfinderThreadsCount: "3" }), quiet).PathfinderThreadsCount,
		3,
	);
});

test("the mode clamp keeps `immediate` and `queued` only (:320–327)", () => {
	const mode = (value) =>
		loadFromDictionary(cfgOf({ PathfinderMainThreadMode: value }), quiet).PathfinderMainThreadMode;
	assert.equal(mode("queued"), "queued");
	assert.equal(mode("immediate"), "immediate");
	assert.equal(mode("threaded"), "immediate", "anything else falls back with a WARNING");
});

test("a consumed key is erased, so it cannot also land in `vars` (:161–164, :354–357)", () => {
	const cfg = cfgOf({ MaxPartySize: "7", Foo: "12", Bar: "junk" });
	const c = loadFromDictionary(cfg, quiet);
	assert.equal(c.MaxPartySize, 7);
	assert.equal(c.vars.get("Foo"), 12, "leftovers become integers");
	assert.equal(c.vars.get("Bar"), 0, 'atoi("junk") is 0');
	assert.equal(c.vars.contains("MaxPartySize"), false, "taken keys were erased");
	assert.equal(cfg.contains("MaxPartySize"), false, "the caller's dictionary is consumed");
});

test("CDn: given, it is exploded on the separator and resolved; absent, two paths are built (:329–352)", () => {
	const given = loadFromDictionary(cfgOf({ CD2: "/a:/b" }), {
		...quiet,
		pathListSeparator: ":",
		resolveFilePath: (p) => p.toUpperCase(),
	});
	assert.deepEqual(given.CD[1], ["/A", "/B"]);
	const built = loadFromDictionary(cfgOf({}), quiet);
	assert.deepEqual(
		built.CD[0],
		["./CD1", "./data/CD1"],
		"GamePath/CD1 then GamePath/GameDataPath/CD1",
	);
	assert.equal(built.CD.length, 6, "MAX_CD = 6 (InterfaceConfig.h:24)");
});

test("nine `path_t` fields keep relative defaults; SaveAsOriginal is an int (:38–46, :99)", () => {
	const c = loadFromDictionary(cfgOf({}), quiet);
	assert.deepEqual(
		[
			"GamePath",
			"GameDataPath",
			"GameOverridePath",
			"GameSoundsPath",
			"GameScriptsPath",
			"GamePortraitsPath",
			"GameCharactersPath",
			"GameLanguagePath",
			"GameMoviesPath",
		].map((key) => c[key]),
		[
			".",
			"data",
			"override",
			"sounds",
			"scripts",
			"portraits",
			"characters",
			"lang/en_US",
			"movies",
		],
		"the nine relative path defaults (`InterfaceConfig.h:38–46`)",
	);
	assert.equal(
		c.CachePath,
		"./Cache2",
		"the cache path is relative too, but it is not a game path",
	);
	assert.equal(
		typeof c.SaveAsOriginal,
		"number",
		"an `int` with a flag's meaning (`:99`), not a bool",
	);
	assert.equal(c.SaveAsOriginal, 1);
	assert.equal(typeof c.CheatFlag, "boolean", "its neighbour in the struct IS a bool (`:91`)");
});
