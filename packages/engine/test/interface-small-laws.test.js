// SPDX-License-Identifier: GPL-2.0-or-later
// Verification batch: the small Interface.cpp members that were transcribed but never
// exercised — the MsgSys alias casts (Interface.cpp:3024–3032), LoadProgress (:3116–3133),
// DisableGameControl (:3625–3629), GetMaximumAbility (:3950–3953) with its LoadGemRBINI
// source (:1581), SetNextScript (:4238–4242), ApplyTooltipDelay (:4259–4276),
// PlayingMovie (:4278–4282), LoadInitialValues (:1855–1885), StupidityDetector
// (:3084–3114) and SaveConfig (:2384–2425).
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { ControlType } from "../src/core/GUI/Control.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { Progressbar } from "../src/core/GUI/Progressbar.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { CursorFeedback, WindowManager } from "../src/core/GUI/WindowManager.js";
import {
	applyEnhancedEditionDefaults,
	applyTooltipDelay,
	consumeNextScript,
	disableGameControl,
	getMaximumAbility,
	getMessageLabel,
	getMessageTextArea,
	getNextScript,
	getQuitFlag,
	loadGemRBFeatures,
	loadInitialValues,
	loadProgress,
	playingMovie,
	QuitFlags,
	saveConfig,
	setNextScript,
	setQuitFlag,
	stupidityDetector,
} from "../src/core/Interface.js";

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

/** A PST var.var record: 40-byte name block (6-byte scope, two spaces, 32-byte name)
 * plus a dword value (Interface.cpp:1866–1884). */
function varRecord(scope, name, value) {
	const head = `${scope.padEnd(6).slice(0, 6)}  ${name.padEnd(32).slice(0, 32)}`;
	assert.equal(head.length, 40);
	const bytes = new Uint8Array(44);
	bytes.set(new TextEncoder().encode(head), 0);
	new DataView(bytes.buffer).setUint32(40, value, true);
	return bytes;
}

function iniFor(values) {
	return {
		getKeyAsBool: (tag, key, def) => values[key] ?? def,
		getKeyAsInt: (tag, key, def) => values[key] ?? def,
		getKeyAsString: (tag, key, def) => values[key] ?? def ?? "",
	};
}

test("GetMessageLabel/GetMessageTextArea cast the MsgSys aliases like GetControl<T> (Interface.cpp:3024–3032)", () => {
	const label = new Label(new Region(0, 0, 100, 10));
	const area = new TextArea(new Region(0, 0, 100, 40));
	viewAddAlias(area, "MsgSys", 0);
	viewAddAlias(label, "MsgSys", 1);
	assert.equal(getMessageLabel(), label);
	assert.equal(getMessageTextArea(), area, "which defaults to 0 (Interface.h:426)");
	assert.equal(getMessageTextArea(1), null, "alias 1 is a Label, not a TextArea");
	assert.equal(getMessageTextArea(7), null, "an unregistered alias is a miss");

	// A mis-aliased MsgSys 1 is reported instead of being handed out (rule 12).
	const bar = new Progressbar(new Region(0, 0, 50, 8));
	viewAddAlias(bar, "MsgSys", 1, true);
	const logged = captureLogs(() => getMessageLabel());
	assert.equal(logged.result, null);
	assert.ok(
		logged.lines.some((line) => line.includes("MsgSys")),
		"the wrong alias is logged",
	);
	assert.equal(bar.ControlType, ControlType.PROGRESSBAR);
});

test("LoadProgress restores the cursor feedback, fills LOAD_PROG and disables at 100 (Interface.cpp:3116–3133)", () => {
	const bar = new Progressbar(new Region(0, 0, 80, 8));
	viewAddAlias(bar, "LOAD_PROG", 0);
	const calls = [];
	const winmgr = {
		setCursorFeedback(mode) {
			calls.push(["feedback", mode]);
			return CursorFeedback.MOUSE_WAIT;
		},
		drawWindows() {
			calls.push(["draw"]);
		},
	};
	const video = {
		swapBuffers() {
			calls.push(["swap"]);
		},
	};
	loadProgress(40, { winmgr, video });
	assert.deepEqual(calls, [
		["feedback", CursorFeedback.MOUSE_NONE],
		["draw"],
		["feedback", CursorFeedback.MOUSE_WAIT],
		["swap"],
	]);
	assert.equal(bar.getValue(), 40);
	assert.equal(bar.isDisabled(), false);

	calls.length = 0;
	loadProgress(100, { winmgr, video });
	assert.equal(bar.getValue(), 100);
	assert.equal(
		bar.isDisabled(),
		true,
		"a finished load screen disables its callback (Interface.cpp:3131)",
	);

	// UseAsLibrary is the upstream early return; the library host draws nothing.
	calls.length = 0;
	loadProgress(50, { useAsLibrary: true, winmgr, video });
	assert.deepEqual(calls, []);

	const missing = captureLogs(() => loadProgress(10, {}));
	assert.ok(
		missing.lines.some((line) => line.includes("seam unavailable")),
		"rule 12",
	);
});

test("DisableGameControl toggles IgnoreEvents and stays out of cutscenes (Interface.cpp:3625–3629)", () => {
	const view = new View(new Region(0, 0, 10, 10));
	disableGameControl(true, { gameControl: view });
	assert.ok(view.flags & ViewFlags.IgnoreEvents);
	disableGameControl(false, { gameControl: view });
	assert.ok(!(view.flags & ViewFlags.IgnoreEvents));

	disableGameControl(true, { gameControl: view, inCutSceneMode: true });
	assert.ok(!(view.flags & ViewFlags.IgnoreEvents), "InCutSceneMode refuses (Interface.cpp:3627)");
	disableGameControl(true, { gameControl: null });
	assert.ok(!(view.flags & ViewFlags.IgnoreEvents), "no game control is a no-op");
});

test("GetMaximumAbility is the [resources] MaximumAbility key, default 25 (Interface.cpp:1581, 3950–3953)", () => {
	loadGemRBFeatures(iniFor({}));
	assert.equal(getMaximumAbility(), 25, "upstream default");
	loadGemRBFeatures(iniFor({ MaximumAbility: 50 }));
	assert.equal(getMaximumAbility(), 50);
});

test("SetNextScript records the script and raises QF_CHANGESCRIPT once (Interface.cpp:4238–4242)", () => {
	setQuitFlag(QuitFlags.NORMAL);
	setNextScript("Start");
	assert.equal(getNextScript(), "Start");
	assert.ok(getQuitFlag() & QuitFlags.CHANGESCRIPT);
	assert.equal(consumeNextScript(), "Start");
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, 0, "the loop consumes the flag");
	assert.equal(consumeNextScript(), null, "consumed once");
});

test("ApplyTooltipDelay: BG2 ladder ×25 with 100 = never; PST ladder ×21 with 119 = never (Interface.cpp:4259–4276)", () => {
	const dict = new Map([["Tooltips", 4]]);
	applyTooltipDelay(() => false, dict);
	assert.equal(WindowManager.ToolTipDelay, 100);
	applyTooltipDelay(() => true, dict);
	assert.equal(WindowManager.ToolTipDelay, 84, "PST multiplies by 21");

	dict.set("Tooltips", 100);
	applyTooltipDelay(() => false, dict);
	assert.equal(WindowManager.ToolTipDelay, 0x7fffffff, "the top BG2 value means never");
	dict.set("Tooltips", 118);
	applyTooltipDelay(() => true, dict);
	assert.equal(WindowManager.ToolTipDelay, 118 * 21, "118 is still a delay on PST");
	dict.set("Tooltips", 119);
	applyTooltipDelay(() => true, dict);
	assert.equal(WindowManager.ToolTipDelay, 0x7fffffff, "119 is the PST never value");

	const missing = captureLogs(() => applyTooltipDelay(null));
	assert.ok(
		missing.lines.some((line) => line.includes("ApplyTooltipDelay")),
		"rule 12",
	);
});

test("PlayingMovie is false without a player and otherwise the player's state (Interface.cpp:4278–4282)", () => {
	assert.equal(playingMovie(null), false);
	let playing = true;
	assert.equal(playingMovie({ isPlayingNow: () => playing }), true);
	playing = false;
	assert.equal(playingMovie({ isPlayingNow: () => playing }), false);
	const logged = captureLogs(() => playingMovie({}));
	assert.equal(logged.result, false);
	assert.ok(
		logged.lines.some((line) => line.includes("movie state")),
		"rule 12",
	);
});

test("LoadInitialValues reads PST var.var: header dropped, scope filtered, names uppercased (Interface.cpp:1855–1885)", () => {
	const fs = new MemoryFilesystem();
	fs.addFile(
		"game/var.var",
		new Uint8Array([
			...varRecord("HEADER", "ignored", 1),
			...varRecord("GLOBAL", "myvar", 42),
			...varRecord("GLOBAL", "other", 7),
			...varRecord("LOCAL", "localscope", 99),
		]),
	);
	setPlatformFilesystem(fs);
	try {
		const map = new Map();
		loadInitialValues("GLOBAL", map, { config: { GamePath: "game" } });
		assert.deepEqual(
			[...map.entries()],
			[
				["MYVAR", 42],
				["OTHER", 7],
			],
		);
		assert.ok(!map.has("LOCALSCOPE"), "a record of another scope is skipped");

		const noFile = new Map();
		const logged = captureLogs(() =>
			loadInitialValues("GLOBAL", noFile, { config: { GamePath: "nowhere" } }),
		);
		assert.equal(noFile.size, 0);
		assert.ok(
			logged.lines.some((line) => line.includes("var.var")),
			"rule 12",
		);
	} finally {
		setPlatformFilesystem(null);
	}
});

test("StupidityDetector rejects subdirectories and executables, accepts a clean or empty cache (Interface.cpp:3084–3114)", () => {
	const fs = new MemoryFilesystem();
	fs.addFile("cache/baldur.sav", "x");
	fs.addFile("cache/areas.blb", "x");
	fs.makeDirectorySync("cache/nested");
	setPlatformFilesystem(fs);
	try {
		const dirs = captureLogs(() => stupidityDetector("cache"));
		assert.equal(dirs.result, true, "a subdirectory disqualifies the path");
		assert.ok(
			dirs.lines.some((line) => line.includes("nested")),
			"the offender is named",
		);

		fs.addFile("exe-cache/tool.exe", "x");
		const exes = captureLogs(() => stupidityDetector("exe-cache"));
		assert.equal(exes.result, true, "an alien executable disqualifies the path");
		assert.ok(exes.lines.some((line) => line.includes("tool.exe")));

		fs.addFile("clean/README.txt", "x");
		fs.addFile("clean/.hidden", "x");
		assert.equal(captureLogs(() => stupidityDetector("clean")).result, false);

		// POSIX readdir always yields "." and ".." for an existing directory, so an
		// empty cache is a valid cache — not "cannot open".
		fs.makeDirectorySync("empty-dir");
		assert.equal(captureLogs(() => stupidityDetector("empty-dir")).result, false);

		const gone = captureLogs(() => stupidityDetector("no-such-cache"));
		assert.equal(gone.result, true);
		assert.ok(
			gone.lines.some((line) => line.includes("cannot open")),
			"rule 12",
		);
	} finally {
		setPlatformFilesystem(null);
	}
});

test("SaveConfig writes gem-<INIConfig> to GamePath, falls back to SavePath and dumps the defaults (Interface.cpp:2384–2425)", () => {
	const opened = [];
	class FakeStream {
		constructor() {
			this.bytes = null;
			opened.push(this);
		}
		create(path) {
			this.path = path;
			return !path.startsWith("/unwritable");
		}
		write(bytes) {
			this.bytes = bytes;
			return bytes.length;
		}
		close() {}
	}
	const defaults = parseDefaults("[game]\nTooltips = 25\nGore = 1\n[misc]\nWidth = 800\n");
	const vars = new Map([
		["Tooltips", 50],
		["Gore", 0],
		["Width", 1024],
	]);

	assert.equal(
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary: vars,
			defaults,
			fileStream: FakeStream,
		}),
		true,
	);
	assert.equal(
		opened[0].path,
		"/game/gem-baldur.ini",
		"the gem- prefix is added (Interface.cpp:2390)",
	);
	assert.equal(
		new TextDecoder().decode(opened[0].bytes),
		"[game]\nTooltips = 50\nGore = 0\n[misc]\nWidth = 1024\n",
		"the defaults INI drives groups and keys, the dictionary drives values",
	);

	opened.length = 0;
	assert.equal(
		saveConfig({
			config: { GamePath: "/unwritable/game", SavePath: "/save" },
			dictionary: vars,
			defaults,
			fileStream: FakeStream,
		}),
		true,
	);
	assert.equal(opened.length, 1, "one stream retried on SavePath (Interface.cpp:2394–2401)");
	assert.equal(opened[0].path, "/save/gem-baldur.ini");

	opened.length = 0;
	const bothFailed = captureLogs(() =>
		saveConfig({
			config: { GamePath: "/unwritable/game", SavePath: "/unwritable/save" },
			dictionary: vars,
			defaults,
			fileStream: FakeStream,
		}),
	);
	assert.equal(
		bothFailed.result,
		false,
		"both creates failing refuses the save (Interface.cpp:2398–2401)",
	);
	assert.ok(
		bothFailed.lines.some((line) => line.includes("cannot create")),
		"rule 12",
	);

	opened.length = 0;
	const noDefaults = captureLogs(() =>
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary: vars,
			defaults: null,
			fileStream: FakeStream,
		}),
	);
	// W19-S1-02: the refusal is a refusal — nothing is created, so a user's INI survives, and
	// the caller learns that nothing persisted (upstream returns true after truncating, :2418–2421).
	assert.equal(noDefaults.result, false, "no defaults means nothing was written");
	assert.equal(opened.length, 0, "the target is never opened, so it is not truncated");
	assert.ok(
		noDefaults.lines.some((line) => line.includes("Unable to open GemRB defaults")),
		"Interface.cpp:2419 ERROR ported (rule 12)",
	);

	opened.length = 0;
	const missingVar = captureLogs(() =>
		saveConfig({
			config: { GamePath: "/game", SavePath: "/save" },
			dictionary: new Map([["Tooltips", 1]]),
			defaults: parseDefaults("[game]\nTooltips = 25\nUnknown = 3\n"),
			fileStream: FakeStream,
		}),
	);
	assert.equal(missingVar.result, true);
	assert.ok(
		missingVar.lines.some((line) => line.includes("Unknown")),
		"rule 12 names it",
	);
	assert.equal(
		new TextDecoder().decode(opened[0].bytes),
		"[game]\nTooltips = 1\n",
		"the unknown key is skipped, not written as undefined",
	);
});

/** The `defaults` INI resource (Interface.cpp:2399–2401) as an IniFile-shaped seam. */
function parseDefaults(text) {
	return {
		tags: text
			.split("\n")
			.reduce((groups, line) => {
				if (line.startsWith("[")) {
					groups.push({ name: line.slice(1, -1), keys: [] });
				} else if (groups.length && line.includes("=")) {
					groups.at(-1).keys.push(line.split("=")[0].trim());
				}
				return groups;
			}, [])
			.map((group) => ({
				getName: () => group.name,
				kvMap: new Map(group.keys.map((key) => [key, ""])),
			})),
	};
}

test("SHADOW-1: the Enhanced Editions draw half transparent shadows, the classic games ask", () => {
	const ee = new Map([["Translucent Shadows", 0]]);
	applyEnhancedEditionDefaults((flag) => flag === GFFlags.HAS_EE_EFFECTS, ee);
	assert.equal(ee.get("Translucent Shadows"), 1);
	const classic = new Map([["Translucent Shadows", 0]]);
	applyEnhancedEditionDefaults(() => false, classic);
	assert.equal(classic.get("Translucent Shadows"), 0);
});
