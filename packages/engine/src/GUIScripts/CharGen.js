// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGen.py
// Purpose: BG2 character generation entry: reset choices, create the charbase actor, show step 1.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { CREVersion } from "../core/versions.js";
import { displayOverview } from "./CharGenCommon.js";

/** OnLoad (CharGen.py:10–24). `GUICommonWindows.PortraitWindow = None` has no
 * counterpart: the port keeps no PortraitWindow module global (the HUD portrait
 * pane is rebuilt on game entry). */
export function onLoad(svc) {
	if (typeof svc?.setVar !== "function" || typeof svc?.createPlayer !== "function") {
		Log(LogLevel.ERROR, "CharGen", "OnLoad: variable or CreatePlayer service is missing");
		return null;
	}
	svc.setVar("Gender", 0); // gender
	svc.setVar("Race", 0); // race
	svc.setVar("Class", 0); // class
	svc.setVar("Class Kit", 0); // class
	svc.setVar("Alignment", null); // alignment

	const myChar = svc.getVar("Slot");
	if (svc.createPlayer("charbase", myChar | 0x8000, 0, CREVersion.V1_1) < 0) {
		// GemRB_CreatePlayer raises "File not found!" (GUIScript.cpp:5341–5343).
		Log(LogLevel.ERROR, "CharGen", "OnLoad: CreatePlayer(charbase, {}) failed", myChar);
		return null;
	}
	svc.setVar("ImportedChar", 0);
	return displayOverview(1, svc);
}
