// r1740 (parity wave 13, S1-17): Logging.cpp:98–118 — the `tmp/file logger` plugin
// initializer that always attaches a GemRB.log writer (GamePath, then CachePath, else the
// WARNING). The fopen half is the injected host write seam, so the test drives fake sinks.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { ANSIColor, StreamLogWriter } from "@gemrb-js/formats/core/Logging/Loggers/Stdio.js";
import {
	addGemRBLog,
	removeLogWriter as dropWriter,
	log as Log,
	removeLogWriter,
	setConsoleSink,
	setConsoleWindowLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { pathJoin, setVFSConfig } from "@gemrb-js/formats/core/System/VFS.js";

// The boot passes the real VFS PathJoin; drop case resolution so the fake roots need no
// host filesystem (resolveCase is a no-op unless CaseSensitive, VFS.cpp:349–375).
setVFSConfig({ CaseSensitive: false });

/** A fake `fopen(path,"wb")`: records the paths it opens and the bytes it receives. */
function fakeOpen({ refuse = [] } = {}) {
	const opened = [];
	const files = new Map();
	const open = (path) => {
		opened.push(path);
		if (refuse.includes(path)) return null;
		files.set(path, "");
		const sink = (chunk) => {
			files.set(path, files.get(path) + chunk);
		};
		sink.flush = () => {};
		return sink;
	};
	return { open, opened, files };
}

test("addGemRBLog opens <GamePath>/GemRB.log and wires a color-free stream writer (Logging.cpp:98–105)", () => {
	toggleLogging(true);
	const { open, opened, files } = fakeOpen();
	const writer = addGemRBLog({
		gamePath: "game",
		cachePath: "Cache",
		pathJoin,
		openWrite: open,
	});
	assert.ok(writer instanceof StreamLogWriter);
	assert.equal(writer.color, ANSIColor.None, "createStreamLogWriter(file) passes ANSIColor::None");
	assert.deepEqual(opened, ["game/GemRB.log"], "GamePath is tried first, CachePath untouched");
	Log(LogLevel.ERROR, "Boot", "game sources opened: {} resources keyed", 7);
	assert.equal(
		files.get("game/GemRB.log"),
		"[Boot ERROR]: game sources opened: 7 resources keyed\n",
		"Stdio.cpp:80 F_STRING layout, no escape codes",
	);
	assert.equal(removeLogWriter(writer), true, "the writer is registered on the global logger");
	toggleLogging(false, true);
});

test("addGemRBLog falls back to <CachePath>/GemRB.log when the game path is not writable (Logging.cpp:106–111)", () => {
	toggleLogging(true);
	const { open, opened, files } = fakeOpen({ refuse: ["game/GemRB.log"] });
	const writer = addGemRBLog({
		gamePath: "game",
		cachePath: "Cache",
		pathJoin,
		openWrite: open,
	});
	assert.ok(writer);
	assert.deepEqual(opened, ["game/GemRB.log", "Cache/GemRB.log"]);
	Log(LogLevel.MESSAGE, "Logger", "fallback reached");
	assert.equal(
		files.get("Cache/GemRB.log"),
		"[Logger]: fallback reached\n",
		"MESSAGE has no label",
	);
	dropWriter(writer);
	toggleLogging(false, true);
});

test("addGemRBLog attaches nothing and logs the WARNING when neither path opens (Logging.cpp:112)", () => {
	toggleLogging(true);
	const seen = [];
	setConsoleWindowLogLevel(LogLevel.WARNING); // CWLL gates the console window (Logging.cpp:40)
	setConsoleSink((msg) => seen.push(`${msg.owner}: ${msg.message}`));
	const { open, opened } = fakeOpen({ refuse: ["game/GemRB.log", "Cache/GemRB.log"] });
	const writer = addGemRBLog({
		gamePath: "game",
		cachePath: "Cache",
		pathJoin,
		openWrite: open,
	});
	assert.equal(writer, null);
	assert.deepEqual(opened, ["game/GemRB.log", "Cache/GemRB.log"]);
	assert.deepEqual(seen, ["Logger: Could not create a log file, skipping!"]);
	setConsoleSink(null);
	toggleLogging(false, true);
});

test("addGemRBLog without a host write seam refuses with the same WARNING (rule 12)", () => {
	toggleLogging(true);
	const seen = [];
	setConsoleWindowLogLevel(LogLevel.WARNING);
	setConsoleSink((msg) => seen.push(msg.message));
	assert.equal(addGemRBLog({ gamePath: "game", cachePath: "Cache", pathJoin }), null);
	assert.deepEqual(seen, ["Could not create a log file, skipping!"]);
	setConsoleSink(null);
	toggleLogging(false, true);
});

test("removeLogWriter drops a writer so a reboot's sink is not retained (rule 21, r1740)", () => {
	toggleLogging(true);
	const first = fakeOpen();
	const writer = addGemRBLog({
		gamePath: "game",
		cachePath: "Cache",
		pathJoin,
		openWrite: first.open,
	});
	Log(LogLevel.MESSAGE, "Boot", "first boot");
	assert.ok(first.files.get("game/GemRB.log").includes("first boot"));

	// a reboot replaces the writer: nothing else may reach the old sink
	assert.equal(removeLogWriter(writer), true);
	assert.equal(removeLogWriter(writer), false, "removing twice reports it was already gone");
	Log(LogLevel.MESSAGE, "Boot", "second boot");
	assert.equal(first.files.get("game/GemRB.log").includes("second boot"), false);
	toggleLogging(false, true);
});

test("bootEngine attaches the GemRB.log writer at plugin load (Logging.cpp:98–105)", async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { MemoryFilesystem } = await import("@gemrb-js/formats/core/Resources/memory-fs.js");
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	toggleLogging(true);
	await bootEngine({ filesystem, logger: quiet });
	const log = filesystem.files.get("gemrb.log");
	assert.ok(log, "the boot writes <GamePath>/GemRB.log");
	const text = new TextDecoder().decode(log.bytes);
	// a line the boot emits through GemRB's Log() after the writer is attached
	assert.match(text, /\[Core\]: Loading Fonts\.\.\./);
	assert.equal(text.includes("\u001b["), false, "the file writer never emits ANSI color codes");
	toggleLogging(false, true);
});
