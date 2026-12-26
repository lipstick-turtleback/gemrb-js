// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GUIFactory.cpp core/GUI/GUIFactory.h
// Purpose: GUIFactory implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { registerScriptableWindow } from "./GUIScriptInterface.js";

/**
 * GUIFactory (core/GUI/GUIFactory.h:24–40) — the abstract loader for GUI windows
 * (and their controls). The concrete importer binds the window pack (a CHU, in
 * this port the CHUImporter class) and the WindowManager that owns the windows.
 * The three load hooks are the plugin's: GetWindow, GetWindowsCount,
 * LoadWindowPack; only CreateWindow lives here.
 */
export class GUIFactory {
	constructor() {
		/** ResRef (ScriptingGroup) of the currently loaded window pack (GUIFactory.h:37). */
		this.winPack = "";
		/** WindowManager* — assigned by SetWindowManager (GUIFactory.h:30); WindowManager
		 * itself takes the factory in its ctor (WindowManager.h:106). */
		this.winmgr = null;
	}

	/** SetWindowManager (GUIFactory.h:30). */
	setWindowManager(manager) {
		this.winmgr = manager;
	}

	/** GetWindow (GUIFactory.h:33) — the plugin scans its loaded pack by window id. */
	getWindow(_id) {
		return null;
	}

	/** GetWindowsCount (GUIFactory.h:35). */
	getWindowsCount() {
		return 0;
	}

	/** LoadWindowPack (GUIFactory.h:37). */
	loadWindowPack(_ref) {
		return false;
	}

	/** CreateWindow (GUIFactory.cpp:14–22) — make a window under the manager and
	 * give it the (windowPack, winId) scripting alias every CHU window carries
	 * (RegisterScriptableWindow, GUIScriptInterface.cpp:81–87). */
	createWindow(winId, frame, scrollbarTemplate = null) {
		const win = this.winmgr?.createWindow(winId, frame, scrollbarTemplate) ?? null;
		if (!win) {
			Log(LogLevel.ERROR, "GUIFactory", "Unable to create window {} (no manager)", winId);
			return null;
		}
		const ref = registerScriptableWindow(win, this.winPack, winId);
		if (!ref) {
			Log(
				LogLevel.DEBUG,
				"GUIFactory",
				"Unable to register window {} from CHU {}",
				winId,
				this.winPack,
			);
		}
		return win;
	}
}
