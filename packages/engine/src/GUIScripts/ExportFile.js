// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ExportFile.py — export-only character generation.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { RESOURCE_DIRECTORY } from "../core/Interface.js";
import { corrects } from "../games/index.js";
import { textAreaListResources } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, slotActor } from "./CharGenCommon.js";
import { isBG1 } from "./GameCheck.js";

/** OnLoad (ExportFile.py:16–44). */
export function onLoad(svc) {
	// BG1 uses its own CharGenCommon.close/jumpTo flow (ExportFile.py:66–79).
	if (isBG1(svc)) {
		Log(LogLevel.WARNING, "ExportFile", "BG1 export navigation requires its chargen flow");
		return null;
	}
	const window = svc.loadWindow(21, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "ExportFile", "GUICG window 21 is unavailable");
		return null;
	}
	if (corrects(svc, "CGPOS-1")) positionCharGenWin(window); // CGPOS-1; upstream leaves it where it opens
	const description = window.getControl(4);
	const list = window.getControl(2);
	const filename = window.getControl(7);
	const done = window.getControl(0);
	const cancel = window.getControl(1);
	if (!description || !list || !filename || !done || !cancel) {
		Log(LogLevel.ERROR, "ExportFile", "GUICG window 21 is missing export controls");
		window.close();
		return null;
	}
	description.setText(svc.getString(10962));
	textAreaListResources(svc.gs, list, RESOURCE_DIRECTORY.CHR_EXPORTS);
	const onNameChange = () => done.setState(ButtonState.UNPRESSED); // ExportFile.py:53–56
	filename.setAction(ControlAction.ValueChange, onNameChange);
	list.setAction(ControlAction.Select, () => {
		filename.setText(list.queryText());
		onNameChange();
	});

	const close = () => {
		window.close();
		const next = svc.GetToken("NextScript");
		if (next) svc.setNextScript(next);
		else Log(LogLevel.ERROR, "ExportFile", "No return script in NextScript");
	};
	done.setText(svc.getString(11973));
	done.setState(ButtonState.DISABLED);
	done.setHotKey(GEM_KEY.RETURN);
	done.setAction(ControlAction.Click, () => {
		const actor = slotActor(svc, "ExportFile");
		if (!actor) return;
		svc.saveCharacter(actor, filename.queryText()); // ExportFile.py:58–70
		close();
	});
	cancel.setText(svc.getString(13727));
	cancel.setHotKey(GEM_KEY.ESCAPE);
	cancel.setAction(ControlAction.Click, close);
	window.displayModal(ModalShadow.None);
	filename.setFocus();
	return window;
}
