// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG10.py
// Purpose: BG2 character-generation multiclass selection window (GUICG 10).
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
import { setSprites } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, setPlayerStat, showChoice, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { showHint } from "./Descriptions.js";
import { setClass } from "./GUICG2.js";
import { createButton, createScrollBar } from "./GUIClasses.js";
import { getClassRowName, getRaceRowName } from "./GUICommon.js";

/** OnLoad (GUICG10.py:21–72) — the race's multiclass rows, scrolled past eleven. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG10");
	const tables = getCommonTables();
	if (!pc || typeof svc.loadWindow !== "function" || typeof svc.setNextScript !== "function") {
		Log(LogLevel.ERROR, "GUICG10", "OnLoad: actor, window or script service is missing");
		return null;
	}
	const classRaceTable = svc.loadTable?.("clsrcreq") ?? svc.gameData?.loadTable?.("clsrcreq", true);
	if (!tables?.Classes || !tables.ClassText || !classRaceTable) {
		Log(LogLevel.ERROR, "GUICG10", "OnLoad: classes, clastext or clsrcreq is missing");
		return null;
	}
	const classWindow = svc.loadWindow(10, "GUICG");
	if (!classWindow) {
		Log(LogLevel.ERROR, "GUICG10", "OnLoad: GUICG window 10 is unavailable");
		return null;
	}
	positionCharGenWin(classWindow);
	const vars = getGuiDictionary();
	const { Classes, ClassText } = tables;
	const classCount = Classes.getRowCount() + 1;
	const raceName = getRaceRowName(pc, -1, tables);

	const mcRowIndices = [];
	for (let i = 1; i < classCount; i++) {
		const className = Classes.getRowName(i - 1);
		const allowed = classRaceTable.queryFieldSigned(className, raceName);
		if (Classes.queryFieldSigned(className, "MULTI") === 0) continue; // not a multiclass
		mcRowIndices.push([i - 1, allowed]);
	}

	let buttonCount = 10;
	if (mcRowIndices.length > 10) {
		// add another button, there's another slot left
		const extramc = createButton(classWindow, 15, 18, 250, 271, 20, svc);
		extramc.setState(ButtonState.DISABLED);
		extramc.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		setSprites(svc, extramc, "GUICGBC", 0, 0, 1, 2, 3);
		buttonCount = 11;
	}
	if (mcRowIndices.length > 11) {
		// bah, also add a scrollbar
		const scrollBar = createScrollBar(
			classWindow,
			1000,
			{ x: 290, y: 50, w: 16, h: 220 },
			"GUISCRCW",
			svc,
		);
		if (scrollBar) {
			scrollBar.bindDictVariable("TopIndex", 0, [0, mcRowIndices.length - 11]);
			scrollBar.setAction(ControlAction.ValueChange, redrawMCs);
			classWindow.setEventProxy(scrollBar);
		}
	}

	const backButton = classWindow.getControl(14);
	const doneButton = classWindow.getControl(0);
	const textAreaControl = classWindow.getControl(12);
	if (!backButton || !doneButton || !textAreaControl) {
		Log(LogLevel.ERROR, "GUICG10", "OnLoad: GUICG:10 is missing Back, Done or the description");
		classWindow.close();
		return null;
	}
	backButton.setText(svc.getString(15416));
	backButton.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	doneButton.setText(svc.getString(11973));
	doneButton.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault
	showHint(textAreaControl, svc.getString(17244), svc);

	// NextPress (GUICG10.py:88–99).
	doneButton.setAction(ControlAction.Click, () => {
		setClass(pc, svc);
		classWindow.close();
		// find the class from the class table
		const className = getClassRowName((vars.get("Class") ?? 0) - 1, "index", tables);
		setPlayerStat(svc, pc, IE.IE_CLASS, ClassText.queryFieldSigned(className, "CLASSID"));
		svc.setNextScript("CharGen4"); // alignment
	});
	// BackPress (GUICG10.py:81–86).
	backButton.setAction(ControlAction.Click, () => {
		vars.set("Class", 0); // scrapping it
		classWindow.close();
		svc.setNextScript("GUICG2");
	});
	doneButton.setDisabled(true);
	vars.set("Class", 0); // LASTPICK-1
	redrawMCs();
	classWindow.focus();
	return classWindow;

	// ClassPress (GUICG10.py:74–80).
	function classPress() {
		setClass(pc, svc);
		const className = getClassRowName((vars.get("Class") ?? 0) - 1, "index", tables);
		showHint(
			textAreaControl,
			svc.getString(ClassText.queryFieldAsStrRef(className, "DESCSTR")),
			svc,
		);
		doneButton.setDisabled(false);
	}

	// RedrawMCs (GUICG10.py:100–118).
	function redrawMCs() {
		const chosen = vars.get("Class");
		for (let i = 2; i < 2 + buttonCount; i++) {
			// loop over the available buttons; 12 is the extra button
			const button = classWindow.getControl(i === 12 ? 15 : i);
			if (!button) {
				Log(LogLevel.ERROR, "GUICG10", "RedrawMCs: GUICG:10 button {} is missing", i);
				continue;
			}
			button.setState(ButtonState.UNPRESSED);
			button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
			const offset = vars.get("TopIndex") || 0;
			const row = mcRowIndices[i - 2 + offset];
			if (!row) {
				// Python raises IndexError here; the port logs and leaves the button.
				Log(LogLevel.WARNING, "GUICG10", "RedrawMCs: no multiclass row for button {}", i);
				continue;
			}
			const name = getClassRowName(row[0], "index", tables);
			button.setText(svc.getString(ClassText.queryFieldAsStrRef(name, "LOWER")));
			if (!row[1]) {
				button.setState(ButtonState.DISABLED);
				continue;
			}
			button.setState(ButtonState.UNPRESSED);
			button.setAction(ControlAction.Click, classPress);
			button.bindDictVariable("Class", row[0] + 1); // multiclass, actually; just a weird system
		}
		showChoice(classWindow, "Class", chosen);
	}
}
