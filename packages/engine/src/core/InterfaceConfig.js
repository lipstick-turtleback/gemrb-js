// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/InterfaceConfig.cpp core/InterfaceConfig.h
// Purpose: InterfaceConfig implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/InterfaceConfig.h + core/InterfaceConfig.cpp
// (round 408, wave 8; loaders completed later). CoreSettings holds the engine
// configuration (paths, video/audio, input, gameplay knobs) with the upstream
// defaults; CoreInitializationException signals a fatal config error.
//
// Ported surface: the CoreSettings data shape + exception, plus the whole
// InterfaceConfig.cpp loader surface — loadFromDictionary / loadFromStream /
// loadFromCFG / loadFromArgs (LoadFromArgs/LoadFromDictionary/LoadFromCFG) and
// sanityCheck (SanityCheck), see :118–332. Nothing of InterfaceConfig.cpp is
// left unported. (r1680 W10-UIC-12: this header still called the loaders
// "stage 2" long after they landed.)
//
// Deviations: variables_t / InterfaceConfig are StringMap aliases (the C++
// template aliases collapse). CaseSensitive defaults to the non-WIN32 value
// (true). GemRBPath (GemDataPath()) is host-resolved.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { flushLogs, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { StringMap } from "@gemrb-js/formats/core/Strings/StringMap.js";
import { defaultCDFolders, MAX_CD } from "@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js";

export { MAX_CD };

/** CoreInitializationException (InterfaceConfig.h:28–31). */
export class CoreInitializationException extends Error {
	constructor(message) {
		super(message);
		this.name = "CoreInitializationException";
	}
}

/** GEMRB_STRING (InterfaceConfig.h:20) — the window-title prefix `LoadGemRBINI` compares
 * against and appends " running <WindowTitle>" to (Interface.cpp:1551–1558). GemRB's own
 * define carries the version (`"GemRB v" VERSION_GEMRB`). Port addition (VERNAME-1): this is
 * the port's name, so nobody takes it for the C++ program, and it stays bare: only the
 * version labels need the number. */
export const GEMRB_STRING = "GemRB.js";

/**
 * VERSION_GEMRB (InterfaceConfig.h:18) — the stamp of the pinned upstream checkout the port
 * mirrors (`_refs_/gemrb-master`, the committed oracle backup).
 */
export const VERSION_GEMRB = "0.9.6-git";
// Helpers.cmake:384 — use the /usr install prefix for the default font directory.
const FONTS_DIR = "/usr/share/fonts/TTF";

/** The port's own version, the one a player reads and every package.json carries. It says
 * nothing about upstream's: that is `VERSION_GEMRB`. The one home of the number (VERNAME-1). */
export const VERSION = "1.0.0";

/**
 * GEMRB_VERSION — the module constant the GUI scripts get
 * (GUIScript.cpp:13225 `PyModule_AddStringConstant(pGemRB, "GEMRB_VERSION", GEMRB_STRING)`).
 * Note the upstream mismatch (FA-45): every script that shows the engine version reads
 * `GemRB.Version`, a name the module does not define, so upstream raises AttributeError and
 * its version labels stay empty. The port reads this constant instead.
 */
export const GEMRB_VERSION = `${GEMRB_STRING} v${VERSION}`;

/** CoreSettings (InterfaceConfig.h:37–117) — the struct opens after `variables_t` (:35) and closes at :117; the old `26–104` began at `namespace GemRB {` and stopped inside the field list (W19-S1-03). */
export class CoreSettings {
	constructor() {
		this.GamePath = ".";
		this.GameDataPath = "data";
		this.GameOverridePath = "override";
		this.GameSoundsPath = "sounds";
		this.GameScriptsPath = "scripts";
		this.GamePortraitsPath = "portraits";
		this.GameCharactersPath = "characters";
		this.GameLanguagePath = "lang/en_US";
		this.GameMoviesPath = "movies";
		this.SavePath = "";
		this.CachePath = "Cache2";
		this.CD = Array.from({ length: MAX_CD }, () => []);
		this.ModPath = [];
		this.CustomFontPath = FONTS_DIR;

		this.GemRBPath = ""; // GemDataPath() — host-resolved
		this.AbsoluteGemRBPath = "";
		this.GemRBOverridePath = "";
		this.GemRBUnhardcodedPath = "";
		this.PluginsPath = "";
		this.GUIScriptsPath = "";
		this.CaseSensitive = true; // non-WIN32 default

		this.GameName = GEMRB_STRING; // InterfaceConfig.h:20,65 (version appended by the host)
		this.GameProfile = "gemrb";
		this.GameType = "auto";
		this.Encoding = "default";

		this.GamepadSupport = 1;
		this.GamepadPointerSpeed = 10;
		this.GamepadPointerAccel = 103;
		this.GamepadLDeadZone = 5000;
		this.GamepadRDeadZone = 5000;
		this.NumFingScroll = 2;
		this.NumFingKboard = 3;
		this.NumFingInfo = 2;
		this.MouseFeedback = 0;
		this.EdgeScrollOffset = 5;

		this.Width = 640;
		this.Height = 480;
		this.Bpp = 32;
		this.DrawFPS = false;
		this.CapFPS = 0;
		this.FullScreen = false;
		this.SpriteFoW = false;
		this.debugMode = 0;
		this.Logging = true;
		this.LogColor = -1; // -1 = auto-determine
		this.MaxPartySize = 6; // InterfaceConfig.h:92
		this.GUIEnhancements = 23;
		this.CheatFlag = true; // InterfaceConfig.h:91

		this.KeepCache = false;
		this.MultipleQuickSaves = false;
		this.UseAsLibrary = false;
		this.SaveAsOriginal = 1; // saves in compatible mode
		this.VideoDriverName = "sdl";
		this.AudioDriverName = "openal";
		this.SkipPlugin = "";
		this.DelayPlugin = "";

		this.DoubleClickDelay = 250;
		this.DebugFlags = 0;
		this.ActionRepeatDelay = 250;
		this.TouchInput = -1;
		this.SystemEncoding = "UTF-8";
		this.ScaleQuality = "best";

		this.PathfinderThreadsCount = -1; // -1 = auto-detect
		this.PathfinderMainThreadMode = "immediate";

		this.vars = new StringMap(); // variables_t
	}
}

/**
 * LoadFromDictionary (InterfaceConfig.cpp:154–359) — map config keys onto
 * CoreSettings. The filesystem helpers (fileExists/pathJoin/resolveFilePath/
 * detectPathfinderThreadsCount) and the path-list separator are injected.
 * `hardwareConcurrency` is `std::thread::hardware_concurrency()`: it lives on the host
 * (rule 14), answers 0 when the count is unknown exactly like the C++ call, and is what
 * DetectPathfinderThreadsCount (:28–36) derives its worker count from (W19-S1-05).
 */
export function loadFromDictionary(cfg, services = {}) {
	const config = new CoreSettings();
	const fileExists = services.fileExists ?? (() => false);
	const pathJoin = services.pathJoin ?? ((...p) => p.join("/"));
	const resolveFilePath = services.resolveFilePath ?? ((p) => p);
	const hardwareConcurrency = services.hardwareConcurrency ?? (() => 0);
	const detectThreads =
		services.detectPathfinderThreadsCount ??
		(() => {
			// DetectPathfinderThreadsCount (:28–36): one worker fewer than the hardware threads so
			// the main thread keeps a core, then Clamp(workerThreads, 2, 8) — the floor of 2 is
			// upstream's own ("a single worker can fall behind in NPC-heavy scenes", :24), and the
			// ceiling of 8 covers a full party plus nearby NPCs.
			const hardware = hardwareConcurrency();
			const workers = hardware > 0 ? hardware - 1 : 0;
			return Math.min(8, Math.max(2, workers));
		});
	const pathListSeparator = services.pathListSeparator ?? ":";

	const configInt = (key, field) => {
		if (cfg.contains(key)) {
			const v = Number.parseInt(cfg.get(key), 10) || 0;
			// INT(atoi(...)) casts to the field's type — bool fields become bool.
			config[field] = typeof config[field] === "boolean" ? v !== 0 : v;
			cfg.erase(key);
		}
	};
	const configString = (key, field) => {
		if (cfg.contains(key)) {
			config[field] = cfg.get(key);
			cfg.erase(key);
		}
	};
	const configPath = (key, field, fallback = "") => {
		configString(key, field);
		if (config[field] === "") config[field] = fallback;
		config[field] = resolveFilePath(config[field]);
	};

	configInt("Bpp", "Bpp");
	configInt("CaseSensitive", "CaseSensitive");
	configInt("DoubleClickDelay", "DoubleClickDelay");
	configInt("DrawFPS", "DrawFPS");
	configInt("CapFPS", "CapFPS");
	configInt("FullScreen", "FullScreen");
	configInt("EnableCheatKeys", "CheatFlag");
	configInt("GCDebug", "DebugFlags");
	configInt("GUIEnhancements", "GUIEnhancements");
	configInt("Height", "Height");
	configInt("KeepCache", "KeepCache");
	configInt("MaxPartySize", "MaxPartySize"); // :178
	config.MaxPartySize = Math.min(Math.max(1, config.MaxPartySize), 10); // :179
	configInt("MouseFeedback", "MouseFeedback");
	configInt("MultipleQuickSaves", "MultipleQuickSaves");
	configInt("UseAsLibrary", "UseAsLibrary");
	configInt("RepeatKeyDelay", "ActionRepeatDelay");
	configInt("SaveAsOriginal", "SaveAsOriginal");
	configInt("SpriteFogOfWar", "SpriteFoW");
	configInt("DebugMode", "debugMode");
	configInt("TouchInput", "TouchInput");
	configInt("Width", "Width");
	configInt("EdgeScrollOffset", "EdgeScrollOffset");
	configInt("NumFingScroll", "NumFingScroll");
	configInt("NumFingKboard", "NumFingKboard");
	configInt("NumFingInfo", "NumFingInfo");
	configInt("GamepadSupport", "GamepadSupport");
	configInt("GamepadPointerSpeed", "GamepadPointerSpeed");
	configInt("GamepadPointerAccel", "GamepadPointerAccel");
	configInt("GamepadLDeadZone", "GamepadLDeadZone");
	configInt("GamepadRDeadZone", "GamepadRDeadZone");
	configInt("Logging", "Logging");
	configInt("LogColor", "LogColor");

	configPath("CustomFontPath", "CustomFontPath");
	configPath("GameCharactersPath", "GameCharactersPath");
	configPath("GameDataPath", "GameDataPath");
	configPath("GameOverridePath", "GameOverridePath");
	configPath("GamePortraitsPath", "GamePortraitsPath");
	configPath("GameScriptsPath", "GameScriptsPath");
	configPath("GameSoundsPath", "GameSoundsPath");
	configPath("GameLanguagePath", "GameLanguagePath");
	configPath("GameMoviesPath", "GameMoviesPath");
	configPath("GemRBPath", "GemRBPath");
	configPath("CachePath", "CachePath");
	configString("GameType", "GameType");
	configPath("GUIScriptsPath", "GUIScriptsPath", config.GemRBPath);
	configPath("GamePath", "GamePath");

	// :251–283 — guess GamePath from chitin.key if the configured one is bad.
	let gameFound = true;
	let testPath = pathJoin(config.GamePath, "chitin.key");
	if (!fileExists(testPath)) {
		// :254–256 — the invalid configured path is reported before guessing
		Log(
			LogLevel.WARNING,
			"Interface",
			"Invalid GamePath detected ({}), guessing from the current dir!",
			testPath,
		);
		testPath = pathJoin("..", "chitin.key");
		if (fileExists(testPath)) {
			config.GamePath = "..";
		} else {
			testPath = pathJoin("..", "..", "chitin.key");
			if (fileExists(testPath)) config.GamePath = pathJoin("..", "..");
			else gameFound = false;
		}
	}
	if (!gameFound) {
		Log(LogLevel.WARNING, "Interface", "Invalid GamePath detected, looking for the GemRB demo!"); // :271
		testPath = pathJoin("..", "demo", "chitin.key");
		if (fileExists(testPath)) {
			config.GamePath = pathJoin("..", "demo");
			config.GameType = "demo";
		} else {
			testPath = pathJoin(config.GemRBPath, "demo", "chitin.key");
			if (fileExists(testPath)) {
				config.GamePath = pathJoin(config.GemRBPath, "demo");
				config.GameType = "demo";
			}
		}
	}

	configPath("GemRBOverridePath", "GemRBOverridePath", config.GemRBPath);
	configPath("GemRBUnhardcodedPath", "GemRBUnhardcodedPath", config.GemRBPath);
	configPath("PluginsPath", "PluginsPath", "");
	if (config.PluginsPath === "") config.PluginsPath = pathJoin(config.GemRBPath, "plugins");
	configPath("SavePath", "SavePath", config.GamePath);
	configString("AudioDriver", "AudioDriverName");
	configString("VideoDriver", "VideoDriverName");
	configString("SkipPlugin", "SkipPlugin");
	configString("DelayPlugin", "DelayPlugin");
	configString("Encoding", "Encoding");
	configString("ScaleQuality", "ScaleQuality");

	configInt("PathfinderThreadsCount", "PathfinderThreadsCount");
	// any negative value asks us to pick (:304–310)
	if (config.PathfinderThreadsCount < 0) {
		config.PathfinderThreadsCount = detectThreads();
		Log(
			LogLevel.MESSAGE,
			"Config",
			"Detected {} hardware thread(s), using {} pathfinder worker threads.",
			hardwareConcurrency(),
			config.PathfinderThreadsCount,
		); // :308–309
	}
	const maxPathfinderThreadsCount = 65535; // std::numeric_limits<uint16_t>::max()
	if (config.PathfinderThreadsCount > maxPathfinderThreadsCount) {
		Log(
			LogLevel.WARNING,
			"Config",
			"PathfinderThreadsCount={} is above the maximum of {}, clamping it down.",
			config.PathfinderThreadsCount,
			maxPathfinderThreadsCount,
		); // :313–315
		config.PathfinderThreadsCount = maxPathfinderThreadsCount;
	}
	configString("PathfinderMainThreadMode", "PathfinderMainThreadMode");
	if (
		config.PathfinderMainThreadMode !== "immediate" &&
		config.PathfinderMainThreadMode !== "queued"
	) {
		config.PathfinderMainThreadMode = "immediate";
	}

	// :328–351 — ModPath + CD1..CD6 (Get does not erase, so these also fall
	// through into vars below — kept verbatim).
	const modValue = cfg.getOr("ModPath", "");
	if (modValue.length) config.ModPath = modValue.split(pathListSeparator).map(resolveFilePath);
	for (let i = 0; i < MAX_CD; i++) {
		const keyname = `CD${i + 1}`;
		const value = cfg.getOr(keyname, "");
		if (value.length) {
			config.CD[i] = value.split(pathListSeparator).map(resolveFilePath);
		} else {
			config.CD[i].push(...defaultCDFolders(config.GamePath, config.GameDataPath, i));
		}
	}

	// :353–356 — everything remaining becomes a game variable.
	for (const [key, val] of cfg) config.vars.set(key, Number.parseInt(val, 10) || 0);
	return config;
}

/**
 * LoadFromStream (InterfaceConfig.cpp:42–73) — parse "key = value" CFG lines, skipping blanks
 * and # comments. A line without `=` is upstream's `parts.size() < 2` branch: it is dropped with
 * a WARNING that names the line (and its number), not silently (W19-S1-04, :58–62).
 */
export function loadFromStream(text) {
	const settings = new StringMap();
	let lineno = 0;
	for (const line of text.split(/\r?\n/)) {
		lineno++;
		const pos = line.search(/\S/);
		if (pos === -1 || line[pos] === "#") continue;
		const eq = line.indexOf("=");
		if (eq === -1) {
			Log(LogLevel.WARNING, "Config", "Invalid line {}: {}", lineno, line); // :60–61
			continue;
		}
		settings.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
	}
	return settings;
}

/**
 * LoadFromCFG (InterfaceConfig.cpp:405–413) — read a CFG file. Upstream opens a FileStream and
 * throws CIE("File not found: " + file) when Open fails, after `FlushLogs()` (:408–410); the port
 * injects the reader, so a *missing seam* and a *missing file* are different failures and now say
 * so (W19-S1-04): the seam gap is a wiring defect (rule 12), the empty read is upstream's throw.
 * @param {string} file
 * @param {{ readFile?: (file: string) => string|null, flushLogs?: () => void }} services
 */
export function loadFromCFG(file, services = {}) {
	if (typeof services.readFile !== "function") {
		Log(LogLevel.ERROR, "Config", "LoadFromCFG: no readFile seam is wired; cannot read {}", file);
		throw new CoreInitializationException(`LoadFromCFG: no readFile seam for ${file}`);
	}
	const text = services.readFile(file);
	if (text == null) {
		(services.flushLogs ?? flushLogs)(); // :408 — before the throw
		throw new CoreInitializationException(`File not found: ${file}`);
	}
	return loadFromStream(text);
}

/** LoadFromArgs (InterfaceConfig.cpp:361–403) — CLI parsing. The default-CFG
 * lookup is injected (LoadDefaultCFG is platform path search). */
export function loadFromArgs(argv, services = {}) {
	const settings = new StringMap();
	const argv0 = argv[0] ?? "";
	const lastSlash = Math.max(argv0.lastIndexOf("/"), argv0.lastIndexOf("\\"));
	let appName = argv0;
	if (lastSlash !== -1) {
		appName = argv0.slice(lastSlash + 1);
		settings.set("AbsoluteGemRBPath", argv0.slice(0, lastSlash));
	}
	const merge = (other) => {
		for (const [k, v] of other) settings.set(k, v);
	};
	let loadedCFG = false;
	for (let i = 1; i < argv.length; i++) {
		const arg = argv[i].toLowerCase();
		if (arg === "-c") {
			merge(loadFromCFG(argv[++i], services)); // CLI overrides file
			loadedCFG = true;
		} else if (arg === "-q") {
			settings.set("AudioDriver", "none");
		} else if (arg === "-f") {
			settings.set("FullScreen", "1");
		} else if (arg === "--color") {
			if (i < argv.length - 1) settings.set("LogColor", argv[++i]);
		} else {
			settings.set("GamePath", argv[i]); // assume a path
		}
	}
	if (!loadedCFG) {
		const def = services.loadDefaultCFG?.(appName);
		if (def) merge(def);
	}
	return loadFromDictionary(settings, services);
}

/**
 * SanityCheck (InterfaceConfig.cpp:35–40) — the caller's version must match the core's.
 * Upstream logs an ERROR and keeps going (it does not throw); the port does the same,
 * so a mismatched caller still boots exactly like GemRB does.
 */
export function sanityCheck(ver, expected) {
	if (ver !== expected) {
		Log(
			LogLevel.ERROR,
			"Core",
			"Version check failed: core version {} doesn't match caller's version {}!",
			expected,
			ver,
		); // :37–39
	}
}
