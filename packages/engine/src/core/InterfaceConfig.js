// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/InterfaceConfig.cpp core/InterfaceConfig.h
// Purpose: InterfaceConfig implementation for core engine behavior.
// Readiness: 0% (not-started) / 40% (partial)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the data shapes in GemRB core/InterfaceConfig.h
// (round 408, wave 8 — partial). CoreSettings holds the engine configuration
// (paths, video/audio, input, gameplay knobs) with the upstream defaults;
// CoreInitializationException signals a fatal config error.
//
// Stage: the CoreSettings data shape + exception are ported. The loaders
// (LoadFromArgs/LoadFromDictionary/LoadFromCFG) and SanityCheck are in
// InterfaceConfig.cpp — stage 2.
//
// Deviations: variables_t / InterfaceConfig are StringMap aliases (the C++
// template aliases collapse). CaseSensitive defaults to the non-WIN32 value
// (true). GemRBPath (GemDataPath()) is host-resolved.

import { StringMap } from "./Strings/StringMap.js";

// MAX_CD (InterfaceConfig.h:24).
export const MAX_CD = 6;

/** CoreInitializationException (InterfaceConfig.h:13–16). */
export class CoreInitializationException extends Error {
	constructor(message) {
		super(message);
		this.name = "CoreInitializationException";
	}
}

/** CoreSettings (InterfaceConfig.h:26–104). */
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
		this.CachePath = "./Cache2";
		this.CD = Array.from({ length: MAX_CD }, () => []);
		this.ModPath = [];
		this.CustomFontPath = "/usr/share/fonts/TTF";

		this.GemRBPath = ""; // GemDataPath() — host-resolved
		this.AbsoluteGemRBPath = "";
		this.GemRBOverridePath = "";
		this.GemRBUnhardcodedPath = "";
		this.PluginsPath = "";
		this.GUIScriptsPath = "";
		this.CaseSensitive = true; // non-WIN32 default

		this.GameName = "GemRB"; // GEMRB_STRING (version appended by host)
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
		this.MaxPartySize = 6;
		this.GUIEnhancements = 23;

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
