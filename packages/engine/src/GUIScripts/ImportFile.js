// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/ImportFile.py — import an exported character.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { RESOURCE_DIRECTORY } from "../core/Interface.js";
import { corrects, textRef } from "../games/index.js";
import { getPlayerPortrait, textAreaListResources } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin } from "./CharGenCommon.js";
import { deleteControl } from "./GUIClasses.js";

/** Common controls in the two authored import scripts (ImportFile.py:13–38, ImportGame.py:12–36). */
export function loadImportWindow(svc, owner, helpRef) {
	const window = svc.loadWindow(20, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, owner, "GUICG window 20 is unavailable");
		return null;
	}
	positionCharGenWin(window);
	const list = window.getControl(2);
	const help = window.getControl(4);
	const done = window.getControl(0);
	const back = window.getControl(1);
	if (!list || !help || !done || !back) {
		Log(LogLevel.ERROR, owner, "GUICG window 20 is missing its import controls");
		window.close();
		return null;
	}
	// Port deviation (rule 25; IMPORT-SPARE-1): BG1:EE's file has a third button that nothing uses or names.
	if (corrects(svc, "IMPORT-SPARE-1")) deleteControl(window, 6, owner);
	help.setText(svc.getString(helpRef));
	done.setText(svc.getString(textRef(svc, 2610)));
	done.setDisabled(true);
	done.setHotKey(GEM_KEY.RETURN);
	back.setText(svc.getString(15416));
	back.setHotKey(GEM_KEY.ESCAPE);
	back.setAction(ControlAction.Click, () => {
		window.close();
		svc.setNextScript("CharGen");
	});
	return { window, list, done };
}

export function onLoad(svc) {
	const controls = loadImportWindow(svc, "ImportFile", 10963);
	if (!controls) return null;
	const { window, list, done } = controls;
	textAreaListResources(svc.gs, list, RESOURCE_DIRECTORY.CHR_EXPORTS);
	list.setAction(ControlAction.Select, () => done.setDisabled(false));
	done.setAction(ControlAction.Click, () => {
		const file = list.queryText();
		const slot = svc.getVar("Slot");
		// ImportFile.py:45–58 loads the selected export into the existing slot.
		if (!file || !Number.isInteger(slot) || svc.createPlayer(file, slot | 0x8000, 1, 11) < 0) {
			Log(LogLevel.ERROR, "ImportFile", "Could not import '{}' into slot {}", file, slot);
			return;
		}
		const actor = svc.getPlayer(slot);
		if (!actor) {
			Log(
				LogLevel.ERROR,
				"ImportFile",
				"Imported character '{}' is missing from slot {}",
				file,
				slot,
			);
			return;
		}
		svc.SetToken("CHARNAME", actor.getShortName());
		window.close();
		const small = getPlayerPortrait(svc.gs, slot, 1).ResRef;
		svc.SetToken("SmallPortrait", small);
		svc.SetToken("LargePortrait", `${small.slice(0, -1)}M`);
		svc.setNextScript("CharGen7");
		svc.setVar("ImportedChar", 1);
	});
	window.focus();
	return window;
}
