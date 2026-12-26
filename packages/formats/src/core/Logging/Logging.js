// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Logging/Logging.cpp core/Logging/Logging.h
// Purpose: Logging implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Logging/Logging.h + Logging.cpp
// (round 384, wave 8).
//
// The global logging API: a main log level (LL) gates the file/console
// writers, a console-window level (CWLL) gates the GUI message window. Log()
// formats "{}" placeholders and dispatches; error() logs FATAL then aborts.
//
// Deviations: ConsoleWinLogMsg writes to a GUI TextArea upstream — here it is
// an injected console sink (setConsoleSink), the host seam. The static
// atomics zero-initialize to FATAL(0) upstream, so LL/CWLL default to FATAL
// (which passes every level >= 0). error() calls exit(1) upstream; JS throws
// (the host decides how to abort). addGemRBLog's fopen is the host filesystem
// seam (openWrite); its path join is the injected VFS PathJoin.

import { safeStringify } from "../Strings/Format.js";
import { Logger, LogLevel, LogMessage } from "./Logger.js";
import { createStreamLogWriter } from "./Loggers/Stdio.js";

let CWLL = LogLevel.FATAL; // Logging.cpp:21 — console-window level
let LL = LogLevel.FATAL; // Logging.cpp:22 — main level
let writers = []; // Logging.cpp:23
let logger = null; // Logging.cpp:24
let consoleSink = null; // host seam for ConsoleWinLogMsg

/** The runtime-log level words the script link modules use (Actions.cpp/Triggers.cpp). */
const RUNTIME_LOG_LEVEL = {
	error: LogLevel.ERROR,
	warning: LogLevel.WARNING,
	message: LogLevel.MESSAGE,
	debug: LogLevel.DEBUG,
};

/** fmt-style "{}" formatting (Logging.h:31–36). */
/**
 * A `{}` object argument. Upstream's fmt prints a type through its own `fmt::formatter`
 * (e.g. Point, Region.h:236–262); the port's equivalent is a class's own `toString`.
 * Anything without one keeps the bounded diagnostic snapshot.
 */
function formatObject(value) {
	if (
		!Array.isArray(value) &&
		typeof value.toString === "function" &&
		value.toString !== Object.prototype.toString
	) {
		try {
			return String(value.toString());
		} catch (err) {
			// rule 12: exempt — this IS the logger; the failure is reported inside the line being written
			return `[toString threw: ${err?.message ?? err}]`;
		}
	}
	return safeStringify(value);
}

function formatMessage(message, args) {
	let i = 0;
	return String(message)
		.slice(0, 8192)
		.replace(/\{\}/g, () => {
			if (i >= args.length || i >= 64) return "";
			const value = args[i++];
			return (value && typeof value === "object" ? formatObject(value) : String(value)).slice(
				0,
				1024,
			);
		})
		.slice(0, 8192);
}

/** ToggleLogging (Logging.cpp:28–36). */
export function toggleLogging(enable, clear = false) {
	if (enable && logger === null) {
		logger = new Logger(writers);
	} else if (!enable) {
		logger = null;
		if (clear) writers = [];
	}
}

/** SetMainLogLevel (Logging.cpp:71–75). */
export function setMainLogLevel(level) {
	LL = level;
}

/** SetConsoleWindowLogLevel (Logging.cpp:58–69) — `assert(level <= DEBUG)`, then an
 * INTERNAL "MessageWindow logging active/disabled." line through the console sink, then
 * the assignment. The assert becomes a logged ERROR (a release build's assert is inert and
 * the logger must not throw), and the two messages go out in the same order so a host's
 * console shows the toggle. r1683 W10-SVC-12: only the assignment was ported. */
export function setConsoleWindowLogLevel(level) {
	if (!(level <= LogLevel.DEBUG)) {
		// logMsg, not Log: this module IS the logger (rule 12 keeps the refusal visible)
		logMsg(
			new LogMessage(
				LogLevel.ERROR,
				"Logging",
				`SetConsoleWindowLogLevel: level ${level} is above DEBUG, which upstream asserts against`,
			),
		);
		return;
	}
	if (level === LogLevel.INTERNAL) {
		consoleWinLogMsg(
			new LogMessage(LogLevel.INTERNAL, "Logger", "MessageWindow logging disabled."),
		);
	} else {
		consoleWinLogMsg(new LogMessage(LogLevel.INTERNAL, "Logger", "MessageWindow logging active."));
	}
	CWLL = level;
}

/** Host seam: the GUI console-window sink (ConsoleWinLogMsg, Logging.cpp:38–56). */
export function setConsoleSink(fn) {
	consoleSink = fn;
}

function consoleWinLogMsg(msg) {
	if (msg.level > CWLL || msg.level < LogLevel.INTERNAL) return; // Logging.cpp:40
	consoleSink?.(msg);
}

/** LogMsg (Logging.cpp:77–83). The main gate is `msg.level >= LL`, kept
 * verbatim — note it is the OPPOSITE direction of the console-window gate
 * (`msg.level <= CWLL`, :40) in the same file; @grb/core's behavioral port
 * normalized both to <=. See decisions.md round 384 for the contest. */
export function logMsg(msg) {
	consoleWinLogMsg(msg);
	if (logger && msg.level >= LL) logger.logMsg(msg);
}

/** AddLogWriter (Logging.cpp:85–91). */
export function addLogWriter(writer) {
	writers.push(writer);
	if (logger) logger.addLogWriter(writer);
}

/**
 * Port addition (rule 21, r1740): undo AddLogWriter. Upstream has no removal because a plugin
 * is never unloaded; the reboot harness re-runs the file-logger initializer per boot and must
 * let go of the previous writer (see Logger.removeLogWriter).
 */
export function removeLogWriter(writer) {
	const index = writers.indexOf(writer);
	if (index !== -1) writers.splice(index, 1);
	if (logger) logger.removeLogWriter(writer);
	return index !== -1;
}

/**
 * addGemRBLog (Logging.cpp:98–118) — the `tmp/file logger` plugin initializer, which always
 * attaches a file writer at plugin load: `<GamePath>/GemRB.log`, falling back to
 * `<CachePath>/GemRB.log`, else `Log(WARNING, "Logger", "Could not create a log file, skipping!")`.
 *
 * DEVIATION (platform boundary, rule 14): `fopen(path, "wb")` is the injected `openWrite`
 * seam — it returns a sink (`sink(chunk)` with an optional `sink.flush()`) or null when the
 * file cannot be created, exactly like a null FILE*. The writer itself is upstream's
 * `createStreamLogWriter(file)`: ANSIColor::None, so the file carries no escape codes.
 * `pathJoin` is VFS PathJoin, injected to keep this module out of the VFS import cycle.
 *
 * @returns {object|null} the attached StreamLogWriter, or null when neither path opened.
 */
export function addGemRBLog({ gamePath = "", cachePath = "", pathJoin, openWrite } = {}) {
	if (typeof pathJoin !== "function" || typeof openWrite !== "function") {
		// The two host seams upstream got from the platform (VFS in core, fopen in libc).
		log(LogLevel.WARNING, "Logger", "Could not create a log file, skipping!");
		return null;
	}
	// Logging.cpp:100–101 — PathJoin<false>(GamePath, "GemRB.log"), fopen "wb".
	let sink = openWrite(pathJoin(gamePath, "GemRB.log"));
	if (!sink) {
		// Logging.cpp:106–107 — the CachePath fallback.
		sink = openWrite(pathJoin(cachePath, "GemRB.log"));
		if (!sink) {
			// Logging.cpp:112
			log(LogLevel.WARNING, "Logger", "Could not create a log file, skipping!");
			return null;
		}
	}
	const writer = createStreamLogWriter(sink);
	addLogWriter(writer);
	return writer;
}

/** FlushLogs (Logging.cpp:93–96). */
export function flushLogs() {
	if (logger) logger.flush();
}

/** Log (Logging.h:30–36). */
export function log(level, owner, message, ...args) {
	logMsg(new LogMessage(level, owner, formatMessage(message, args), Logger.MSG_STYLE));
}

/**
 * Log with a structured payload (port addition, mechanics/runtime/logging.md): the same
 * Log() dispatch, plus `data` on the LogMessage for the host console. Call
 * sites keep GemRB's level/owner/fmt; `data` carries names/ids, never live objects.
 */
export function logData(level, owner, data, message, ...args) {
	logMsg(new LogMessage(level, owner, formatMessage(message, args), Logger.MSG_STYLE, data));
}

/**
 * Port addition (rule 12): the `runtime.log` writer the script link modules fall back to.
 * Upstream's action/trigger sources call the global `Log(WARNING, "GameScript", …)`
 * directly; the port routes them through a runtime seam so a caller can attribute the
 * line to its own script. 83 `runtime.log?.()` failure reports used to vanish silently
 * when a caller supplied none (w9-GAMESCRIPT-3), so the fallback is this real writer.
 * @param {string} level "error" | "warning" | "message" | "debug"
 * @param {string} message
 * @param {string} [owner]
 */
export function defaultRuntimeLog(level, message, owner = "GameScript") {
	log(RUNTIME_LOG_LEVEL[level] ?? LogLevel.MESSAGE, owner, message);
}

/** error (Logging.h:38–43) — FATAL then abort (upstream exit(1); JS throws). */
export function error(owner, format, ...args) {
	log(LogLevel.FATAL, owner, format, ...args);
	throw new Error(`${owner}: ${formatMessage(format, args)}`);
}

/** Test/host access to the current main level. */
export function getMainLogLevel() {
	return LL;
}
