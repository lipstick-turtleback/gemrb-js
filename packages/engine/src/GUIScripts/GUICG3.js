// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG3.py
// Purpose: BG2 character-generation alignment selection window (GUICG 3).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { positionCharGenWin, setPlayerStat, showChoice, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { showHint } from "./Descriptions.js";
import { getKitRowName } from "./GUICommon.js";

/** OnLoad (GUICG3.py:20–56) — the class/kit's permitted alignments from ALIGNMNT. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG3");
	if (!pc || typeof svc.loadWindow !== "function" || typeof svc.setNextScript !== "function") {
		Log(LogLevel.ERROR, "GUICG3", "OnLoad: actor, window or script service is missing");
		return null;
	}
	const tables = getCommonTables();
	const aligns = tables?.Aligns;
	const kitName = getKitRowName(pc, true, -1, tables);
	const alignmentOk = svc.loadTable?.("ALIGNMNT") ?? svc.gameData?.loadTable?.("ALIGNMNT", true);
	if (!aligns || !alignmentOk) {
		Log(LogLevel.ERROR, "GUICG3", "OnLoad: the aligns or ALIGNMNT table is missing");
		return null;
	}
	const alignmentWindow = svc.loadWindow(3, "GUICG");
	if (!alignmentWindow) {
		Log(LogLevel.ERROR, "GUICG3", "OnLoad: GUICG window 3 is unavailable");
		return null;
	}
	positionCharGenWin(alignmentWindow);
	const vars = getGuiDictionary();
	const backButton = alignmentWindow.getControl(13);
	const doneButton = alignmentWindow.getControl(0);
	const textAreaControl = alignmentWindow.getControl(11);
	if (!backButton || !doneButton || !textAreaControl) {
		Log(LogLevel.ERROR, "GUICG3", "OnLoad: GUICG:3 is missing Back, Done or the description");
		alignmentWindow.close();
		return null;
	}

	// AlignmentPress (GUICG3.py:62–67) — the dictionary index becomes the IDS value.
	const alignmentPress = () => {
		const alignment = vars.get("Alignment");
		showHint(textAreaControl, svc.getString(aligns.queryFieldAsStrRef(alignment, 1)), svc);
		doneButton.setDisabled(false);
		vars.set("Alignment", aligns.queryFieldSigned(alignment, 3));
	};
	for (let i = 0; i < 9; i++) {
		const button = alignmentWindow.getControl(i + 2);
		if (!button) {
			Log(LogLevel.ERROR, "GUICG3", "OnLoad: GUICG:3 alignment button {} is missing", i + 2);
			continue;
		}
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.setState(ButtonState.DISABLED);
		button.setText(svc.getString(aligns.queryFieldAsStrRef(i, 0)));
		if (alignmentOk.queryFieldSigned(kitName, aligns.queryField(i, 4)) !== 0) {
			button.setState(ButtonState.UNPRESSED);
			button.setAction(ControlAction.Click, alignmentPress);
			button.bindDictVariable("Alignment", i);
		}
	}
	showChoice(alignmentWindow, "Alignment", -1);

	backButton.setText(svc.getString(15416));
	backButton.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	doneButton.setText(svc.getString(11973));
	doneButton.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault
	showHint(textAreaControl, svc.getString(9602), svc);

	// NextPress (GUICG3.py:72–81).
	doneButton.setAction(ControlAction.Click, () => {
		alignmentWindow.close();
		// save previous stats: alignment
		setPlayerStat(svc, pc, IE.IE_ALIGNMENT, vars.get("Alignment"));
		svc.setNextScript("CharGen5"); // appearance
	});
	// BackPress (GUICG3.py:65–70).
	backButton.setAction(ControlAction.Click, () => {
		alignmentWindow.close();
		vars.set("Alignment", -1); // scrapping the alignment value
		svc.setNextScript("CharGen4");
	});
	doneButton.setDisabled(true);
	alignmentWindow.focus();
	return alignmentWindow;
}
