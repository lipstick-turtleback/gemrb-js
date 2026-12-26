// InitializeVarsWithINI (Interface.cpp:2308–2377) — defaults.ini seeding with cfg
// priority, the special cases, and the resolution fallback.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { initializeVarsWithINI } from "../src/core/Interface.js";

const DEFAULTS = `; vendored defaults.ini slice
[Program Options]
GUIEnhancements = 63
Resolution = 800

[Game Options]
Cheats = 1
Darkvision = 0
Infravision = 1
Keyboard Scroll Speed = 64
`;

class StubStream {
	constructor(lines) {
		this.lines = lines;
		this.i = 0;
	}
	open() {
		return true;
	}
	readLine() {
		return this.i < this.lines.length ? this.lines[this.i++] : null;
	}
}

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

function mkConfig() {
	return { Width: 0, Height: 0, GUIEnhancements: 23, CheatFlag: false, AudioDriverName: "openal" };
}

test("defaults.ini seeds the dictionary; existing keys keep priority (:2338)", () => {
	const dictionary = new Map([["Keyboard Scroll Speed", 99]]);
	const config = mkConfig();
	const { lines } = captureLogs(() =>
		initializeVarsWithINI({ dictionary, config, defaultsText: DEFAULTS }),
	);
	assert.equal(dictionary.get("Keyboard Scroll Speed"), 99, "cfg priority");
	assert.equal(dictionary.get("GUIEnhancements"), 63);
	assert.ok(lines.some((l) => l.includes("Using resolution 800x600")));
});

test("Darkvision=0 copies Infravision=0 (:2365–2367)", () => {
	const dictionary = new Map();
	const config = mkConfig();
	captureLogs(() => initializeVarsWithINI({ dictionary, config, defaultsText: DEFAULTS }));
	assert.equal(dictionary.get("Infravision"), 0);
});

test("Cheats=1 enables the cheat keys (:2355–2357, Interface.h:705)", () => {
	const dictionary = new Map();
	const config = mkConfig();
	captureLogs(() => initializeVarsWithINI({ dictionary, config, defaultsText: DEFAULTS }));
	assert.equal(config.CheatFlag, true);
});

test("a missing defaults.ini warns and falls back to the user INI (:2345–2348)", () => {
	const dictionary = new Map();
	const config = mkConfig();
	const { lines, result } = captureLogs(() =>
		initializeVarsWithINI({
			dictionary,
			config,
			defaultsText: null,
			iniFileName: "game.ini",
			fileStream: class extends StubStream {
				constructor() {
					super(["[Game Options]", "Infravision = 0"]);
				}
			},
		}),
	);
	assert.ok(lines.some((l) => l.includes("Unable to load GemRB default values.")));
	assert.equal(result, true);
	assert.equal(dictionary.get("Infravision"), 0);
});

test("an unreadable user INI warns but keeps the GemRB defaults (:2320–2324)", () => {
	const dictionary = new Map();
	const config = mkConfig();
	const { lines } = captureLogs(() =>
		initializeVarsWithINI({
			dictionary,
			config,
			defaultsText: DEFAULTS,
			iniFileName: "missing.ini",
			fileStream: class {
				open() {
					return false;
				}
			},
		}),
	);
	assert.ok(lines.some((l) => l.includes("Unable to read defaults from 'missing.ini'")));
	assert.equal(
		dictionary.get("Infravision"),
		0,
		"defaults.ini seeds, then Darkvision=0 copies 0 (:2366)",
	);
});

test("resolution falls back to Program Options Resolution at 4:3 (:2369–2374)", () => {
	const dictionary = new Map();
	const config = mkConfig();
	const { lines } = captureLogs(() =>
		initializeVarsWithINI({ dictionary, config, defaultsText: DEFAULTS }),
	);
	assert.equal(config.Width, 800);
	assert.equal(config.Height, 600, "0.75 * width, truncated like C++ int assignment");
	assert.ok(lines.some((l) => l.includes("Using resolution 800x600")));
});
