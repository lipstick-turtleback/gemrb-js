// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Logging/Loggers/Stdio.cpp core/Logging/Loggers/Stdio.h
// Purpose: Stdio implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Logging/Loggers/Stdio.h + Stdio.cpp
// (round 384, wave 8).
//
// A stream log writer: formats "[owner LEVEL]: message" and writes it to a
// sink, with optional ANSI color.
//
// Deviations: FILE* becomes an injected sink function (the engine imports no
// node:* / host APIs — platform-interface.md). The fmt::text_style ANSI
// styling is simplified to basic SGR codes (presentation); the plain
// (ANSIColor.None) format follows the upstream F_STRING layout. createStdio-
// LogWriter's NO_COLOR env probe and stdout dup are host bootstrap.

import { LogLevel, LogWriter } from "../Logger.js";

/** ANSIColor (Stdio.h:14–19). */
export const ANSIColor = Object.freeze({ None: 0, Basic: 1, True: 2, count: 3 });

// Stdio.cpp:90–97 — the level labels (MESSAGE is blank).
const LogLevelText = ["FATAL", "ERROR", "WARN", "", "COMBAT", "DEBUG"];

// Simplified per-level SGR foreground codes (presentation; Stdio.cpp:24–49).
const LevelColor = ["31;1", "31;1", "33;1", "37", "32;1", "34"];

/** StreamLogWriter (Stdio.h:21–35). */
export class StreamLogWriter extends LogWriter {
	constructor(level, sink, color = ANSIColor.None) {
		super(level);
		this.sink = sink; // FILE* → injected sink
		this.color = color;
	}

	/** WriteLogMessage (Stdio.cpp:77–112). */
	writeLogMessage(msg) {
		const lvlTxt = LogLevelText[msg.level] ?? "";
		// F_STRING "[{}{:/>{}}{}]: {}\n" — owner, level label, message.
		const label = lvlTxt ? ` ${lvlTxt}` : "";
		let line = `[${msg.owner}${label}]: ${msg.message}\n`;
		if (this.color !== ANSIColor.None) {
			const code = LevelColor[msg.level] ?? "37";
			line = `\x1b[${code}m${line}\x1b[0m`;
		}
		this.sink(line);
	}

	/** Flush (Stdio.cpp:27–30). */
	flush() {
		this.sink.flush?.();
	}
}

/** createStreamLogWriter (Stdio.cpp:115–121). */
export function createStreamLogWriter(sink, color = ANSIColor.None) {
	return sink ? new StreamLogWriter(LogLevel.DEBUG, sink, color) : null;
}

/** createStdioLogWriter (Stdio.cpp:135–156) — sink injected (host stdout). */
export function createStdioLogWriter(color = ANSIColor.None, sink = (s) => console.log(s)) {
	return createStreamLogWriter(sink, color);
}
