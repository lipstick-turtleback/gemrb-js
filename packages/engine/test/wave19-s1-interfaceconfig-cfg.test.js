// SPDX-License-Identifier: GPL-2.0-or-later
// Wave 19, W19-S1-04 / W19-S1-05 — the InterfaceConfig loader's two silent branches.
//
// (a) LoadFromStream dropped upstream's per-line `Log(WARNING, "Config", "Invalid line {}: {}")`
// (InterfaceConfig.cpp:58–62) and LoadFromCFG dropped the `FlushLogs()` that precedes the throw
// (:409–411); a *missing `readFile` seam* was reported as a *missing file*.
// (b) The pathfinder auto-detect returned the constant 1 where DetectPathfinderThreadsCount
// (:28–36) clamps `Clamp(hw - 1, 2, 8)` — with the hardware count injected (rule 14) — and the
// 65535 ceiling was applied silently (:313–318).
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { StringMap } from "@gemrb-js/formats/core/Strings/StringMap.js";
import {
	CoreInitializationException,
	loadFromCFG,
	loadFromDictionary,
	loadFromStream,
} from "../src/core/InterfaceConfig.js";

/** A StringMap from a plain object, the shape LoadFromDictionary consumes. */
function cfgOf(values) {
	const map = new StringMap();
	for (const [key, value] of Object.entries(values)) map.set(key, value);
	return map;
}

/** Collects every log line (level + owner + text) and the flush count. */
function capture(fn) {
	const lines = [];
	const flushes = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {
			flushes.push(true);
		},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, flushes, result: fn(), error: null };
	} catch (error) {
		return { lines, flushes, result: null, error };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

test("LoadFromStream names an invalid line and its number (InterfaceConfig.cpp:58–62)", () => {
	const logs = capture(() => loadFromStream("# comment\nWidth = 800\nbad line\nHeight=600\n"));
	const settings = logs.result;
	assert.equal(settings.get("Width"), "800");
	assert.equal(settings.get("Height"), "600", "the lines around it still parse");
	assert.equal(settings.contains("bad line"), false);
	const warned = logs.lines.find((line) => line.includes("Invalid line"));
	assert.ok(warned, "the invalid line is reported, not skipped silently (rule 12)");
	assert.match(warned, /Invalid line 3: bad line/, "the 1-based line number and the text (:60–61)");
});

test("LoadFromCFG separates a missing readFile seam from a missing file (W19-S1-04)", () => {
	const seam = capture(() => loadFromCFG("gemrb.cfg", {}));
	assert.ok(seam.error instanceof CoreInitializationException);
	assert.match(seam.error.message, /no readFile seam/, "the wiring gap is named, not mislabelled");
	assert.ok(
		seam.lines.some((line) => line.includes("no readFile seam is wired")),
		"rule 12: the refusal logs with its context",
	);

	const missing = capture(() => loadFromCFG("gemrb.cfg", { readFile: () => null }));
	assert.ok(missing.error instanceof CoreInitializationException);
	assert.equal(missing.error.message, "File not found: gemrb.cfg", "upstream's own text (:410)");
});

test("LoadFromCFG flushes the logs before throwing (InterfaceConfig.cpp:409)", () => {
	let injected = 0;
	const throughSeam = capture(() =>
		loadFromCFG("gone.cfg", { readFile: () => null, flushLogs: () => injected++ }),
	);
	assert.equal(throughSeam.error.name, "CoreInitializationException");
	assert.equal(injected, 1, "the injected flush is called exactly once");

	const throughDefault = capture(() => loadFromCFG("gone.cfg", { readFile: () => null }));
	assert.ok(throughDefault.flushes.length >= 1, "without a seam the core FlushLogs runs (:409)");
});

test("the pathfinder auto-detect is Clamp(hw - 1, 2, 8), from the injected hardware count (:28–36)", () => {
	const detect = (hardware) =>
		loadFromDictionary(cfgOf({ PathfinderThreadsCount: "-1" }), {
			hardwareConcurrency: () => hardware,
		}).PathfinderThreadsCount;
	assert.equal(detect(12), 8, "above the ceiling: 8 (a party of six plus nearby NPCs)");
	assert.equal(detect(9), 8, "9 hardware threads → 8 workers exactly");
	assert.equal(detect(4), 3, "one fewer than the hardware threads");
	assert.equal(detect(3), 2, "2 workers");
	assert.equal(detect(2), 2, "the floor of 2 — never a single worker (:24)");
	assert.equal(detect(1), 2, "1 hardware thread still asks for 2 workers");
	assert.equal(detect(0), 2, "hardware_concurrency() unknown (0) still clamps up to 2");
});

test("the auto-detect logs both numbers at MESSAGE (:308–310)", () => {
	const logs = capture(() =>
		loadFromDictionary(cfgOf({ PathfinderThreadsCount: "-1" }), {
			hardwareConcurrency: () => 12,
		}),
	);
	assert.equal(logs.result.PathfinderThreadsCount, 8);
	assert.ok(
		logs.lines.some((line) =>
			line.includes("Detected 12 hardware thread(s), using 8 pathfinder worker threads."),
		),
		"upstream's Detected line",
	);
});

test("the 65535 ceiling logs before it clamps (:313–318)", () => {
	const logs = capture(() => loadFromDictionary(cfgOf({ PathfinderThreadsCount: "99999" })));
	assert.equal(logs.result.PathfinderThreadsCount, 65535);
	const warned = logs.lines.find((line) => line.includes("PathfinderThreadsCount=99999"));
	assert.ok(warned, "the clamp is not silent (rule 12)");
	assert.match(warned, /above the maximum of 65535/);
});

test("an explicit detect seam still wins over the hardware count", () => {
	const config = loadFromDictionary(cfgOf({ PathfinderThreadsCount: "-1" }), {
		hardwareConcurrency: () => 32,
		detectPathfinderThreadsCount: () => 4,
	});
	assert.equal(config.PathfinderThreadsCount, 4);
});
