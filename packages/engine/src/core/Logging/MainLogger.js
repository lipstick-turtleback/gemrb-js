// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Logging/Logging.cpp core/Logging/Logger.h core/Logging/Logging.h
// Purpose: Filterable main logger (createLogger/mainLogger) — behavioral logging port.
// Readiness: 100% (ported)
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): moved from @grb/core logging.js into engine Logging.
// Host-facing diagnostic logger seam (createLogger/mainLogger), injected into the
// engine via the logger param. Reuses the faithful LogLevel enum (Logger.js). Its
// threshold is normalized for sane console diagnostics (show level <= set level),
// distinct from the engine-internal faithful Logging.js logMsg (msg.level >= LL,
// Logging.cpp:80). The two share LogLevel; this is the host adapter, not a second
// engine logging law. Original note: convenience mainLogger facade (LogLevel threshold,
// fmt-style Log Logging.h:31); the structural Logger/LogWriter classes live in
// core/Logging/Logger.js + Logging.js. Self-contained (no imports).

/**
 * Filterable debug logger — behavioral port of GemRB's logging subsystem
 * (core/Logging/Logging.h, core/Logging/Logger.h, core/Logging/Logging.cpp).
 *
 * Parity anchors:
 * - LogLevel enum + ordering:               Logger.h:27–36
 *   INTERNAL(-1) FATAL(0) ERROR(1) WARNING(2) MESSAGE(3) COMBAT(4) DEBUG(5)
 *   — higher = more chatty; a writer shows a message when
 *   `msg.level >= itsLevel` (Logging.cpp:80). INTERNAL (-1) is special and
 *   can never be suppressed (Logger.h:29).
 * - Log(level, owner, "{}", args...) fmt-style formatting: Logging.h:31–36
 *   (fmt::format with `{}` placeholders).
 * - SetMainLogLevel: Logging.h:24 (the GemRB.cfg `LogLevel=` knob).
 * - Message "owner" tag: every GemRB Log() call names its subsystem
 *   (e.g. Actor.cpp:4604 `Log(COMBAT, "Actor", "{} {} damage taken.")`).
 *
 * Port-specific additions (documented, not GemRB behavior):
 * - `logger.once(key, …)` — dedupes the "documented deviation" warnings the
 *   sim emits per-subsystem so a verbose run doesn't repeat them.
 * - sink injection + `GRB_LOG_LEVEL` env / `?grbLog=` URL param bootstrap.
 */

import { LogLevel } from "./Logger.js";

/** GemRB LogLevel — Logger.h:27–36 (reused from the faithful Logger port). */
export const LOG_LEVEL = LogLevel;

const LEVEL_NAMES = Object.keys(LOG_LEVEL).filter((k) => k !== "count");
const NAME_BY_LEVEL = new Map(LEVEL_NAMES.map((n) => [LOG_LEVEL[n], n.toLowerCase()]));

/**
 * Parse a level from names ("debug", "warning", …) or numbers, like GemRB's
 * cfg `LogLevel=`. Unknown input → fallback (WARNING keeps consoles clean).
 */
export function parseLogLevel(input, fallback = LOG_LEVEL.WARNING) {
	if (input === undefined || input === null || input === "") return fallback;
	if (typeof input === "number" && Number.isFinite(input)) return Math.trunc(input);
	if (typeof input === "string") {
		const num = Number(input);
		if (Number.isFinite(num) && input.trim() !== "") return Math.trunc(num);
		const name = input.trim().toLowerCase();
		return (
			LEVEL_NAMES.reduce(
				(found, n) => (n.toLowerCase() === name ? LOG_LEVEL[n] : found),
				undefined,
			) ?? fallback
		);
	}
	return fallback;
}

/** fmt::format-lite: replace `{}` placeholders in order; extra args get
 * appended so a miscounted format string still says something useful
 * (GemRB would assert in debug builds; we degrade visibly instead). */
export function logFormat(fmt, ...args) {
	let i = 0;
	let text = String(fmt).replace(/\{\}/g, () => {
		if (i >= args.length) return "{}";
		const v = args[i++];
		return typeof v === "object" && v !== null ? safeStringify(v) : String(v);
	});
	if (i < args.length)
		text +=
			" " +
			args
				.slice(i)
				.map((v) => (typeof v === "object" && v !== null ? safeStringify(v) : String(v)))
				.join(" ");
	return text;
}

function safeStringify(v) {
	try {
		return JSON.stringify(v);
	} catch {
		return "[unserializable]";
	}
}

/** Default sink: warnings and worse to stderr (console.error), gameplay and
 * debug chatter to stdout. GemRB's ConsoleWriter prints level color + owner;
 * we print `HH:MM:SS.mmm LEVEL   [Owner] message`. */
function consoleSink(entry) {
	const out =
		entry.level <= LOG_LEVEL.ERROR
			? console.error
			: entry.level === LOG_LEVEL.WARNING
				? console.warn
				: console.log;
	out.call(console, entry.text);
}

function timestamp(now) {
	const d = new Date(now);
	const p = (n, w = 2) => String(n).padStart(w, "0");
	return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

/**
 * @param {{ level?: number|string, sink?: (entry: {level:number, owner:string, text:string}) => void, env?: object, now?: () => number }} [opts]
 */
export function createLogger({ level, sink = consoleSink, env, now = Date.now } = {}) {
	const envValue = (env ?? globalThis.process?.env)?.GRB_LOG_LEVEL;
	const logger = {
		_level: parseLogLevel(level ?? envValue),
		sink,
		_onceKeys: new Set(),

		getLevel() {
			return logger._level;
		},
		/** Logging.h:24 SetMainLogLevel — accepts names or numbers at runtime. */
		setLevel(next) {
			logger._level = parseLogLevel(next);
			return logger._level;
		},

		/** Logging.h:31 Log(level, owner, format, args...) */
		log(level, owner, fmt, ...args) {
			// Logging.cpp:80 threshold; INTERNAL is never suppressed (Logger.h:29).
			if (level !== LOG_LEVEL.INTERNAL && level > logger._level) return false;
			const text = `${timestamp(now())} ${NAME_BY_LEVEL.get(level) ?? level}   [${owner}] ${logFormat(fmt, ...args)}`;
			logger.sink({ level, owner, text });
			return true;
		},
		fatal: (owner, fmt, ...args) => logger.log(LOG_LEVEL.FATAL, owner, fmt, ...args),
		error: (owner, fmt, ...args) => logger.log(LOG_LEVEL.ERROR, owner, fmt, ...args),
		warning: (owner, fmt, ...args) => logger.log(LOG_LEVEL.WARNING, owner, fmt, ...args),
		message: (owner, fmt, ...args) => logger.log(LOG_LEVEL.MESSAGE, owner, fmt, ...args),
		combat: (owner, fmt, ...args) => logger.log(LOG_LEVEL.COMBAT, owner, fmt, ...args),
		debug: (owner, fmt, ...args) => logger.log(LOG_LEVEL.DEBUG, owner, fmt, ...args),

		/** Port addition: emit this message at most once per key per logger —
		 * used for "documented deviation" warnings (unported opcodes etc.) so
		 * verbose mode repeats real events but not the same notice. Returns
		 * whether the key was newly consumed (the line itself may still be
		 * filtered by the severity threshold). */
		once(key, level, owner, fmt, ...args) {
			if (logger._onceKeys.has(key)) return false;
			logger._onceKeys.add(key);
			logger.log(level, owner, fmt, ...args);
			return true;
		},
	};
	return logger;
}

export const mainLogger = createLogger();
