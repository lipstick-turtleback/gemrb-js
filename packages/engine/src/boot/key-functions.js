// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What a key of the game's own list does (KeyMap.cpp:120–126).

import { LOG_LEVEL } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { getQuitFlag, QuitFlags, setQuitFlag } from "../core/Interface.js";
import { portraitPanePress, toggleGUIHidden } from "../GUIScripts/CommonWindow.js";
import { isTOB as gameCheckIsTOB } from "../GUIScripts/GameCheck.js";
import * as GUILOADGui from "../GUIScripts/GUILOAD.js";
import { quickSavePressed } from "../GUIScripts/GUISAVE.js";
import * as MessageWindowGui from "../GUIScripts/MessageWindow.js";
import { hasOwnGuiScript, resolveGUIScriptFunction } from "../plugins/GUIScript/ScriptModules.js";

/** @param {object} boot what `bootEngine` has by then */
export function createKeyFunctions(boot) {
	const {
		dictionary,
		game,
		gameType,
		guiHooks,
		guiScriptSvc,
		logger,
		queueLoadGame,
		requestSaveGame,
		runGUIScript,
		saveGames,
		scheduler,
		tokenDictionary,
	} = boot;

	/** The keymap row's module function (KeyMap::ResolveName → Interface's script
	 * dispatch, KeyMap.cpp:120–126: `RunFunction(lookup->moduleName, lookup->function)`).
	 *
	 * Every row takes that path: the engine-owned rows below are the ports of the same
	 * upstream functions, run with the seam arguments boot owns (the save/load boundary,
	 * the game window). After them the generic dispatch asks the script registry
	 * directly — the pre-r1632 hard-coded list is gone (w9-UI-2). The host hook runs
	 * before the generic dispatch because, until the real-CHU-GUI milestone, the host is
	 * the visible path for the windows it owns (rule 13's interim order). A row nothing
	 * can run is logged and reported unhandled (rule 12) — the key itself is still
	 * consumed, exactly like a resolved keymap key upstream. */
	function runKeymapFunction(moduleName, functionName, button = null) {
		if (`${moduleName}.${functionName}`.toLowerCase() === "guisave.quicksavepressed") {
			// GUISAVE.py:153–161 asks GameCheck.IsTOB (GameCheck.py:64–65): worldm25 exists
			// and the start screen's oldgame var (bg2/Start.py:15–31) is 0. An unset var is
			// None upstream (GUIScript.cpp:4060–4064), so without that choice it is not ToB.
			const isTOB = gameCheckIsTOB({
				hasResource: (ref) => scheduler.hasSync(ref, extToType("wmp")),
				getVar: (name) => dictionary.get(name) ?? null,
			});
			const tokens = {
				gameType,
				SetToken: (name, value) => tokenDictionary.set(name, value),
				getVar: (name) => dictionary.get(name) ?? null,
			};
			quickSavePressed(tokens, isTOB, requestSaveGame);
			return true;
		}
		// CommonWindow.py:8–41 — Hide_Interface / Right_Interface rows.
		if (moduleName === "CommonWindow" && functionName === "ToggleGUIHidden") {
			toggleGUIHidden(game);
			return true;
		}
		if (moduleName === "CommonWindow" && functionName === "PortraitPanePress") {
			portraitPanePress(game);
			return true;
		}
		// MessageWindow.py:81–82 — Left_Interface minimizes the options pane.
		if (moduleName === "MessageWindow" && functionName === "ToggleMenuWindow") {
			MessageWindowGui.toggleMenuWindow();
			return true;
		}
		// The host binds the shared (BG2) pages. A game with its own script of that name runs
		// that one: `import GUIMA` finds `GUIScripts/pst` first (GUIScript.cpp:13243–13254), so
		// PST's map button must not open BG2's GUIMAP. The load boundary stays the host's.
		const ownScript = hasOwnGuiScript(gameType, moduleName);
		if (
			(!ownScript || moduleName === "GUILOAD") &&
			guiHooks.runKeymapFunction?.(moduleName, functionName, button) === true
		)
			return true;
		if (`${moduleName}.${functionName}`.toLowerCase() === "guiload.quickloadpressed") {
			// GUILOAD.py:169–175 — the `Quick_Load` keymap row. The host gets the first
			// chance (above): its load boundary is the platform's — the host restarts its
			// session bound to the slot, because the engine's load path replaces a fresh
			// session (r1314). When no host handled it, boot runs the same GUILOAD law over
			// the engine's own Interface calls: StartLoadScreen reaches the script engine
			// exactly as Game::LoadMap does (Game.cpp:872–875), LoadGame queues
			// Interface::SetupLoadGame (Interface.cpp:2505–2509) and EnterGame sets
			// QF_ENTERGAME for HandleFlags (Interface.cpp:816–894).
			GUILOADGui.quickLoadPressed({
				getSaveGames: () => saveGames.getSaveGames(),
				startLoadScreen: () => runGUIScript("LoadScreen", "StartLoadScreen"),
				loadGame: (save) => queueLoadGame(save),
				enterGame: () => setQuitFlag(getQuitFlag() | QuitFlags.ENTERGAME),
			});
			return true;
		}
		// KeyMap.cpp:125–126 — the registry decides: any row whose module/function has a
		// port runs here, resolved through the same alias layer engine dispatch uses.
		// RunPyFunction prints a Python error and keeps going (GUIScript.cpp:13461+), so a
		// failing handler is logged and the key still counts as consumed instead of
		// unwinding the input loop.
		if (resolveGUIScriptFunction(moduleName, functionName, gameType)) {
			try {
				// A clicked control is its callback's argument (PythonCallbacks.h:139, GUIScript.cpp:3000).
				if (button) runGUIScript(moduleName, functionName, guiScriptSvc(), button);
				else runGUIScript(moduleName, functionName);
			} catch (error) {
				logger.event(
					LOG_LEVEL.ERROR,
					"GUIScript",
					{ moduleName, functionName },
					"RunFunction {}::{} failed: {}",
					moduleName,
					functionName,
					error?.message ?? error,
				);
			}
			return true;
		}
		logger.event(
			LOG_LEVEL.WARNING,
			"KeyMap",
			{ moduleName, functionName },
			"keymap function {} has no port consumer",
			`${moduleName}.${functionName}`,
		);
		return false;
	}
	return runKeymapFunction;
}
