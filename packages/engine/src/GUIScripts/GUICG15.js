// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/GUICG15.py — the chargen racial enemy step.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary, getWindow } from "../core/GUI/GUIScriptInterface.js";
import { positionCharGenWin, setPlayerStat, showChoice, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { getClassRowName } from "./GUICommon.js";

const LIST_SIZE = 11; // GUICG15.py:19

/** OnLoad (GUICG15.py:40–85), with the Slot actor supplied by the caller. */
export function openRacialEnemyWindow(pc, svc) {
	const tables = getCommonTables();
	if (
		!pc ||
		!svc?.loadWindow ||
		!svc?.getString ||
		!svc?.gameData ||
		!svc?.setNextScript ||
		!tables?.ClassSkills
	) {
		Log(LogLevel.ERROR, "GUICG15", "OnLoad requires an actor, script services and class skills");
		return null;
	}

	const className = getClassRowName(pc, -1, tables);
	const tableRef = tables.ClassSkills.queryField(className, "HATERACE");
	if (tableRef === "*") {
		svc.setNextScript("GUICG7");
		return null;
	}
	const overview = getWindow(0, "GUICG");
	const races = svc.gameData.loadTable(tableRef);
	if (!overview || !races) {
		Log(
			LogLevel.ERROR,
			"GUICG15",
			"Missing GUICG:0 or racial enemy table {} for {}",
			tableRef,
			className,
		);
		return null;
	}
	const window = svc.loadWindow(15, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "GUICG15", "Missing GUICG:15 for {}", className);
		return null;
	}
	positionCharGenWin(window, overview);

	const scrollbar = window.getControl(1);
	const description = window.getControl(2);
	const back = window.getControl(4);
	const done = window.getControl(5);
	const buttons = Array.from({ length: LIST_SIZE }, (_, i) => window.getControl(i + 6));
	if (!scrollbar || !description || !back || !done || buttons.some((button) => !button)) {
		Log(LogLevel.ERROR, "GUICG15", "GUICG:15 is missing racial enemy controls");
		window.close();
		return null;
	}

	const vars = getGuiDictionary();
	const rowCount = races.getRowCount();
	const raceCount = Math.max(0, rowCount - LIST_SIZE);
	// GScrollBar.SetVarAssoc (GUIClasses.py:320–322) also uses the value as
	// the upper bound. Control::BindDictVariable (Control.cpp:179–199) writes it.
	vars.set("TopIndex", 0);
	// Port deviation (rule 25; LISTTOP-1): GUICG15.py:60 opens the list at its end
	scrollbar.bindDictVariable("TopIndex", 0, [0, raceCount]);
	scrollbar.setAction(ControlAction.ValueChange, displayRaces);
	window.setEventProxy(scrollbar);
	for (const button of buttons) button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	vars.set("HatedRace", 0);

	back.setText(svc.getString(15416));
	back.setHotKey(GEM_KEY.ESCAPE);
	back.setAction(ControlAction.Click, () => {
		// BackPress (GUICG15.py:94–99).
		window.close();
		setPlayerStat(svc, pc, IE.IE_HATEDRACE, 0); // SetPlayerStat (GUICG15.py:97)
		svc.setNextScript("CharGen6");
	});
	done.setText(svc.getString(11973));
	done.setHotKey(GEM_KEY.RETURN);
	done.setState(ButtonState.DISABLED);
	done.setAction(ControlAction.Click, () => {
		// NextPress (GUICG15.py:101–108).
		window.close();
		setPlayerStat(svc, pc, IE.IE_HATEDRACE, vars.get("HatedRace")); // SetPlayerStat (GUICG15.py:105)
		svc.setNextScript("GUICG7");
	});
	description.setText(svc.getString(17256));
	window.focus();
	displayRaces();
	return window;

	// DisplayRaces (GUICG15.py:23–39).
	function displayRaces() {
		const topIndex = vars.get("TopIndex");
		const chosen = vars.get("HatedRace");
		for (const [i, button] of buttons.entries()) {
			const row = topIndex + i;
			const name = row < rowCount ? races.queryFieldAsStrRef(row, 0) : 0;
			button.setText(name ? svc.getString(name) : "");
			button.setDisabled(!name);
			if (!name) continue;
			button.setAction(ControlAction.Click, racePress);
			button.bindDictVariable("HatedRace", races.queryFieldSigned(row, 1));
		}
		showChoice(window, "HatedRace", chosen);
	}

	// RacePress (GUICG15.py:87–93).
	function racePress() {
		const race = vars.get("HatedRace") || 0;
		const row = races.findTableValue(1, race);
		if (row < 0) {
			Log(LogLevel.ERROR, "GUICG15", "Racial enemy {} is missing from {}", race, tableRef);
			return;
		}
		description.setText(svc.getString(races.queryFieldAsStrRef(row, 2)));
		done.setState(ButtonState.UNPRESSED);
	}
}

/** OnLoad (GUICG15.py:40) by script name: the Slot actor from the shared services. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG15");
	return pc ? openRacialEnemyWindow(pc, svc) : null;
}
