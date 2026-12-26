// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG5.py
// Purpose: BG2 character-generation name entry window (GUICG 5).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow } from "../core/GUI/Window.js";

/** OnLoad (GUICG5.py:17–40) — a modal name field that stores the CHARNAME token. */
export function onLoad(svc) {
	if (typeof svc?.loadWindow !== "function" || typeof svc.setNextScript !== "function") {
		Log(LogLevel.ERROR, "GUICG5", "OnLoad: window or script service is missing");
		return null;
	}
	const nameWindow = svc.loadWindow(5, "GUICG");
	if (!nameWindow) {
		Log(LogLevel.ERROR, "GUICG5", "OnLoad: GUICG window 5 is unavailable");
		return null;
	}
	const backButton = nameWindow.getControl(3);
	const doneButton = nameWindow.getControl(0);
	const nameField = nameWindow.getControl(2);
	if (!backButton || !doneButton || typeof nameField?.queryText !== "function") {
		Log(LogLevel.ERROR, "GUICG5", "OnLoad: GUICG:5 is missing Back, Done or the name field");
		nameWindow.close();
		return null;
	}
	backButton.setText(svc.getString(15416));
	backButton.setAction(ControlAction.Click, () => nameWindow.close());

	doneButton.setText(svc.getString(11973));
	doneButton.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault
	doneButton.setDisabled(true);

	// EditChange (GUICG5.py:52–58).
	const editChange = () => doneButton.setDisabled(nameField.queryText().length === 0);
	nameField.setText(svc.GetToken?.("CHARNAME") ?? "");
	editChange();

	// NextPress (GUICG5.py:41–49).
	doneButton.setAction(ControlAction.Click, () => {
		const name = nameField.queryText();
		// check length? seems like a good idea to store it here for the time being
		svc.SetToken?.("CHARNAME", name);
		nameWindow.close();
		svc.setNextScript("CharGen9");
	});
	nameField.setAction(ControlAction.ValueChange, editChange);

	nameWindow.displayModal(ModalShadow.Gray);
	nameField.setFocus();
	return nameWindow;
}
