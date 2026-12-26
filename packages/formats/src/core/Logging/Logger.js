// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Logging/Logger.cpp core/Logging/Logger.h
// Purpose: Logger implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Logging/Logger.h + Logger.cpp
// (round 384, wave 8).
//
// The level-filtered logger: LogMessage records, LogWriter sinks, and the
// Logger that dispatches messages to its writers. FATAL messages are written
// immediately; everything else is queued and processed.
//
// Deviations: GemRB runs a background logging thread (mutex + condition
// variable); JS is single-threaded, so the queue is processed synchronously
// (the observable level-filtered dispatch is identical). LOG_FMT (fmt::
// text_style) becomes a plain style descriptor — terminal styling is
// presentation. This module is the single home of the logger law (the former
// @grb/core copy was deleted with that package, AGENTS.md rule 4).

import { diagnosticSnapshot } from "../Strings/Format.js";

/** LogLevel (Logger.h:31–40) — higher = chattier; INTERNAL cannot be suppressed. */
export const LogLevel = Object.freeze({
	INTERNAL: -1,
	FATAL: 0,
	ERROR: 1,
	WARNING: 2,
	MESSAGE: 3,
	COMBAT: 4,
	DEBUG: 5,
	count: 6,
});

/** Logger::LogMessage (Logger.h:55–63). `data` is a port addition: an
 * optional structured payload (JSON-friendly) riding beside the formatted
 * message for the host's filterable console (mechanics/runtime/logging.md). */
export class LogMessage {
	constructor(level = LogLevel.DEBUG, owner = "", message = "", format = null, data = undefined) {
		this.level = level;
		this.owner = owner;
		this.message = message;
		this.format = format;
		if (data !== undefined) this.data = diagnosticSnapshot(data);
	}
}

/** Logger::LogWriter (Logger.h:63–77) — a level-filtered sink. */
export class LogWriter {
	constructor(level) {
		this.level = level; // Logger.h:61
	}

	/** WriteLogMessage (Logger.h:71) — concrete writers override this. */
	writeLogMessage(_msg) {
		throw new Error("LogWriter.writeLogMessage is abstract — a concrete writer must override it");
	}

	/** The (level, owner, message, fmt) overload (Logger.h:67–70). */
	writeLog(level, owner, message, format) {
		this.writeLogMessage(new LogMessage(level, owner, message, format));
	}

	/** Flush (Logger.h:72) — default no-op. */
	flush() {}
}

/** Logger (Logger.h:44–101). */
export class Logger {
	// LevelFormat (Logger.cpp:11–18) — per-level terminal style (presentation).
	static LevelFormat = [
		{ fg: "red", bold: true }, // FATAL
		{ fg: "red", bold: true }, // ERROR
		{ fg: "yellow", bold: true }, // WARNING
		{ fg: "white", bold: false }, // MESSAGE
		{ fg: "green", bold: true }, // COMBAT
		{ fg: "blue", bold: false }, // DEBUG
	];
	static MSG_STYLE = { fg: "ghost_white", bold: false }; // Logger.cpp:20

	constructor(writers = []) {
		this.writers = [...writers]; // Logger.h:88
		this.messageQueue = []; // Logger.h:86
	}

	/** AddLogWriter (Logger.cpp:46–54). */
	addLogWriter(writer) {
		this.writers.push(writer);
	}

	/**
	 * Port addition (rule 21, r1740): drop a writer. Upstream never unloads a plugin, so
	 * Logger.h:88's writer vector only ever grows; the in-process reboot harness registers
	 * the GemRB.log writer once per boot (Logging.cpp:98–118) and must release the previous
	 * one, or every boot's buffered sink stays reachable for the life of the process.
	 */
	removeLogWriter(writer) {
		const index = this.writers.indexOf(writer);
		if (index === -1) return false;
		this.writers.splice(index, 1);
		return true;
	}

	/** LogMsg (Logger.cpp:76–94) — FATAL now, else queue + process. */
	logMsg(levelOrMsg, owner, message, format) {
		const msg =
			levelOrMsg instanceof LogMessage
				? levelOrMsg
				: new LogMessage(levelOrMsg, owner, message, format);
		if (msg.level === LogLevel.FATAL) {
			// Logger.cpp:73–79 — fatal errors must happen now!
			for (const writer of this.writers) {
				writer.writeLogMessage(msg);
				writer.flush();
			}
		} else {
			this.messageQueue.push(msg);
			this.processMessages(); // synchronous collapse of the logging thread
		}
	}

	/** ProcessMessages (Logger.cpp:57–69) — dispatch the queue, then flush. */
	processMessages() {
		while (this.messageQueue.length > 0) {
			const msg = this.messageQueue.shift();
			for (const writer of this.writers) writer.writeLogMessage(msg);
		}
		for (const writer of this.writers) writer.flush();
	}

	/** Flush (Logger.cpp:92–98). */
	flush() {
		for (const writer of this.writers) writer.flush();
	}
}
