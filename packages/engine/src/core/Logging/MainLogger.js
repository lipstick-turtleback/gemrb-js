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
 * - the LogEvent shape + fixed LogCategory set + per-category live filter
 *   (docs/engine/mechanics/runtime/logging.md). GemRB filters by LogLevel per writer and
 *   gates verbose traces with DebugMode bits (Debug.h:14); it has no category
 *   axis. The category is DERIVED from GemRB's Log() owner (OWNER_CATEGORY) so
 *   engine call sites keep the upstream `Log(LEVEL, "Owner", fmt)` form
 *   unchanged; only this host-facing adapter groups owners for filtering.
 */

import { DebugMode, getDebugModes, setDebugMode } from "../Debug.js";
import { BitOp } from "../globals.js";
import { diagnosticSnapshot, fmtArity, fmtFormat, safeStringify } from "../Strings/Format.js";
import { LogLevel, LogWriter } from "./Logger.js";
import { addLogWriter, toggleLogging } from "./Logging.js";

/** GemRB LogLevel — Logger.h:27–36 (reused from the faithful Logger port). */
export const LOG_LEVEL = LogLevel;
const MAX_LOG_TEXT = 8192;
const MAX_LOG_HISTORY = 5000;
const MAX_ONCE_KEYS = 4096;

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

/** fmt::format-lite: the canonical placeholder engine lives in
 * core/Strings/Format.js (rule 4, r1693); this wrapper keeps the logger's
 * additive contract — extra arguments are appended, never dropped, so a
 * miscounted format string still says something useful (GemRB would assert in
 * debug builds; we degrade visibly instead). */
export function logFormat(fmt, ...args) {
	const format = String(fmt).slice(0, MAX_LOG_TEXT);
	const values = args
		.slice(0, 64)
		.map((value) => (typeof value === "string" ? value.slice(0, 1024) : value));
	const used = fmtArity(format);
	const text = fmtFormat(format, ...values);
	if (used >= values.length || text.length >= MAX_LOG_TEXT) return text.slice(0, MAX_LOG_TEXT);
	return (
		text +
		" " +
		values
			.slice(used)
			.map((v) => (typeof v === "object" && v !== null ? safeStringify(v) : String(v)))
			.join(" ")
	).slice(0, MAX_LOG_TEXT);
}

/**
 * The fixed event categories (port addition, see mechanics/runtime/logging.md). Every log
 * line belongs to exactly one; the category is derived from the GemRB owner.
 * @type {Readonly<Record<string, string>>}
 */
export const LogCategory = Object.freeze({
	boot: "engine start-up, config, game type, plugin/feature setup",
	resource:
		"resource lookup + parsing (KEY/BIF, 2DA, TLK, ARE/WED/TIS, BAM/VVC, CRE/ITM/SPL, sprites, animations)",
	script:
		"script actions + triggers, cutscenes, ActionOverride targets, object matching, variables",
	loop: "engine tick / game loop / timers",
	state: "game-state changes: globals, area changes, party join/leave, pause, doors, regions",
	store: "trading / stores",
	steal: "stealing / pickpocketing",
	combat: "to-hit, damage, death, combat rounds",
	dialog: "dialogs",
	spell: "spells, effects (opcodes), projectiles, visual effects",
	travel: "world-map travel, area transitions, pathfinding",
	render: "drawing, sprites on screen, video",
	audio: "sounds, music",
	gui: "windows, controls, fonts, displayed text",
	other: "anything not yet mapped (an owner missing from OWNER_CATEGORY)",
});
export const LOG_CATEGORIES = Object.freeze(Object.keys(LogCategory));

/**
 * GemRB Log() owner → category. Owners are the upstream strings (see
 * `grep -rhoE 'Log\(\w+, "\w+"'` over gemrb/core + plugins) plus the port's own
 * owners. Lookup is case-insensitive.
 */
export const OWNER_CATEGORY = Object.freeze({
	// boot
	boot: "boot",
	core: "boot",
	interface: "boot",
	config: "boot",
	sources: "boot",
	pluginmgr: "boot",
	pluginloader: "boot",
	"gemrb.ini": "boot",
	// resource
	resources: "resource",
	resourcemanager: "resource",
	keyimporter: "resource",
	bifimporter: "resource",
	cacheddirectoryimporter: "resource",
	directoryiterator: "resource",
	filecache: "resource",
	streams: "resource",
	"2da": "resource",
	"2daimporter": "resource",
	tlk: "resource",
	tlkimporter: "resource",
	are: "resource",
	areimporter: "resource",
	wedimporter: "resource",
	tisimporter: "resource",
	creimporter: "resource",
	itmimporter: "resource",
	splimporter: "resource",
	dlgimporter: "resource",
	gamimporter: "resource",
	saveimporter: "resource",
	savimporter: "resource",
	chuimporter: "resource",
	bmpimporter: "resource",
	pvrzimporter: "resource",
	proimporter: "resource",
	iniimporter: "resource",
	wmpimporter: "resource",
	bamimporter: "resource",
	vvcimporter: "resource",
	missing: "resource",
	sprite: "resource",
	animation: "resource",
	charanimations: "resource",
	charanimation: "resource",
	// script
	script: "script",
	gamescript: "script",
	gsutils: "script",
	actions: "script",
	triggers: "script",
	matching: "script",
	cutscene: "script",
	actionoverride: "script",
	variables: "state",
	// loop
	loop: "loop",
	tick: "loop",
	timer: "loop",
	// state
	game: "state",
	map: "state",
	party: "state",
	pause: "state",
	door: "state",
	container: "state",
	infopoint: "state",
	region: "state",
	inispawn: "state",
	scriptable: "spell", // upstream Scriptable logs are the cast path (Scriptable.cpp CastSpell*)
	inventory: "state",
	item: "state",
	pcss: "state",
	pcstatsstruct: "state",
	// store / steal
	store: "store",
	stoimporter: "store",
	pickpockets: "steal",
	steal: "steal",
	// combat
	combat: "combat",
	attack: "combat",
	attackcore: "combat",
	initround: "combat",
	modifydamage: "combat",
	damagereduction: "combat",
	armorclass: "combat",
	tohitstats: "combat",
	death: "combat",
	// dialog
	dialog: "dialog",
	dialoghandler: "dialog",
	// spell
	spell: "spell",
	spellbook: "spell",
	effectqueue: "spell",
	fxopcodes: "spell",
	iwdopcodes: "spell",
	pstopcodes: "spell",
	projectile: "spell",
	projectileserver: "spell",
	scriptedanimation: "spell",
	vvc: "spell",
	vefobject: "spell",
	// travel
	travel: "travel",
	worldmap: "travel",
	wmpareaentry: "travel",
	pathfinder: "travel",
	findpath: "travel",
	walkto: "travel",
	movable: "travel",
	// render
	render: "render",
	video: "render",
	areaview: "render",
	tilemap: "render",
	sprite2d: "render",
	spriterenderer: "render",
	// audio
	audio: "audio",
	sound: "audio",
	musimporter: "audio",
	acm: "audio",
	// gui
	gui: "gui",
	window: "gui",
	control: "gui",
	font: "gui",
	textarea: "gui",
	displaymessage: "gui",
	windowmanager: "gui",
	gamecontrol: "gui",
	text: "gui",
});

/**
 * Category of a log line: an explicit `category` (structured port events)
 * wins, then the owner table, then an "Actor"-style owner logging at COMBAT
 * (Actor.cpp:4604 `Log(COMBAT, "Actor", …)`) lands in combat, else "other".
 * @param {string} owner @param {number} [level] @param {string} [explicit]
 */
export function categoryOf(owner, level, explicit) {
	if (explicit && LogCategory[explicit]) return explicit;
	const key = String(owner ?? "").toLowerCase();
	const mapped = OWNER_CATEGORY[key];
	if (mapped) return mapped;
	if (level === LOG_LEVEL.COMBAT) return "combat";
	if (key === "actor") return "state";
	return "other";
}

/** Category filter value meaning "show nothing" (INTERNAL still passes). */
export const LOG_OFF = -2;

/**
 * Category → GemRB DebugMode bits (Debug.h:14–28) that gate that category's
 * verbose traces upstream. setLevel/setCategoryLevel turn them on while the
 * category shows MESSAGE or chattier, off otherwise; setDebugMode stays
 * available for the raw bits (the next filter change re-syncs these ones).
 * GUI layout overlays are explicit DebugMode options (Interface.cpp:288,
 * TextContainer.cpp:241–256,321–332; Window.cpp:192–205).
 */
export const CATEGORY_DEBUG_MODES = Object.freeze({
	script: DebugMode.ACTIONS | DebugMode.TRIGGERS | DebugMode.CUTSCENE,
	state: DebugMode.VARIABLES,
	travel: DebugMode.PATHFINDER,
	spell: DebugMode.PROJECTILES,
});

/** Default sink: warnings and worse to stderr (console.error), gameplay and
 * debug chatter to stdout. GemRB's ConsoleWriter prints level color + owner;
 * we print `HH:MM:SS.mmm LEVEL   [category:Owner] message`, plus the
 * structured data as a second (expandable) console argument. */
function consoleSink(entry) {
	const out =
		entry.level <= LOG_LEVEL.ERROR && entry.level !== LOG_LEVEL.INTERNAL
			? console.error
			: entry.level === LOG_LEVEL.WARNING
				? console.warn
				: console.log;
	if (entry.data === undefined) out.call(console, entry.text);
	else out.call(console, entry.text, entry.data);
}

function timestamp(now) {
	const d = new Date(now);
	const p = (n, w = 2) => String(n).padStart(w, "0");
	return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

/** Lower-case level name ("warning", "combat", …) for a LogLevel number. */
export function logLevelName(level) {
	return NAME_BY_LEVEL.get(level) ?? String(level);
}

/**
 * @typedef {object} LogEvent — the one documented log-line shape (mechanics/runtime/logging.md)
 * @property {number} time       ms timestamp (injected clock)
 * @property {number} level      GemRB LogLevel (Logger.h:31)
 * @property {string} levelName  "fatal" | "error" | "warning" | "message" | "combat" | "debug" | "internal"
 * @property {string} category   one of LOG_CATEGORIES
 * @property {string} owner      GemRB Log() owner ("GameScript", "Actor", "EffectQueue", …)
 * @property {string} message    the formatted message (fmt "{}" applied)
 * @property {object} [data]     structured payload (JSON-friendly: names/ids, never live objects)
 * @property {string} text       the rendered console line
 */

/**
 * @param {{ level?: number|string, sink?: (entry: LogEvent) => void, env?: object, now?: () => number, history?: number }} [opts]
 */
export function createLogger({
	level,
	sink = consoleSink,
	env,
	now = Date.now,
	history = 500,
} = {}) {
	const historyLimit = Number.isFinite(history)
		? Math.min(MAX_LOG_HISTORY, Math.trunc(history))
		: 500;
	// GRB_LOG_LEVEL is an **injected** value (r1702 J1): the engine must not read a host
	// global (rule 14), and `globalThis.process?.env` was also invisible to the purity
	// gate. Hosts call `applyLogLevelEnv(process.env)` at startup instead.
	const envValue = env?.GRB_LOG_LEVEL;
	/** @type {Map<string, number>} category → threshold override (LOG_OFF = muted) */
	const categoryLevels = new Map();
	/** @type {LogEvent[]} */
	const recent = [];
	const listeners = new Set();
	const thresholdFor = (category) => categoryLevels.get(category) ?? logger._level;
	// A category shown at MESSAGE or chattier switches on the DebugMode bits that
	// gate its upstream traces (InDebugMode(ACTIONS) in GameScript.cpp:2276 …),
	// so one toggle drives both GemRB knobs. Only explicit setLevel /
	// setCategoryLevel / setConfig calls sync — creating a logger never does.
	const syncDebugModes = () => {
		for (const [cat, bits] of Object.entries(CATEGORY_DEBUG_MODES))
			setDebugMode(bits, thresholdFor(cat) >= LOG_LEVEL.MESSAGE ? BitOp.OR : BitOp.NAND);
	};
	const passes = (level, category) =>
		level === LOG_LEVEL.INTERNAL || (level <= thresholdFor(category) && level !== LOG_OFF);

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
			syncDebugModes();
			return logger._level;
		},

		/** Per-category threshold; `null`/`"inherit"` drops the override, `"off"` mutes. */
		setCategoryLevel(category, next) {
			if (!LogCategory[category])
				throw new Error(`unknown log category "${category}" (one of ${LOG_CATEGORIES.join(", ")})`);
			if (next === null || next === undefined || next === "inherit")
				categoryLevels.delete(category);
			else
				categoryLevels.set(
					category,
					next === "off" || next === false ? LOG_OFF : parseLogLevel(next, logger._level),
				);
			syncDebugModes();
			return thresholdFor(category);
		},
		getCategoryLevel(category) {
			return thresholdFor(category);
		},
		/** Show `category` (at `level`, default DEBUG — everything). */
		enable(category, lvl = LOG_LEVEL.DEBUG) {
			return logger.setCategoryLevel(category, lvl);
		},
		/** Mute `category` entirely. */
		disable(category) {
			return logger.setCategoryLevel(category, "off");
		},
		/** Would a line at `level` in `category` (or for `owner`) be shown? Cheap guard for costly payloads. */
		isEnabled(level, categoryOrOwner) {
			const category = LogCategory[categoryOrOwner]
				? categoryOrOwner
				: categoryOf(categoryOrOwner, level);
			return passes(level, category);
		},
		/** Serializable filter config: `{ level, categories: { [cat]: level|"off" } }`. */
		getConfig() {
			const categories = {};
			for (const [cat, lvl] of categoryLevels)
				categories[cat] = lvl === LOG_OFF ? "off" : logLevelName(lvl);
			return { level: logLevelName(logger._level), categories, debugMode: getDebugModes() };
		},
		/** Apply a getConfig() object (e.g. restored from persisted configuration). Unknown categories are ignored. */
		setConfig(cfg = {}) {
			if (cfg.level !== undefined) logger.setLevel(cfg.level);
			categoryLevels.clear();
			for (const [cat, lvl] of Object.entries(cfg.categories ?? {}))
				if (LogCategory[cat]) logger.setCategoryLevel(cat, lvl);
			syncDebugModes();
			return logger.getConfig();
		},

		/**
		 * The single entry point: build a LogEvent and dispatch it if the filter
		 * passes. Returns whether the line was emitted.
		 * @param {{ level: number, owner: string, message: string, data?: object, category?: string }} e
		 */
		emit({ level, owner, message, data, category, stripCategory = false }) {
			owner = typeof owner === "string" ? owner.slice(0, 256) : "Engine";
			message =
				typeof message === "string" ? message.slice(0, MAX_LOG_TEXT) : logFormat("{}", message);
			const cat = categoryOf(owner, level, category);
			if (!passes(level, cat)) return false;
			const time = now();
			const levelName = logLevelName(level);
			/** @type {LogEvent} */
			const entry = {
				time,
				level,
				levelName,
				category: cat,
				owner,
				message,
				text: `${timestamp(time)} ${levelName}   [${cat}:${owner}] ${message}`,
			};
			if (data !== undefined) {
				entry.data = diagnosticSnapshot(data);
				if (stripCategory && entry.data && typeof entry.data === "object")
					delete entry.data.category;
			}
			if (historyLimit > 0) {
				recent.push(entry);
				if (recent.length > historyLimit) recent.shift();
			}
			logger.sink(entry);
			for (const fn of listeners) fn(entry);
			return true;
		},

		/** Logging.h:31 Log(level, owner, format, args...) */
		log(level, owner, fmt, ...args) {
			// Logging.cpp:80 threshold; INTERNAL is never suppressed (Logger.h:29).
			const cat = categoryOf(owner, level);
			if (!passes(level, cat)) return false;
			return logger.emit({ level, owner, message: logFormat(fmt, ...args), category: cat });
		},
		/** Log with a structured payload: `event(level, owner, data, fmt, ...args)`. */
		event(level, owner, data, fmt, ...args) {
			const tag =
				data && typeof data === "object"
					? Object.getOwnPropertyDescriptor(data, "category")?.value
					: undefined;
			const cat = categoryOf(owner, level, tag);
			if (!passes(level, cat)) return false;
			return logger.emit({
				level,
				owner,
				message: logFormat(fmt, ...args),
				data,
				category: cat,
				stripCategory: true,
			});
		},
		/** String-level seam (`"WARNING"`, `"warning"`, 2…) used by ported runtime.log(level, msg) sites. */
		logAt(levelName, owner, message, data) {
			const lvl = parseLogLevel(levelName, LOG_LEVEL.MESSAGE);
			return data === undefined
				? logger.log(lvl, owner, "{}", message)
				: logger.event(lvl, owner, data, "{}", message);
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
		once(rawKey, level, owner, fmt, ...args) {
			let key = rawKey;
			if (typeof key === "string") key = key.slice(0, 512);
			else if (key !== null && (typeof key === "object" || typeof key === "function"))
				key = logFormat("{}", key).slice(0, 512);
			if (logger._onceKeys.has(key)) return false;
			if (logger._onceKeys.size >= MAX_ONCE_KEYS)
				logger._onceKeys.delete(logger._onceKeys.values().next().value);
			logger._onceKeys.add(key);
			logger.log(level, owner, fmt, ...args);
			return true;
		},

		/** The last `history` emitted events, optionally filtered by category/level/owner substring. */
		recent({ category, level: maxLevel, owner, limit } = {}) {
			let out = recent;
			if (category) out = out.filter((e) => e.category === category);
			if (maxLevel !== undefined) {
				const lvl = parseLogLevel(maxLevel, LOG_LEVEL.DEBUG);
				out = out.filter((e) => e.level <= lvl);
			}
			if (owner)
				out = out.filter((e) => e.owner.toLowerCase().includes(String(owner).toLowerCase()));
			return limit ? out.slice(-limit) : [...out];
		},
		/** Observe every emitted LogEvent (host panels); returns an unsubscribe. */
		subscribe(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
	};
	return logger;
}

/**
 * Log through any logger-shaped object: the full createLogger API when present,
 * else the duck-typed level methods (`warning(owner, fmt, …)`) test doubles use.
 * Structured `data` is dropped on loggers without `event`.
 */
export function logTo(logger, level, owner, message, data) {
	if (!logger) return false;
	if (typeof logger.event === "function" && data !== undefined)
		return logger.event(level, owner, data, "{}", message);
	if (typeof logger.log === "function" && logger.log.length >= 3)
		return logger.log(level, owner, "{}", message);
	const name = logLevelName(level);
	const fn = logger[name === "fatal" ? "error" : name === "internal" ? "error" : name];
	return typeof fn === "function" ? fn.call(logger, owner, "{}", message) : false;
}

/**
 * Forwards GemRB's global Log() (Logging.js → Logger → LogWriters,
 * Logging.cpp:77) into a createLogger instance, so faithful call sites such as
 * `log(LogLevel.ERROR, "Scriptable", "Spell not found, aborting cast!")`
 * (Scriptable.cpp) reach the same filter/console as everything else. GemRB's
 * file/console writers are LogWriter subclasses (Loggers/Stdio.cpp); this is
 * the host-console writer.
 */
class MainLoggerWriter extends LogWriter {
	constructor(target) {
		super(LogLevel.DEBUG);
		this.target = target;
	}
	writeLogMessage(msg) {
		logTo(this.target, msg.level, msg.owner, msg.message, msg.data);
	}
}

let gemrbWriter = null;
/** Point GemRB's global Log() at `logger` (installed once; later calls retarget). */
export function routeGemRBLog(logger) {
	if (!gemrbWriter) {
		gemrbWriter = new MainLoggerWriter(logger);
		addLogWriter(gemrbWriter);
		toggleLogging(true);
	} else {
		gemrbWriter.target = logger;
	}
	return gemrbWriter;
}

/** The `GRB_LOG_LEVEL` bootstrap the engine used to read out of the host global
 * (`globalThis.process.env`). A host applies it once at startup — the CLI does, and the
 * web host sets its level from `?grbLog=` — so the engine stays host-free (rule 14,
 * r1702 J1). */
export function applyLogLevelEnv(env, logger = mainLogger) {
	const value = env?.GRB_LOG_LEVEL;
	if (!value) return false;
	logger.setLevel(String(value));
	return true;
}

export const mainLogger = createLogger();
routeGemRBLog(mainLogger);
