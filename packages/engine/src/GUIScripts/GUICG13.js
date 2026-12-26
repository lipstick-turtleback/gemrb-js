// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/GUICG13.py
// Purpose: Character-generation colour selection over the paperdoll window (GUICG 13).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";

import { positionStepWin, slotActor } from "./CharGenCommon.js";
import { isAnyEE, isBG1, isBG2, isIWD1, isIWD2 } from "./GameCheck.js";
import { colorStatsFromPortrait, openPaperDollWindow, saveStats } from "./PaperDoll.js";

/** OnLoad (GUICG13.py:13–49). */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG13");
	if (!pc) return null;
	let portraitName = svc.GetToken?.("LargePortrait") ?? "";
	portraitName = portraitName.slice(0, portraitName.length - 1);
	const stats = colorStatsFromPortrait(svc, pc, portraitName);
	if (!stats) return null;
	// PaperDoll.py reads the GameCheck attributes as plain svc fields.
	const paperSvc = { ...svc, isBG2: isBG2(svc), isIWD2: isIWD2(svc) };
	const colorWindow = openPaperDollWindow(paperSvc, pc, "GUICG", stats);
	if (!colorWindow) return null;
	positionStepWin(colorWindow, svc, -6);

	// BackPress (GUICG13.py:22–28)
	const backButton = colorWindow.getControl(13);
	backButton?.setText(svc.getString(15416));
	backButton?.setAction(ControlAction.Click, () => {
		if (isBG1(svc)) {
			Log(LogLevel.ERROR, "GUICG13", "BackPress: the BG1 CharGenCommon is not ported");
			return;
		}
		colorWindow.close();
		svc.setNextScript("CharGen7");
	});
	backButton?.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape

	// NextPress (GUICG13.py:35–45)
	const doneButton = colorWindow.getControl(0);
	doneButton?.setText(svc.getString(11973));
	doneButton?.setAction(ControlAction.Click, () => {
		colorWindow.close();
		saveStats(stats, pc, svc.hasFeature ?? null);
		if (isBG1(svc)) {
			Log(LogLevel.ERROR, "GUICG13", "NextPress: the BG1 CharGenCommon is not ported");
			return;
		}
		svc.setNextScript("GUICG19"); // sounds
	});
	return colorWindow;
}
