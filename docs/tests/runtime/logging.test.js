// SPDX-License-Identifier: GPL-2.0-or-later
// The logging laws of docs/engine/mechanics/runtime/logging.md, taken from the page's own tables
// and driven through the real `createLogger`:
//  - the LogEvent shape: `time level levelName category owner message [data] text`, with
//    `text = HH:MM:SS.mmm levelName   [category:Owner] message` (three spaces);
//  - GemRB's LogLevel numbers/names (Logger.h:31–38) and the fixed 15-category set;
//  - the owner → category table, including `Actor` at COMBAT and the unknown-owner fallbacks;
//  - the filter: `level <= threshold(category)`, INTERNAL unsuppressible, `off`/`inherit`,
//    `getConfig`/`setConfig`, and the bounded history / `once` key cache (rule 21);
//  - the DebugMode sync table (Debug.h:13–24) and that creating a logger never syncs it.
import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, getDebugModes } from "../../../packages/engine/src/core/Debug.js";
import {
	CATEGORY_DEBUG_MODES,
	categoryOf,
	createLogger,
	LOG_CATEGORIES,
	LOG_LEVEL,
	LOG_OFF,
	LogCategory,
	logLevelName,
	OWNER_CATEGORY,
} from "../../../packages/engine/src/core/Logging/MainLogger.js";

/** A logger with a capturing sink and a frozen clock (01:01:01.001 local time). */
function harness(options = {}) {
	const events = [];
	const logger = createLogger({
		sink: (entry) => events.push(entry),
		now: () => 3661001,
		...options,
	});
	return { logger, events };
}

test("one event shape, with the documented text line", () => {
	const { logger, events } = harness({ level: "debug" });
	assert.equal(
		logger.log(LOG_LEVEL.WARNING, "GameScript", "lost {} to {}", "SPWI112", "Actor"),
		true,
	);
	assert.equal(events.length, 1);
	const entry = events[0];
	assert.deepEqual(
		Object.keys(entry).sort(),
		["category", "level", "levelName", "message", "owner", "text", "time"],
		"an event without `data` carries exactly the seven documented fields",
	);
	assert.equal(entry.time, 3661001, "the injected clock");
	assert.equal(entry.level, 2);
	assert.equal(entry.levelName, "warning");
	assert.equal(entry.category, "script");
	assert.equal(entry.owner, "GameScript");
	assert.equal(entry.message, "lost SPWI112 to Actor", "`{}` applied");
	assert.match(
		entry.text,
		/^\d{2}:\d{2}:\d{2}\.001 warning {3}\[script:GameScript\] lost SPWI112 to Actor$/,
		"HH:MM:SS.mmm levelName<3 spaces>[category:Owner] message",
	);
	// a structured payload rides along as the optional eighth field
	logger.logAt("warning", "Store", "bought", { item: "SW1H01", price: 10 });
	assert.deepEqual(events.at(-1).data, { item: "SW1H01", price: 10 });
});

test("GemRB's LogLevel numbers and names (Logger.h:31–38)", () => {
	const table = [
		["INTERNAL", -1, "internal"],
		["FATAL", 0, "fatal"],
		["ERROR", 1, "error"],
		["WARNING", 2, "warning"],
		["MESSAGE", 3, "message"],
		["COMBAT", 4, "combat"],
		["DEBUG", 5, "debug"],
	];
	for (const [name, value, label] of table) {
		assert.equal(LOG_LEVEL[name], value, name);
		assert.equal(logLevelName(value), label, `${name} name`);
	}
	assert.equal(LOG_OFF, -2, "the mute sentinel sits below INTERNAL");
});

test("fifteen fixed categories, each with a description", () => {
	assert.deepEqual(
		[...LOG_CATEGORIES],
		[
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
		],
	);
	for (const category of LOG_CATEGORIES) {
		assert.equal(typeof LogCategory[category], "string", category);
		assert.ok(LogCategory[category].length > 0, `${category} has a description`);
	}
});

test("the owner → category table, with the documented exceptions", () => {
	// the examples of the page's per-category table, as a literal vector
	const owners = [
		["ResourceManager", "resource"],
		["KEYImporter", "resource"],
		["2DA", "resource"],
		["CharAnimations", "resource"],
		["GameScript", "script"],
		["GSUtils", "script"],
		["ActionOverride", "script"],
		["Loop", "loop"],
		["Game", "state"],
		["Party", "state"],
		["Variables", "state"],
		["Store", "store"],
		["STOImporter", "store"],
		["PickPockets", "steal"],
		["Attack", "combat"],
		["InitRound", "combat"],
		["ModifyDamage", "combat"],
		["DialogHandler", "dialog"],
		["Scriptable", "spell"],
		["EffectQueue", "spell"],
		["FXOpcodes", "spell"],
		["Projectile", "spell"],
		["VVC", "spell"],
		["WorldMap", "travel"],
		["PathFinder", "travel"],
		["Movable", "travel"],
		["TileMap", "render"],
		["DisplayMessage", "gui"],
		["GameControl", "gui"],
	];
	for (const [owner, category] of owners) {
		assert.equal(categoryOf(owner, LOG_LEVEL.MESSAGE), category, owner);
	}
	// case-insensitive lookup, and the three fallbacks
	assert.equal(categoryOf("gamescript", LOG_LEVEL.MESSAGE), "script");
	assert.equal(categoryOf("Actor", LOG_LEVEL.COMBAT), "combat", "Actor at COMBAT (Actor.cpp:4604)");
	assert.equal(categoryOf("Actor", LOG_LEVEL.MESSAGE), "state", "Actor otherwise");
	assert.equal(categoryOf("NotAnOwner", LOG_LEVEL.COMBAT), "combat", "unknown at COMBAT");
	assert.equal(categoryOf("NotAnOwner", LOG_LEVEL.MESSAGE), "other", "unknown elsewhere");
	assert.equal(categoryOf("Map", LOG_LEVEL.MESSAGE, "travel"), "travel", "explicit wins");
	assert.equal(
		categoryOf("Map", LOG_LEVEL.MESSAGE, "nonsense"),
		"state",
		"unknown explicit ignored",
	);
	assert.ok(OWNER_CATEGORY.gamescript === "script");
});

test("the filter: threshold, INTERNAL, off/inherit, config round-trip", () => {
	const { logger } = harness({ level: "message" });
	assert.equal(logger.log(LOG_LEVEL.DEBUG, "GameScript", "trace"), false, "debug < message");
	assert.equal(logger.log(LOG_LEVEL.MESSAGE, "GameScript", "note"), true, "message == message");
	assert.equal(logger.log(LOG_LEVEL.INTERNAL, "Loop", "internal"), true, "INTERNAL passes");

	logger.disable("loop");
	assert.equal(logger.log(LOG_LEVEL.FATAL, "Loop", "fatal"), false, "`off` mutes even FATAL");
	assert.equal(logger.log(LOG_LEVEL.INTERNAL, "Loop", "internal"), true, "…but never INTERNAL");

	logger.enable("loop"); // default level: everything
	assert.equal(logger.getCategoryLevel("loop"), LOG_LEVEL.DEBUG);
	assert.equal(logger.log(LOG_LEVEL.DEBUG, "Loop", "tick"), true);

	logger.setCategoryLevel("script", "warning");
	const cfg = logger.getConfig();
	assert.equal(cfg.level, "message");
	assert.deepEqual(cfg.categories, { loop: "debug", script: "warning" });
	const fresh = harness().logger;
	fresh.setConfig(cfg);
	assert.equal(fresh.getConfig().level, "message");
	assert.deepEqual(fresh.getConfig().categories, { loop: "debug", script: "warning" });
	fresh.setConfig({ categories: { loop: "off", spell: "error" } });
	assert.deepEqual(
		fresh.getConfig().categories,
		{ loop: "off", spell: "error" },
		"setConfig clears first",
	);
	assert.throws(() => fresh.setCategoryLevel("nope", "debug"), /unknown log category/);
});

test("history and the once-key cache are bounded (rule 21)", () => {
	const { logger } = harness({ level: "debug", history: 3 });
	const seen = [];
	const off = logger.subscribe((entry) => seen.push(entry.message));
	for (let i = 0; i < 10; i++) logger.log(LOG_LEVEL.MESSAGE, "Loop", "tick {}", i);
	assert.equal(logger.recent().length, 3, "history keeps only the configured size");
	assert.deepEqual(
		logger.recent().map((e) => e.message),
		["tick 7", "tick 8", "tick 9"],
	);
	assert.equal(seen.length, 10, "subscribers see every emitted event");
	off();
	logger.log(LOG_LEVEL.MESSAGE, "Loop", "after");
	assert.equal(seen.length, 10, "the returned unsubscribe stops delivery");
	assert.deepEqual(
		logger.recent({ category: "loop", limit: 1 }).map((e) => e.message),
		["after"],
	);
	assert.equal(logger.recent({ category: "combat" }).length, 0);

	assert.equal(logger.once("opcode-999", LOG_LEVEL.WARNING, "EffectQueue", "no handler"), true);
	assert.equal(logger.once("opcode-999", LOG_LEVEL.WARNING, "EffectQueue", "no handler"), false);
	// the cache evicts rather than grows without bound: a fresh key always gets through
	for (let i = 0; i < 4200; i++) logger.once(`k${i}`, LOG_LEVEL.DEBUG, "Loop", "x");
	assert.equal(logger._onceKeys.size <= 4096, true, "the once-key cache is capped");
	assert.equal(logger.once("k0", LOG_LEVEL.DEBUG, "Loop", "x"), true, "the oldest key was evicted");
});

test("DebugMode sync: the four mapped categories, and never on creation", () => {
	// the literal bit values of Debug.h:13–24
	const bits = {
		CUTSCENE: 2,
		VARIABLES: 4,
		ACTIONS: 8,
		TRIGGERS: 16,
		VIEWS: 32,
		WINDOWS: 64,
		FONTS: 128,
		TEXT: 256,
		PATHFINDER: 512,
		PROJECTILES: 1024,
	};
	for (const [name, value] of Object.entries(bits)) assert.equal(DebugMode[name], value, name);
	assert.deepEqual(Object.keys(CATEGORY_DEBUG_MODES).sort(), [
		"script",
		"spell",
		"state",
		"travel",
	]);
	assert.equal(CATEGORY_DEBUG_MODES.script, bits.ACTIONS | bits.TRIGGERS | bits.CUTSCENE);
	assert.equal(CATEGORY_DEBUG_MODES.state, bits.VARIABLES);
	assert.equal(CATEGORY_DEBUG_MODES.travel, bits.PATHFINDER);
	assert.equal(CATEGORY_DEBUG_MODES.spell, bits.PROJECTILES);

	const before = getDebugModes();
	harness(); // a logger at the default level
	assert.equal(getDebugModes(), before, "creating a logger never touches the trace bits");

	const { logger } = harness({ level: "warning" });
	logger.setCategoryLevel("spell", "message");
	assert.equal(
		getDebugModes() & bits.PROJECTILES,
		bits.PROJECTILES,
		"MESSAGE switches PROJECTILES on",
	);
	assert.equal(getDebugModes() & bits.VIEWS, before & bits.VIEWS, "VIEWS is not ours to touch");
	logger.setCategoryLevel("spell", "warning");
	assert.equal(getDebugModes() & bits.PROJECTILES, 0, "back below MESSAGE, the bit is cleared");
});
