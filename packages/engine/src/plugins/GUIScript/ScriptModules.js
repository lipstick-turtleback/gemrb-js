// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart as a file — how the engine finds a GUI script and calls a function of it:
// GUIScript.cpp's search path (:13241–13254), autodetection (:13277–13304) and RunFunction. It knows no game: the folder
// comes from the installation registry and the scripts from GUIScripts/modules.js.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GUI_SCRIPT_GAME_DIR } from "../../data/installations.js";
import { loadFileDict } from "../../GUIScripts/AutodetectCommon.js";
import { AUTODETECT_MODULES, GAME_MODULES, SHARED_MODULES } from "../../GUIScripts/modules.js";
import { addGameTypeHint, autodetectGameType, resetGameTypeHint } from "./GUIScript.js";

/**
 * The runner boot injects into `createGameSources` for `GameType=auto`: list the game path
 * (AutodetectCommon.py:12–19), then run the hints against the mounted game. `HasResource`
 * (GUIScript.cpp:10617–10630) is what finds the probe files a stock install keeps in its BIFs.
 * The hint globals live as long as the process upstream, which runs one game; a host can boot a
 * second game in the same realm, so each vote starts clean.
 *
 * @param {string} gamePath the mount root (`config.GamePath`)
 * @param {import("@gemrb-js/formats/core/ResourceManager.js").ResourceManager} resourceManager the mounted game
 * @returns {string} the detected type, or "" when nothing matched
 */
export function runAutodetect(gamePath, resourceManager) {
	loadFileDict(gamePath ?? "");
	resetGameTypeHint();
	const hintFace = {
		AddGameTypeHint: (type, weight) => addGameTypeHint(type, weight),
		HasResource: (resRef, type, silent) => resourceManager.exists(resRef, type, silent),
	};
	return autodetectGameType(hintFace, Object.values(AUTODETECT_MODULES));
}

/**
 * Resolve a window's module for a game: the game's own table first, the generic one second
 * (the `sys.path` order of GUIScript.cpp:13241–13254). An unknown game type has no table of its own and
 * therefore always lands on the generic one, which is what upstream's directory fallback does.
 *
 * @param {string} gameType `bg2`, `bg2ee`, `iwd2`, `how`, …
 * @param {string} moduleName the window/module name, e.g. `"QuitGame"`
 * @param {object} [overlay] per-game tables (tests inject their own)
 * @returns {object|undefined} the module namespace
 */
export function resolveGuiScriptModule(gameType, moduleName, overlay = GAME_MODULES) {
	const dir = GUI_SCRIPT_GAME_DIR[gameType] ?? gameType;
	return overlay[dir]?.[moduleName] ?? SHARED_MODULES[moduleName];
}

/**
 * Whether the game has a script of its own under this name, in place of the shared one.
 * @param {string} gameType
 * @param {string} moduleName
 * @returns {boolean}
 */
export function hasOwnGuiScript(gameType, moduleName) {
	return resolveGuiScriptModule(gameType, moduleName) !== SHARED_MODULES[moduleName];
}

/** GUIScript.cpp RunFunction resolves Python names; JS ports use lower camel case.
 *
 * Python is case-sensitive and the module dict carries the authored name, so the port
 * needs a rename map: `MenuWindow.AIPress` (MenuWindow.py:277) is exported as
 * `aiPress`. A single-character lowerFirst is not enough — an uppercase acronym run
 * (`AIPress`, `GetGUISpellButtonCount`) would resolve to `aIPress`/`getGUISpellButtonCount`
 * and die (w9-GUISC-28). Resolution order: exact name, lowerFirst (the common
 * `openStoreWindow` shape), then a case-insensitive index built per module. The index
 * is keyed by the module namespace object in a WeakMap, so nothing is retained beyond
 * the module's own lifetime (rule 21). */
const guiScriptNameIndex = new WeakMap();

function indexGUIScriptModule(mod) {
	let index = guiScriptNameIndex.get(mod);
	if (index) return index;
	index = new Map();
	for (const key of Object.keys(mod)) {
		if (typeof mod[key] !== "function") continue;
		const lowered = key.toLowerCase();
		const prior = index.get(lowered);
		// Two exports differing only by case are ambiguous — upstream Python has one
		// name each, so keep the first and let the caller see no resolution otherwise.
		if (prior === undefined) index.set(lowered, key);
		else if (prior !== key) index.set(lowered, null);
	}
	guiScriptNameIndex.set(mod, index);
	return index;
}

/**
 * RunFunction's dispatch rule (Interface.cpp:1964–1972): resolve the module by GameType, then decide
 * what arguments the function receives. `Container`/`MessageWindow` bind their own services, so an
 * argument-less call passes none; every other module gets the `GemRB` facade. `Game` is the exception
 * that needs **both**: `EnterGame` takes none, but `Actions.cpp:3037–3084` runs
 * `Game.CheckKarachUpgrade` with three (globalID, moraleDelta, levelDelta) — dropping them silently
 * made every PST blade upgrade fail, which is why they are forwarded here.
 *
 * Exported so the law is testable without a live Boot.
 */
export function dispatchGuiScriptFunction(
	moduleName,
	fnName,
	gameType = null,
	svc = null,
	...args
) {
	const fn = resolveGUIScriptFunction(moduleName, fnName, gameType);
	if (!fn) {
		// Engine-side refusal (rule 12): Log works headless, hosts project it.
		Log(LogLevel.WARNING, "GUIScript", "RunFunction: {}.{} not available", moduleName, fnName);
		return null;
	}
	// LUCommon.ApplyFeats (Actor.cpp:6259) is the other: it takes the actor id and needs
	// the facade for IDLUCommon.LearnFeatInnates (CHU-94).
	// GUIWORLD.DeathWindow takes the EE GameOver action's text beside the facade.
	if (moduleName === "Game" || moduleName === "LUCommon" || moduleName === "GUIWORLD")
		return fn(svc, ...args);
	const boundModule = moduleName === "Container" || moduleName === "MessageWindow";
	return fn(...(args.length || boundModule ? args : [svc]));
}

/**
 * Whether the armed `Start` (Interface.cpp:408) resolves to a ported module that serves this
 * game. Port addition: upstream always ships the game's own Start.py; a pack whose Start is not
 * ported yet (classic iwd/how) falls back to bg2's, whose `servesGame` refuses. The host uses
 * this to refuse the start flow loudly instead of waiting on a menu that never opens.
 * @param {{ gameType?: string }} svc the GUIScript facade (GameCheck reads gameType, bg2Demo)
 */
export function hasStartFlow(svc) {
	const mod = resolveGuiScriptModule(svc?.gameType ?? "", "Start");
	if (!mod) return false;
	return typeof mod.servesGame === "function" ? mod.servesGame(svc) : true;
}

export function resolveGUIScriptFunction(moduleName, fnName, gameType = null) {
	// The game-aware form is what engine dispatch uses (a window may differ per game); the
	// two-argument form stays for callers that only know a module name (tests, Feats).
	const mod = gameType ? resolveGuiScriptModule(gameType, moduleName) : SHARED_MODULES[moduleName];
	if (!mod) return undefined;
	const direct = mod[fnName] ?? mod[fnName.charAt(0).toLowerCase() + fnName.slice(1)];
	if (direct) return direct;
	const exportName = indexGUIScriptModule(mod).get(String(fnName).toLowerCase());
	return exportName ? mod[exportName] : undefined;
}
