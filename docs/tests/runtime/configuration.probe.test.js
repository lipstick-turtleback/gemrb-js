// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/runtime/configuration.md §4 ("The game-path probe and the version
// check") — `LoadFromDictionary`'s chitin.key guess (`core/InterfaceConfig.cpp:252–284`).
// The chapter test deliberately boots every case with `fileExists: () => true` ("keep the
// probe from reaching its demo fallback"), so the chain itself was unpinned until now:
//   :254–268  GamePath/chitin.key, then ../chitin.key, then ../../chitin.key — the first one
//             that exists is adopted; the demo branch is reached only when all three fail
//             (`gameFound = false` at :265).
//   :269–284  ../demo/chitin.key, then <GemRBPath>/demo/chitin.key; a hit sets GamePath and
//             `GameType = "demo"`.
//   :252      the warning names the configured path before any guess.
// The port keeps the same order (`core/InterfaceConfig.js:239–272`), with `fileExists` and
// `pathJoin` injected.
import assert from "node:assert/strict";
import test from "node:test";
import { loadFromDictionary } from "../../../packages/engine/src/core/InterfaceConfig.js";
import { StringMap } from "../../../packages/engine/src/core/Strings/StringMap.js";

function cfgOf(values) {
	const map = new StringMap();
	for (const [key, value] of Object.entries(values)) map.set(key, value);
	return map;
}

/** Run the loader with a filesystem that only knows `present`; report the probe order. */
function probe(present, values = { GamePath: "/games/bg2" }) {
	const asked = [];
	const config = loadFromDictionary(cfgOf(values), {
		fileExists: (path) => {
			asked.push(path);
			return present.includes(path);
		},
	});
	return { config, asked };
}

test("a valid configured GamePath is probed once and left alone (:254–255)", () => {
	const { config, asked } = probe(["/games/bg2/chitin.key"]);
	assert.deepEqual(asked, ["/games/bg2/chitin.key"]);
	assert.equal(config.GamePath, "/games/bg2");
	assert.equal(config.GameType, "auto", "no demo fallback was reached");
});

test("the parent guesses are tried in order and the first hit is adopted (:257–264)", () => {
	const dotdot = probe(["../chitin.key"]);
	assert.deepEqual(dotdot.asked, ["/games/bg2/chitin.key", "../chitin.key"]);
	assert.equal(dotdot.config.GamePath, "..");

	const dotdotdot = probe(["../../chitin.key"]);
	assert.deepEqual(dotdotdot.asked, ["/games/bg2/chitin.key", "../chitin.key", "../../chitin.key"]);
	assert.equal(dotdotdot.config.GamePath, "../..");
	assert.equal(dotdotdot.config.GameType, "auto");
});

test("no chitin.key anywhere leaves the configured path and type untouched (:265)", () => {
	const { config, asked } = probe([]);
	assert.equal(config.GamePath, "/games/bg2");
	assert.equal(config.GameType, "auto");
	assert.equal(asked.length, 5, "three guesses plus the two demo layouts");
});

test("the demo fallback runs only after both parents fail, ../demo first (:269–276)", () => {
	const { config, asked } = probe(["../demo/chitin.key"]);
	assert.equal(asked.at(-1), "../demo/chitin.key", "the demo layout is the last guess");
	assert.equal(asked.at(-2), "../../chitin.key", "…and it comes after both parents");
	assert.equal(config.GamePath, "../demo");
	assert.equal(config.GameType, "demo");

	// A parent hit wins outright: the demo branch is never evaluated (`gameFound` stays true).
	const both = probe(["../chitin.key", "../demo/chitin.key"]);
	assert.equal(both.config.GamePath, "..");
	assert.equal(both.config.GameType, "auto");
	assert.equal(both.asked.includes("../demo/chitin.key"), false);
});

test("the second demo layout is <GemRBPath>/demo and sets the demo type too (:278–282)", () => {
	const { config, asked } = probe(["/opt/gemrb/demo/chitin.key"], {
		GamePath: "/games/bg2",
		GemRBPath: "/opt/gemrb",
	});
	assert.deepEqual(asked.slice(-2), ["../demo/chitin.key", "/opt/gemrb/demo/chitin.key"]);
	assert.equal(config.GamePath, "/opt/gemrb/demo");
	assert.equal(config.GameType, "demo");
});
