// SPDX-License-Identifier: GPL-2.0-or-later
// r1683 wave-10 services LOW pins:
//   W10-SVC-8   one TypeExt table: `chr` reaches extToType/EXT_BY_TYPE (ResourceManager.cpp:29)
//   W10-SVC-9   an encoding with no encoder seam is reported, not silently latin-1
//               (StringConversion.cpp:94–124 logs the iconv failure)
//   W10-SVC-10  MoviePlayer's clock is the injected seam, never a host global
//               (MoviePlayer.cpp:102–105)
//   W10-SVC-11  the purity gate's FORBIDDEN list covers host clock/process globals
//   W10-SVC-12  SetConsoleWindowLogLevel asserts the range and announces the toggle
//               (Logging.cpp:58–69)
//   W10-SVC-21  GameData's error path logs even without a `log` service
//   W10-SVC-26  CountBits lives in globals (globals.h:253–260), one implementation
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { scanEngine } from "../../../scripts/engine-purity.mjs";
import { GameData } from "../src/core/GameData.js";
import { countBits } from "../src/core/globals.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setConsoleSink,
	setConsoleWindowLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { MoviePlayer } from "../src/core/MoviePlayer.js";
import { EXTENSIONS_BY_TYPE, typeExt } from "../src/core/ResourceSource.js";
import { EXT_BY_TYPE, extToType, TYPE_BY_EXT } from "../src/core/Resources/resource-types.js";
import { recodedStringFromString } from "../src/core/Strings/StringConversion.js";

/** Collect the engine's log lines while `fn` runs. */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("W10-SVC-8: the extension table is one table — every TypeExt row round-trips", () => {
	// ResourceManager.cpp:29 carries IE_CHR_CLASS_ID → "chr"; the hand-written reverse map
	// that lacked it made extToType("chr") undefined (a logged "unknown type" per CHR).
	assert.equal(extToType("chr"), 0x000003fa, "chr → IE_CHR_CLASS_ID");
	assert.equal(EXT_BY_TYPE[0x000003fa], "chr");
	assert.equal(typeExt(0x000003fa), "chr");
	for (const [id, ext] of EXTENSIONS_BY_TYPE) {
		assert.equal(extToType(ext), id, `${ext} must reverse to its class id`);
		assert.equal(typeExt(id, false), ext, `${id} must resolve to ${ext}`);
	}
	// the BIOGRAPHY_RES swap lives only in typeExt (both spellings share the class id)
	assert.equal(TYPE_BY_EXT.bio, TYPE_BY_EXT.res);
	assert.equal(typeExt(TYPE_BY_EXT.bio, true), "res");
	assert.equal(typeExt(TYPE_BY_EXT.bio, false), "bio");
});

test("W10-SVC-9: an encoding with no encoder seam is named once, not silently latin-1", () => {
	const { lines, result } = captureLogs(() => {
		const first = recodedStringFromString("abc", "ko_KR");
		const second = recodedStringFromString("abc", "ko_KR");
		return { first, second };
	});
	assert.deepEqual([...result.first], [0x61, 0x62, 0x63], "latin-1 projection kept");
	assert.deepEqual([...result.second], [0x61, 0x62, 0x63]);
	const reported = lines.filter((l) => l.includes("ko_KR"));
	assert.equal(reported.length, 1, `one line per encoding, got ${JSON.stringify(lines)}`);
	// UTF-8 windows-1252 keep their real encoders and stay quiet
	const quiet = captureLogs(() => recodedStringFromString("abc", "windows-1252"));
	assert.equal(quiet.lines.filter((l) => l.includes("windows-1252")).length, 0);
});

test("W10-SVC-10: MoviePlayer takes its clock from the seam and refuses loudly without one", () => {
	const ticker = new MoviePlayer({ getMicroseconds: () => 12345 });
	assert.equal(ticker.getCurrentTime(), 12345);

	const bare = new MoviePlayer({});
	const { lines, result } = captureLogs(() => bare.getCurrentTime());
	assert.equal(result, 0, "no host-global fallback");
	assert.equal(
		lines.filter((l) => l.includes("getMicroseconds")).length,
		1,
		"the refusal is logged",
	);
	// the once-only guard keeps a per-frame loop from flooding the console
	assert.equal(captureLogs(() => bare.getCurrentTime()).lines.length, 0);
});

test("W10-SVC-11: the purity gate flags host clock/process globals in code only", () => {
	const dir = mkdtempSync(join(tmpdir(), "grb-purity-"));
	mkdirSync(join(dir, "core"));
	writeFileSync(
		join(dir, "core", "bad.js"),
		"const t = performance.now();\nconst e = process.env.GRB_X;\n// prose: performance.now() in a comment is not a dependency\n",
	);
	writeFileSync(join(dir, "core", "good.js"), "export const x = 1;\n");
	const { problems, files } = scanEngine(dir, dir);
	assert.equal(files, 2);
	const errors = problems.filter((p) => p.severity === "error");
	assert.deepEqual(
		errors.map((p) => [p.file, p.line, p.why]),
		[
			["core/bad.js", 1, "host performance clock"],
			["core/bad.js", 2, "host process API"],
		],
	);
	// and the real engine tree stays clean under the widened list
	const real = scanEngine(
		new URL("../src", import.meta.url).pathname,
		new URL("../../..", import.meta.url).pathname,
	);
	assert.equal(real.problems.filter((p) => p.severity === "error").length, 0);
});

test("W10-SVC-12: SetConsoleWindowLogLevel announces the toggle and refuses a bad level", () => {
	const messages = [];
	setConsoleSink((m) => messages.push(m));
	try {
		setConsoleWindowLogLevel(LogLevel.DEBUG);
		assert.equal(messages.at(-1)?.message, "MessageWindow logging active.");
		assert.equal(messages.at(-1)?.owner, "Logger");
		assert.equal(messages.at(-1)?.level, LogLevel.INTERNAL);

		setConsoleWindowLogLevel(LogLevel.INTERNAL);
		assert.equal(messages.at(-1)?.message, "MessageWindow logging disabled.");

		// `assert(level <= DEBUG)` — a release build's assert is inert; the port logs the
		// refusal and leaves the level alone (rule 12)
		const before = messages.length;
		const { lines } = captureLogs(() => setConsoleWindowLogLevel(999));
		assert.equal(messages.length, before, "no toggle message for a rejected level");
		assert.ok(
			lines.some((l) => l.includes("above DEBUG")),
			"and the refusal is logged",
		);
	} finally {
		setConsoleSink(null);
		setConsoleWindowLogLevel(LogLevel.DEBUG);
	}
});

test("W10-SVC-21: GameData's errors reach the log even with no log service", () => {
	const { lines } = captureLogs(() => {
		const gd = new GameData({ loadTable: () => null }); // no `log` service at all
		gd.initCastingGraphics();
	});
	assert.ok(
		lines.some((l) => l.includes("Cannot find cgtable.2da.")),
		`the importer error must not vanish, got ${JSON.stringify(lines)}`,
	);
	// a supplied sink still wins
	const seen = [];
	const gd = new GameData({ loadTable: () => null, log: (...a) => seen.push(a) });
	gd.initCastingGraphics();
	assert.deepEqual(seen, [["error", "SPLImporter", "Cannot find cgtable.2da."]]);
});

test("W10-SVC-26: CountBits is the shared globals helper (globals.h:253–260)", () => {
	assert.equal(countBits(0), 0);
	assert.equal(countBits(1), 1);
	assert.equal(countBits(0b1011), 3);
	assert.equal(countBits(0xffffffff), 32);
	assert.equal(countBits(0xffffffffn, 64), 32, "the 64-bit mask instantiation");
});

test("r1740 S1-07: playMovie hands the platform clock to whatever player it constructs", async () => {
	const { playMovie } = await import("../src/core/Interface.js");
	let seen = null;
	const player = {
		services: {},
		enableSubtitles() {},
		setSubtitles() {},
		play() {
			return true;
		},
		stop() {},
	};
	const seams = {
		config: {},
		gamedata: { loadTable: () => null },
		makeMoviePlayer: () => player,
		getMicroseconds: () => 424242,
		windowManager: null,
		video: null,
	};
	const ref = "movie1";
	try {
		playMovie(ref, seams);
	} catch {
		// the rest of playMovie drives the video window; only the clock hand-off is under test
	}
	seen = player.services.getMicroseconds;
	assert.equal(typeof seen, "function", "the player received a clock seam");
	assert.equal(seen(), 424242);
	// a player that brought its own clock keeps it
	const own = { services: { getMicroseconds: () => 7 }, enableSubtitles() {}, setSubtitles() {} };
	try {
		playMovie(ref, { ...seams, makeMoviePlayer: () => own });
	} catch {}
	assert.equal(own.services.getMicroseconds(), 7);
});
