// Tests for the filterable debug logger (engine/src/core/Logging/MainLogger.js) — GemRB
// parity: severity threshold (Logging.cpp:80), INTERNAL never suppressed
// (Logger.h:29), fmt-style `{}` interpolation (Logging.h:31–36), cfg-style
// level parsing (Logging.h:24) and the port-local once() dedupe.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	DebugMode,
	getDebugModes,
	inDebugMode,
	setDebugMode,
} from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	categoryOf,
	createLogger,
	LOG_CATEGORIES,
	LOG_LEVEL,
	LogCategory,
	logFormat,
	logTo,
	OWNER_CATEGORY,
	parseLogLevel,
	routeGemRBLog,
} from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { directoryBytes } from "./helpers/override-bytes.js";

/** Logger that collects entries into an array instead of the console. */
function captureLogger(level) {
	const lines = [];
	const logger = createLogger({ level, now: () => 0, sink: (entry) => lines.push(entry) });
	return { logger, lines, texts: () => lines.map((e) => e.text) };
}

describe("parseLogLevel", () => {
	it("accepts GemRB level names case-insensitively", () => {
		assert.equal(parseLogLevel("debug"), LOG_LEVEL.DEBUG);
		assert.equal(parseLogLevel("WARNING"), LOG_LEVEL.WARNING);
		assert.equal(parseLogLevel("internal"), LOG_LEVEL.INTERNAL);
	});
	it("accepts numeric levels", () => {
		assert.equal(parseLogLevel("4"), LOG_LEVEL.COMBAT);
		assert.equal(parseLogLevel(5), LOG_LEVEL.DEBUG);
		assert.equal(parseLogLevel(-1), LOG_LEVEL.INTERNAL);
	});
	it("falls back for unknown or empty input", () => {
		assert.equal(parseLogLevel("bogus"), LOG_LEVEL.WARNING);
		assert.equal(parseLogLevel(""), LOG_LEVEL.WARNING);
		assert.equal(parseLogLevel(undefined, LOG_LEVEL.DEBUG), LOG_LEVEL.DEBUG);
	});
});

describe("logFormat", () => {
	it("replaces {} placeholders in order", () => {
		assert.equal(
			logFormat("{} casts {} → {}", "MEPHIT#1", "SPIN938", "PC#21"),
			"MEPHIT#1 casts SPIN938 → PC#21",
		);
	});
	it("leaves surplus placeholders and appends surplus args", () => {
		assert.equal(logFormat("{} and {}", "one"), "one and {}");
		assert.equal(logFormat("only fmt", "extra", 7), "only fmt extra 7");
	});
	it("stringifies objects and survives circular refs", () => {
		assert.equal(logFormat("data {}", { a: 1 }), 'data {"a":1}');
		const circ = {};
		circ.self = circ;
		assert.equal(logFormat("data {}", circ), 'data {"self":"[Circular]"}');
	});
});

describe("createLogger severity filter (Logging.cpp:80)", () => {
	it("suppresses everything above the configured threshold", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.WARNING);
		assert.equal(logger.debug("X", "hidden"), false);
		assert.equal(logger.combat("X", "hidden"), false);
		assert.equal(logger.message("X", "hidden"), false);
		assert.equal(lines.length, 0);
	});
	it("emits levels at or below the threshold", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.WARNING);
		assert.equal(logger.warning("Actor", "warming"), true);
		assert.equal(logger.error("Actor", "err"), true);
		assert.equal(logger.fatal("Actor", "dead"), true);
		assert.equal(lines.length, 3);
		assert.deepEqual(
			[...lines].reverse().map((e) => e.level),
			[LOG_LEVEL.FATAL, LOG_LEVEL.ERROR, LOG_LEVEL.WARNING],
		);
	});
	it("debug level reveals the chatty tiers", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
		logger.debug("Movable", "step");
		logger.combat("Actor", "hit");
		logger.message("Spell", "cast");
		assert.equal(lines.length, 3);
	});
	it("INTERNAL (-1) can never be suppressed (Logger.h:29)", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.FATAL);
		assert.equal(logger.log(LOG_LEVEL.INTERNAL, "Core", "internal detail"), true);
		assert.equal(lines.length, 1);
	});
	it("setLevel retunes at runtime like SetMainLogLevel", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.WARNING);
		logger.debug("X", "quiet");
		assert.equal(logger.setLevel("debug"), LOG_LEVEL.DEBUG);
		assert.equal(logger.getLevel(), LOG_LEVEL.DEBUG);
		logger.debug("X", "loud");
		assert.equal(lines.length, 1);
	});
});

describe("createLogger once() dedupe (port addition)", () => {
	it("emits a key once, silences repeats", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
		assert.equal(
			logger.once("opcode-177", LOG_LEVEL.WARNING, "EffectQueue", "opcode {} unported", 177),
			true,
		);
		assert.equal(
			logger.once("opcode-177", LOG_LEVEL.WARNING, "EffectQueue", "opcode {} unported", 177),
			false,
		);
		assert.equal(
			logger.once("opcode-200", LOG_LEVEL.WARNING, "EffectQueue", "opcode {} unported", 200),
			true,
		);
		assert.equal(lines.length, 2);
	});
	it("once() obeys the severity filter on first emit", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.WARNING);
		assert.equal(logger.once("dbg-key", LOG_LEVEL.DEBUG, "X", "chatty"), true);
		assert.equal(lines.length, 0); // consumed the key but filtered the line
		assert.equal(logger.once("dbg-key", LOG_LEVEL.DEBUG, "X", "chatty"), false);
	});
});

describe("log line rendering", () => {
	it("renders `HH:MM:SS.mmm level   [category:Owner] message`", () => {
		const { logger, texts } = captureLogger(LOG_LEVEL.DEBUG);
		logger.warning("Actor", "{} takes {} damage", "PC#21", 7);
		assert.match(
			texts()[0],
			/^\d{2}:\d{2}:\d{2}\.\d{3} warning {3}\[state:Actor\] PC#21 takes 7 damage$/,
		);
	});
});

describe("resource read logging (game-sources.js ResourceBytes)", () => {
	it("a miss logs at DEBUG; quiet levels suppress it", () => {
		const debug = captureLogger(LOG_LEVEL.DEBUG);
		const fs = new MemoryFilesystem().addFile("override/script.bcs", "OVERRIDE");
		const bytes = directoryBytes(fs, ["override"], debug.logger);
		assert.ok(bytes.getBytesSync("SCRIPT", extToType("bcs")));
		bytes.getBytesSync("NOPE", extToType("bcs"));
		assert.equal(debug.texts().length, 1);
		assert.match(debug.texts()[0], new RegExp(`miss NOPE:${extToType("bcs")}`));
		const quiet = captureLogger(LOG_LEVEL.WARNING);
		directoryBytes(fs, ["override"], quiet.logger).getBytesSync("NOPE", extToType("bcs"));
		assert.equal(quiet.texts().length, 0);
	});
});

describe("LogEvent shape (mechanics/runtime/logging.md)", () => {
	it("carries time, level, levelName, category, owner, message, data and text", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
		logger.event(
			LOG_LEVEL.COMBAT,
			"Attack",
			{ attacker: "PC1", roll: 17 },
			"{} rolled {}",
			"PC1",
			17,
		);
		assert.deepEqual(Object.keys(lines[0]).sort(), [
			"category",
			"data",
			"level",
			"levelName",
			"message",
			"owner",
			"text",
			"time",
		]);
		assert.equal(lines[0].time, 0);
		assert.equal(lines[0].level, LOG_LEVEL.COMBAT);
		assert.equal(lines[0].levelName, "combat");
		assert.equal(lines[0].category, "combat");
		assert.equal(lines[0].owner, "Attack");
		assert.equal(lines[0].message, "PC1 rolled 17");
		assert.deepEqual(lines[0].data, { attacker: "PC1", roll: 17 });
		assert.match(lines[0].text, /combat {3}\[combat:Attack\] PC1 rolled 17$/);
	});
	it("plain log() lines have no data key", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
		logger.message("Boot", "ready");
		assert.equal("data" in lines[0], false);
		assert.equal(lines[0].category, "boot");
	});
	it("an explicit data.category routes the line and is stripped from the payload", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
		logger.event(LOG_LEVEL.MESSAGE, "Map", { category: "travel", area: "AR0602" }, "loading");
		assert.equal(lines[0].category, "travel");
		assert.deepEqual(lines[0].data, { area: "AR0602" });
	});
	it("logAt takes GemRB string levels", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
		logger.logAt("WARNING", "ResourceManager", "Couldn't find 'X.BAM'.");
		logger.logAt("debug", "GameScript", "trace");
		assert.deepEqual(
			lines.map((e) => [e.levelName, e.category]),
			[
				["warning", "resource"],
				["debug", "script"],
			],
		);
	});
});

describe("categories", () => {
	it("are a fixed documented set", () => {
		assert.deepEqual(LOG_CATEGORIES, [
			"boot",
			"resource",
			"script",
			"loop",
			"state",
			"store",
			"steal",
			"combat",
			"dialog",
			"spell",
			"travel",
			"render",
			"audio",
			"gui",
			"other",
		]);
		for (const c of LOG_CATEGORIES) assert.equal(typeof LogCategory[c], "string");
		for (const c of Object.values(OWNER_CATEGORY)) assert.ok(LOG_CATEGORIES.includes(c), c);
	});
	it("derive from GemRB owners case-insensitively", () => {
		assert.equal(categoryOf("GameScript"), "script");
		assert.equal(categoryOf("EffectQueue"), "spell");
		assert.equal(categoryOf("2DAImporter"), "resource");
		assert.equal(categoryOf("DialogHandler"), "dialog");
		assert.equal(categoryOf("PickPockets"), "steal");
		assert.equal(categoryOf("Store"), "store");
		assert.equal(categoryOf("Variables"), "state");
		assert.equal(categoryOf("WorldMap"), "travel");
	});
	it("Actor at COMBAT is combat, otherwise state; unknown owners are other", () => {
		assert.equal(categoryOf("Actor", LOG_LEVEL.COMBAT), "combat");
		assert.equal(categoryOf("Actor", LOG_LEVEL.WARNING), "state");
		assert.equal(categoryOf("NoSuchOwner", LOG_LEVEL.WARNING), "other");
		assert.equal(categoryOf("NoSuchOwner", LOG_LEVEL.COMBAT), "combat");
	});
});

describe("live category filter", () => {
	it("a category override beats the global level both ways", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.WARNING);
		logger.enable("combat");
		logger.combat("Attack", "shown");
		logger.debug("Attack", "shown too");
		logger.message("Spell", "hidden (spell inherits warning)");
		logger.disable("resource");
		logger.error("ResourceManager", "hidden (resource off)");
		assert.deepEqual(
			lines.map((e) => e.message),
			["shown", "shown too"],
		);
	});
	it("inherit drops the override; isEnabled answers by category or owner", () => {
		const { logger } = captureLogger(LOG_LEVEL.WARNING);
		logger.setCategoryLevel("dialog", "debug");
		assert.equal(logger.isEnabled(LOG_LEVEL.DEBUG, "dialog"), true);
		assert.equal(logger.isEnabled(LOG_LEVEL.DEBUG, "DialogHandler"), true);
		logger.setCategoryLevel("dialog", "inherit");
		assert.equal(logger.isEnabled(LOG_LEVEL.DEBUG, "dialog"), false);
		assert.throws(() => logger.setCategoryLevel("nope", "debug"), /unknown log category/);
	});
	it("INTERNAL passes even a muted category", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.WARNING);
		logger.disable("boot");
		logger.log(LOG_LEVEL.INTERNAL, "Core", "always");
		assert.equal(lines.length, 1);
	});
	it("getConfig/setConfig round-trip (the localStorage form)", () => {
		const { logger } = captureLogger(LOG_LEVEL.WARNING);
		logger.setLevel("message");
		logger.disable("loop");
		logger.setCategoryLevel("combat", "debug");
		const cfg = logger.getConfig();
		assert.equal(cfg.level, "message");
		assert.deepEqual(cfg.categories, { loop: "off", combat: "debug" });
		const other = captureLogger(LOG_LEVEL.ERROR).logger;
		other.setConfig(JSON.parse(JSON.stringify(cfg)));
		assert.deepEqual(other.getConfig().categories, cfg.categories);
		assert.equal(other.getLevel(), LOG_LEVEL.MESSAGE);
	});
	it("a category at MESSAGE or chattier switches on its GemRB DebugMode bits", () => {
		const saved = getDebugModes();
		try {
			const { logger } = captureLogger(LOG_LEVEL.WARNING);
			logger.setCategoryLevel("script", "warning");
			assert.equal(inDebugMode(DebugMode.ACTIONS), false);
			logger.setCategoryLevel("script", "message");
			assert.equal(inDebugMode(DebugMode.ACTIONS), true);
			assert.equal(inDebugMode(DebugMode.CUTSCENE), true);
			assert.equal(inDebugMode(DebugMode.VARIABLES), false); // state category still at warning
			logger.enable("state");
			assert.equal(inDebugMode(DebugMode.VARIABLES), true);
			logger.disable("script");
			assert.equal(inDebugMode(DebugMode.ACTIONS), false);
		} finally {
			setDebugMode(saved, BitOp.SET);
		}
	});
	it("recent() keeps a bounded, filterable history; subscribe() sees every emitted line", () => {
		const seen = [];
		const logger = createLogger({ level: "debug", sink: () => {}, now: () => 0, history: 3 });
		const off = logger.subscribe((e) => seen.push(e.owner));
		for (const o of ["Attack", "Spell", "Attack", "Store"]) logger.message(o, "x");
		off();
		logger.message("Boot", "after unsubscribe");
		assert.deepEqual(seen, ["Attack", "Spell", "Attack", "Store"]);
		assert.deepEqual(
			logger.recent().map((e) => e.owner),
			["Attack", "Store", "Boot"],
		);
		assert.deepEqual(
			logger.recent({ category: "store" }).map((e) => e.owner),
			["Store"],
		);
	});
});

describe("GemRB Log() bridge (Logging.cpp:77 → LogWriter)", () => {
	it("global log()/logData() reach the routed createLogger with owner, level and data", () => {
		const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
		routeGemRBLog(logger);
		try {
			Log(LogLevel.ERROR, "Scriptable", "Spell {} not found, aborting cast!", "SPWI999");
			logData(LogLevel.COMBAT, "Attack", { roll: 3 }, "{}", "(Main) [Missed]");
		} finally {
			routeGemRBLog(createLogger({ level: "fatal", sink: () => {} }));
		}
		assert.deepEqual(
			lines.map((e) => [e.levelName, e.category, e.owner, e.message, e.data]),
			[
				["error", "spell", "Scriptable", "Spell SPWI999 not found, aborting cast!", undefined],
				["combat", "combat", "Attack", "(Main) [Missed]", { roll: 3 }],
			],
		);
	});
	it("logTo degrades to duck-typed test loggers", () => {
		const got = [];
		const quiet = { warning: (o, f, m) => got.push([o, f, m]) };
		logTo(quiet, LOG_LEVEL.WARNING, "Sound", "missing X.WAV", { ref: "X" });
		assert.deepEqual(got, [["Sound", "{}", "missing X.WAV"]]);
		assert.equal(logTo(null, LOG_LEVEL.WARNING, "Sound", "x"), false);
	});
});

it("payload history and sinks receive bounded snapshots of game graphs", () => {
	const { logger, lines } = captureLogger(LOG_LEVEL.DEBUG);
	class ActorGraph {}
	const actor = new ActorGraph();
	const payload = { category: "combat", actor, arrays: [Array(100_000).fill("a")] };
	actor.root = payload;
	payload.self = payload;
	Object.defineProperty(payload, "getter", {
		enumerable: true,
		get() {
			throw new Error("logging invoked a getter");
		},
	});
	logger.event(LOG_LEVEL.WARNING, "Actor", payload, "Snapshot");
	assert.equal(lines[0].category, "combat");
	assert.equal(lines[0].data.actor, "[ActorGraph]");
	assert.equal(lines[0].data.self, "[Circular]");
	assert.equal(lines[0].data.getter, "[Accessor]");
	assert.equal(lines[0].data.arrays[0].length, 17);
	assert.ok(lines[0].data !== payload);
	assert.ok(logger.recent()[0].data !== payload);
	assert.ok(logFormat("{}", "X".repeat(100_000)).length <= 1024);
});

it("once suppresses recent keys with a bounded cache", () => {
	const { logger } = captureLogger(LOG_LEVEL.WARNING);
	for (let i = 0; i < 5000; i++) logger.once(i, LOG_LEVEL.DEBUG, "Actor", "Filtered");
	assert.equal(logger._onceKeys.size, 4096);
	assert.equal(logger.once(4999, LOG_LEVEL.DEBUG, "Actor", "Newest"), false);
	assert.equal(logger.once(0, LOG_LEVEL.DEBUG, "Actor", "Oldest"), true);
});
