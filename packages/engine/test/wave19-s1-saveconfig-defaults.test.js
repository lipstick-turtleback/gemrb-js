// SPDX-License-Identifier: GPL-2.0-or-later
// Wave 19, W19-S1-02 — Interface::SaveConfig (Interface.cpp:2384–2425). The whitelist is the
// function's **own** input: upstream opens `defaults` through gamedata itself (:2399–2401). The
// port took it as a parameter no caller supplied, truncated `gem-<INIConfig>.ini` in
// FileStream::Create and then wrote 0 bytes, still answering `true`. These pins cover the
// resolution, the refusal that happens *before* Create (so a user's INI survives), the short
// write that is no longer ignored, and the movie tail (:2244–2246) that carries the seam.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	getDictionary,
	loadFonts,
	playMovie,
	resetDictionaries,
	saveConfig,
	setFontConfigResRefs,
} from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";

// a registered MovieFont — PlayMovie needs GetFont(MovieFontResRef) non-null (:2195–2196)
await loadFonts({
	loadTable: () => new Table("2DA V1.0\n0\nRESREF FONT_NAME\nKEY MOVIEFONT BAMFONT"),
	resolveFont: () => ({ print: () => {} }),
});
setFontConfigResRefs({ movieFont: "MOVIEFONT" });

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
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

/** A FileStream stand-in that records the lifecycle SaveConfig drives (Create/Write/Close). */
function fakeStreams(opened, { shortWrite = false } = {}) {
	return class FakeStream {
		constructor() {
			this.bytes = null;
			this.closed = false;
			opened.push(this);
		}
		create(path) {
			this.path = path;
			return true;
		}
		write(bytes) {
			this.bytes = bytes;
			return shortWrite ? bytes.length - 1 : bytes.length;
		}
		close() {
			this.closed = true;
		}
	};
}

/** The resource stream GetResourceStream("defaults", IE_INI) hands back (a DataStream). */
function lineStream(text) {
	const lines = text.split("\n");
	let index = 0;
	return { readLine: () => lines[index++] ?? null };
}

/** An already-opened INI holder, the shape INIImporter::Open produces (`defaults` override). */
function defaultsHolder(text) {
	const tags = [];
	for (const line of text.split("\n")) {
		if (line.startsWith("[")) tags.push({ name: line.slice(1, -1), keys: [] });
		else if (tags.length && line.includes("=")) tags.at(-1).keys.push(line.split("=")[0].trim());
	}
	return {
		tags: tags.map((group) => ({
			getName: () => group.name,
			kvMap: new Map(group.keys.map((key) => [key, ""])),
		})),
	};
}

test("SaveConfig opens the game's own `defaults` INI through the gamedata seam (:2399–2401)", () => {
	const calls = [];
	const gamedata = {
		getResourceStream(ref, type, silent) {
			calls.push({ ref, type, silent });
			return lineStream("[game]\nTooltips = 25\nGore = 1\n");
		},
	};
	const opened = [];
	const dictionary = new Map([
		["Tooltips", 50],
		["Gore", 0],
	]);
	assert.equal(
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary,
			gamedata,
			fileStream: fakeStreams(opened),
		}),
		true,
	);
	assert.deepEqual(
		calls,
		[{ ref: "defaults", type: SClassID.IE_INI_CLASS_ID, silent: true }],
		'GetResourceStream("defaults", IE_INI_CLASS_ID) — the whitelist is opened here, not passed in (:2399–2401)',
	);
	assert.equal(opened[0].path, "/game/gem-baldur.ini");
	assert.equal(
		new TextDecoder().decode(opened[0].bytes),
		"[game]\nTooltips = 50\nGore = 0\n",
		"the defaults INI drives the groups and keys, the dictionary the values (:2405–2418)",
	);
	assert.equal(opened[0].closed, true);
});

test("without a defaults source SaveConfig refuses before Create, so the INI is never truncated (W19-S1-02)", () => {
	const opened = [];
	const logs = captureLogs(() =>
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary: new Map([["Tooltips", 50]]),
			fileStream: fakeStreams(opened),
		}),
	);
	assert.equal(logs.result, false, "nothing was written, so the answer is false");
	assert.equal(
		opened.length,
		0,
		"no stream is created: the existing gem-baldur.ini keeps its bytes",
	);
	assert.ok(
		logs.lines.some((line) => line.includes("Unable to open GemRB defaults")),
		"Interface.cpp:2419 ERROR ported",
	);
	assert.ok(
		logs.lines.some((line) => line.includes("left untouched")),
		"rule 12 names the consequence, not just the cause",
	);
});

test("a defaults resource with no group writes nothing and leaves the target alone", () => {
	const opened = [];
	const logs = captureLogs(() =>
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary: new Map([["Tooltips", 50]]),
			gamedata: { getResourceStream: () => lineStream("") },
			fileStream: fakeStreams(opened),
		}),
	);
	assert.equal(logs.result, false);
	assert.equal(opened.length, 0, "an empty whitelist cannot fill the file, so it is not opened");
	assert.ok(
		logs.lines.some((line) => line.includes("defaults hold no variable")),
		"rule 12",
	);
});

test("a short write is an error, not a silent success (:2418)", () => {
	const opened = [];
	const logs = captureLogs(() =>
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary: new Map([["Tooltips", 1]]),
			defaults: defaultsHolder("[game]\nTooltips = 25\n"),
			fileStream: fakeStreams(opened, { shortWrite: true }),
		}),
	);
	assert.equal(logs.result, false, "the caller learns the dump did not land");
	assert.ok(
		logs.lines.some((line) => line.includes("failed writing")),
		"rule 12",
	);
	assert.equal(opened[0].closed, true, "the stream is closed on the failure path too");
});

test("the movie tail resolves the defaults through its own gamedata (:2244–2246)", () => {
	resetDictionaries();
	const dictionary = getDictionary();
	dictionary.set("Tooltips", 7);
	const memory = new MemoryFilesystem();
	memory.makeDirectorySync("/game");
	memory.makeDirectorySync("/save");
	const calls = [];
	const gamedata = {
		loadTable: () => null,
		getResourceStream(ref) {
			calls.push(ref);
			return lineStream("[game]\nTooltips = 25\n");
		},
	};
	const seams = {
		config: { Width: 640, Height: 480, GamePath: "/game", SavePath: "/save" },
		gamedata,
		music: { hardEnd: () => {}, start: () => {} },
		ambientManager: { deactivate: () => {}, activate: () => {} },
		makeMoviePlayer: () => ({ enableSubtitles: () => {}, play: () => {} }),
		gameControl: { getScreenFlags: () => 0 },
		windowManager: {
			makeWindow: () => ({ setFlags: () => {}, close: () => {} }),
			presentModalWindow: () => {},
			setCursorFeedback: () => 0,
			drawWindows: () => {},
		},
	};
	setPlatformFilesystem(memory);
	let result;
	try {
		result = playMovie("MVE19", seams);
	} finally {
		setPlatformFilesystem(null);
	}
	assert.equal(result, 0);
	assert.deepEqual(
		calls,
		["defaults"],
		"SaveConfig reached the seam PlayMovie already carries (:2194, :2245)",
	);
	assert.equal(dictionary.get("MVE19"), 1, ":2244 marks the movie played");
	const written = new TextDecoder().decode(memory.openSync("/game/gem-baldur.ini").bytes);
	assert.equal(written, "[game]\nTooltips = 7\n", "the finished movie persists the config (:2245)");
	resetDictionaries();
});

test("boot's saveConfig supplier forwards the gamedata seam (W19-S1-02 wiring)", () => {
	// Source-level on purpose: boot is the composition root, so the closure's argument list is the
	// wiring. Without `gamedata`, every GUIOPT/movie save now refuses (and says so) instead of
	// truncating the INI; with it, the whitelist resolves exactly like Interface.cpp:2399–2401.
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const calls = [...boot.matchAll(/saveConfig\(\{([^}]*)\}/g)].map((m) => m[1]);
	// r2152 (RV58-2): the facade and the engine seam share one supplier, `guiSaveConfig`.
	assert.ok(calls.length >= 1, `expected the boot supplier, found ${calls.length}`);
	for (const args of calls) {
		assert.match(
			args,
			/\bgamedata\s*:\s*gameData\b/,
			`boot supplier "saveConfig({${args}})" must pass gamedata: gameData`,
		);
	}
	// The matcher has teeth: the argument list before the wiring (config, dictionary only) fails it.
	assert.doesNotMatch(
		" config, dictionary ",
		/\bgamedata\s*:\s*gameData\b/,
		"a supplier without the seam would be caught",
	);
});

test("SaveConfig writes upstream's int32_t, not the dictionary's untyped value (W19-S1-10)", () => {
	// `vars` is `variables_t = StringMap<int32_t>` (InterfaceConfig.h:35) and
	// `AppendFormat(contents, "{} = {}\n", key, *lookup)` prints a decimal (Interface.cpp:2412–2414).
	// The port's dictionary is a plain Map that `setDictionaryValue`/`setDictionary` can fill with
	// strings, so the value is coerced on write exactly as the GUI bindings coerce on `SetVar`.
	const opened = [];
	const dictionary = new Map([
		["Tooltips", "SPWI304"], // a resref-shaped string → 0, not `Tooltips = SPWI304`
		["Gore", 2.7], // a float → truncated
		["Width", 4294967296], // 2^32 → 0, the int32 wrap C++ gives, not a thrown error
		["Height", 2147483648], // 2^31 → INT32_MIN
	]);
	assert.equal(
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary,
			defaults: defaultsHolder("[game]\nTooltips = 25\nGore = 1\nWidth = 800\nHeight = 600\n"),
			fileStream: fakeStreams(opened),
		}),
		true,
	);
	assert.equal(
		new TextDecoder().decode(opened[0].bytes),
		"[game]\nTooltips = 0\nGore = 2\nWidth = 0\nHeight = -2147483648\n",
		"upstream's int32_t serialisation",
	);
});
