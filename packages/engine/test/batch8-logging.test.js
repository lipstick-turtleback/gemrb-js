// Batch 8 breadth-first Logging structural counterpart (round 384): Logger
// (LogLevel/LogMessage/LogWriter/Logger), the global Logging API, and the
// Stdio stream writer. Pins level-filtered dispatch, FATAL handling, "{}"
// formatting, the main/console level gates, and the stream format. The
// background thread collapses to synchronous processing; FILE* is a sink.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import {
	ANSIColor,
	addLogWriter,
	createStreamLogWriter,
	error,
	flushLogs,
	Logger,
	LogLevel,
	LogMessage,
	LogWriter,
	log,
	logMsg,
	StreamLogWriter,
	setConsoleSink,
	setConsoleWindowLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/index.js";

class CapturingWriter extends LogWriter {
	constructor(level = LogLevel.DEBUG) {
		super(level);
		this.messages = [];
		this.flushes = 0;
	}
	writeLogMessage(msg) {
		this.messages.push(msg);
	}
	flush() {
		this.flushes++;
	}
}

// The Logging API holds module-global state; reset it before each test.
beforeEach(() => {
	toggleLogging(false, true);
	setMainLogLevel(LogLevel.FATAL);
	setConsoleWindowLogLevel(LogLevel.FATAL);
	setConsoleSink(null);
});

// ── Logger (Logger.h + .cpp) ────────────────────────────────────────────────

test("LogLevel enum ordering (Logger.h:31–40)", () => {
	assert.equal(LogLevel.INTERNAL, -1);
	assert.equal(LogLevel.FATAL, 0);
	assert.equal(LogLevel.ERROR, 1);
	assert.equal(LogLevel.WARNING, 2);
	assert.equal(LogLevel.MESSAGE, 3);
	assert.equal(LogLevel.COMBAT, 4);
	assert.equal(LogLevel.DEBUG, 5);
});

test("LogWriter is abstract; writeLog builds a LogMessage; flush no-op (Logger.h:59–73)", () => {
	const w = new LogWriter(LogLevel.DEBUG);
	assert.throws(() => w.writeLogMessage(new LogMessage()), /abstract/);
	assert.equal(w.flush(), undefined);
	const c = new CapturingWriter();
	c.writeLog(LogLevel.WARNING, "O", "m");
	assert.equal(c.messages[0].level, LogLevel.WARNING);
	assert.equal(c.messages[0].owner, "O");
});

test("Logger dispatches to writers and flushes (Logger.cpp:48–84)", () => {
	const w = new CapturingWriter();
	const logger = new Logger([w]);
	logger.logMsg(LogLevel.MESSAGE, "Actor", "hello");
	assert.equal(w.messages.length, 1);
	assert.equal(w.messages[0].message, "hello");
	assert.ok(w.flushes >= 1);
});

test("Logger FATAL writes and flushes immediately (Logger.cpp:73–79)", () => {
	const w = new CapturingWriter();
	const logger = new Logger();
	logger.addLogWriter(w);
	logger.logMsg(new LogMessage(LogLevel.FATAL, "O", "boom"));
	assert.equal(w.messages.length, 1);
	assert.equal(w.flushes, 1);
});

// ── Logging API (Logging.h + .cpp) ──────────────────────────────────────────

test("log formats {} placeholders and dispatches when enabled (Logging.h:30–36)", () => {
	const w = new CapturingWriter();
	toggleLogging(true);
	addLogWriter(w);
	setMainLogLevel(LogLevel.MESSAGE); // MESSAGE(3) >= LL(3) passes
	log(LogLevel.MESSAGE, "Vars", "{} = {}", "key", 42);
	assert.equal(w.messages[0].message, "key = 42");
	assert.equal(w.messages[0].owner, "Vars");
});

test("main log level gate is msg.level >= LL (Logging.cpp:80)", () => {
	const w = new CapturingWriter();
	toggleLogging(true);
	addLogWriter(w);
	// Upstream keeps the (quirky) >= gate: a higher LL filters out the
	// lower-numbered (more severe) levels. See decisions.md round 384 contest.
	setMainLogLevel(LogLevel.MESSAGE); // 3
	log(LogLevel.ERROR, "O", "filtered"); // 1 >= 3 → false
	assert.equal(w.messages.length, 0, "ERROR < LL filtered by the >= gate");
	log(LogLevel.DEBUG, "O", "shown"); // 5 >= 3 → true
	assert.equal(w.messages.length, 1);
});

test("toggleLogging disables dispatch (Logging.cpp:28–36)", () => {
	const w = new CapturingWriter();
	toggleLogging(true);
	addLogWriter(w);
	setMainLogLevel(LogLevel.FATAL); // ERROR(1) >= 0 would pass if enabled
	toggleLogging(false);
	log(LogLevel.ERROR, "O", "x");
	assert.equal(w.messages.length, 0);
});

test("console sink is gated by the console-window level (Logging.cpp:40)", () => {
	const seen = [];
	setConsoleSink((msg) => seen.push(msg));
	setConsoleWindowLogLevel(LogLevel.DEBUG);
	// Logging.cpp:58–69 — the setter itself announces the toggle through that same sink
	// (r1683 W10-SVC-12; the port only assigned the level before).
	assert.equal(seen.length, 1);
	assert.equal(seen[0].level, LogLevel.INTERNAL);
	assert.equal(seen[0].message, "MessageWindow logging active.");
	logMsg(new LogMessage(LogLevel.MESSAGE, "O", "hi"));
	assert.equal(seen.length, 2);
	const before = seen.length;
	setConsoleWindowLogLevel(LogLevel.FATAL);
	assert.equal(seen.length, before + 1, "the new level is announced too");
	logMsg(new LogMessage(LogLevel.MESSAGE, "O", "filtered"));
	assert.equal(seen.length, before + 1, "MESSAGE > CWLL(FATAL) filtered");
	setConsoleSink(null);
	setConsoleWindowLogLevel(LogLevel.DEBUG);
});

test("error logs FATAL then throws (Logging.h:38–43)", () => {
	const w = new CapturingWriter();
	toggleLogging(true);
	addLogWriter(w);
	assert.throws(() => error("Core", "bad {}", "thing"), /bad thing/);
	assert.equal(w.messages[0].level, LogLevel.FATAL);
});

test("flushLogs flushes the active logger (Logging.cpp:93–96)", () => {
	const w = new CapturingWriter();
	toggleLogging(true);
	addLogWriter(w);
	flushLogs();
	assert.ok(w.flushes >= 1);
});

// ── Stdio (Stdio.h + .cpp) ──────────────────────────────────────────────────

test("StreamLogWriter formats [owner LEVEL]: message (Stdio.cpp:88–124)", () => {
	const lines = [];
	const w = new StreamLogWriter(LogLevel.DEBUG, (s) => lines.push(s));
	w.writeLogMessage(new LogMessage(LogLevel.ERROR, "Actor", "ouch"));
	assert.equal(lines[0], "[Actor ERROR]: ouch\n");
	w.writeLogMessage(new LogMessage(LogLevel.MESSAGE, "Actor", "hi"));
	assert.equal(lines[1], "[Actor]: hi\n", "MESSAGE has no label");
});

test("StreamLogWriter wraps ANSI color when enabled (Stdio.cpp:100–118)", () => {
	const lines = [];
	const w = new StreamLogWriter(LogLevel.DEBUG, (s) => lines.push(s), ANSIColor.Basic);
	w.writeLogMessage(new LogMessage(LogLevel.ERROR, "O", "x"));
	assert.ok(lines[0].startsWith("\x1b["), "ANSI escape present");
	assert.ok(lines[0].endsWith("\x1b[0m"), "reset suffix");
});

test("createStreamLogWriter returns null without a sink (Stdio.cpp:126–133)", () => {
	assert.equal(createStreamLogWriter(null), null);
	assert.ok(createStreamLogWriter(() => {}) instanceof StreamLogWriter);
	assert.equal(ANSIColor.None, 0);
	assert.equal(ANSIColor.True, 2);
});
