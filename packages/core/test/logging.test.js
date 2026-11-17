// Tests for the filterable debug logger (engine/src/core/Logging/MainLogger.js) — GemRB
// parity: severity threshold (Logging.cpp:80), INTERNAL never suppressed
// (Logger.h:29), fmt-style `{}` interpolation (Logging.h:31–36), cfg-style
// level parsing (Logging.h:24) and the port-local once() dedupe.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	createLogger,
	LOG_LEVEL,
	logFormat,
	parseLogLevel,
} from "../../engine/src/core/Logging/MainLogger.js";
import { DirectorySource } from "../../engine/src/core/Resources/directory-source.js";
import { MemoryFilesystem } from "../../engine/src/core/Resources/memory-fs.js";
import { extToType } from "../../engine/src/core/Resources/resource-types.js";
import { ResourceScheduler } from "../../engine/src/core/Resources/scheduler.js";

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
		assert.equal(logFormat("data {}", circ), "data [unserializable]");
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
	it("renders `HH:MM:SS.mmm level   [Owner] message`", () => {
		const { logger, texts } = captureLogger(LOG_LEVEL.DEBUG);
		logger.warning("Actor", "{} takes {} damage", "PC#21", 7);
		assert.match(
			texts()[0],
			/^\d{2}:\d{2}:\d{2}\.\d{3} warning {3}\[Actor\] PC#21 takes 7 damage$/,
		);
	});
});

describe("ResourceScheduler flight recorder (scheduler.js)", () => {
	/** @param {ReturnType<typeof createLogger>} logger */
	function schedWith(logger, fs = new MemoryFilesystem()) {
		const scheduler = new ResourceScheduler({ logger });
		scheduler.addSource(new DirectorySource("Override", fs, "override"));
		return scheduler;
	}

	it("logs source hit, cache hit and miss at DEBUG", async () => {
		const { logger, texts } = captureLogger(LOG_LEVEL.DEBUG);
		const fs = new MemoryFilesystem().addFile("override/script.bcs", "OVERRIDE");
		const scheduler = schedWith(logger, fs);
		await scheduler.getBytes("SCRIPT", extToType("bcs"));
		await scheduler.getBytes("SCRIPT", extToType("bcs"));
		await scheduler.getBytes("NOPE", extToType("bcs"));
		const t = texts();
		assert.equal(t.length, 3);
		assert.match(t[0], new RegExp(`hit SCRIPT:${extToType("bcs")} from Override \\(8 B\\)`));
		assert.match(t[1], new RegExp(`cache hit SCRIPT:${extToType("bcs")} \\(8 B\\)`));
		assert.match(t[2], new RegExp(`miss NOPE:${extToType("bcs")} \\(1 source checked\\)`));
	});

	it("logMiss:false drops the miss line only", async () => {
		const { logger, texts } = captureLogger(LOG_LEVEL.DEBUG);
		const scheduler = schedWith(logger);
		await scheduler.getBytes("NOPE", extToType("bcs"), { logMiss: false });
		assert.equal(texts().length, 0);
		await scheduler.getBytes("NOPE", extToType("bcs"));
		assert.equal(texts().length, 1);
	});

	it("quiet levels suppress per-lookup chatter entirely", async () => {
		const { logger, texts } = captureLogger(LOG_LEVEL.WARNING);
		const fs = new MemoryFilesystem().addFile("override/script.bcs", "OVERRIDE");
		const scheduler = schedWith(logger, fs);
		await scheduler.getBytes("SCRIPT", extToType("bcs"));
		await scheduler.getBytes("SCRIPT", extToType("bcs"));
		await scheduler.getBytes("NOPE", extToType("bcs"));
		assert.equal(texts().length, 0);
	});

	it("a source that claims then returns nothing warns once", async () => {
		const { logger, texts } = captureLogger(LOG_LEVEL.WARNING);
		const scheduler = new ResourceScheduler({ logger });
		scheduler.addSource({
			description: "broken-archive",
			has: () => true,
			getBytes: async () => null,
		});
		await scheduler.getBytes("SOMETHING", extToType("bcs"));
		await scheduler.getBytes("SOMETHING", extToType("bcs"));
		const t = texts();
		assert.equal(t.length, 1, "broken claims report once, not per lookup");
		assert.match(t[0], /SOMETHING:\d+ claimed by broken-archive but returned no bytes/);
	});
});
