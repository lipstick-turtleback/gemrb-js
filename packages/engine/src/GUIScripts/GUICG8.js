// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG8.py
// Purpose: BG2 character-generation race selection window (GUICG 8).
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
import { getWindow } from "../core/GUI/GUIScriptInterface.js";
import { positionCharGenWin, setPlayerStat, showChoice, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { showHint } from "./Descriptions.js";

/** OnLoad (GUICG8.py:18–59) — populate the authored race choices and wire navigation. */
export function openRaceWindow(pc, services) {
	const { loadWindow, getString, getVar, setVar, setNextScript } = services ?? {};
	if (!pc || !loadWindow || !getString || !getVar || !setVar || !setNextScript) {
		Log(
			LogLevel.ERROR,
			"GUICG8",
			"OnLoad refused: actor, window, string, variable or script service is missing",
		);
		return null;
	}
	const charGenWindow = getWindow(0, "GUICG");
	if (!charGenWindow) {
		Log(LogLevel.ERROR, "GUICG8", "OnLoad refused: main GUICG window 0 is unavailable");
		return null;
	}
	const window = loadWindow(8, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "GUICG8", "OnLoad refused: GUICG window 8 is unavailable");
		return null;
	}
	positionCharGenWin(window, charGenWindow);
	const races = getCommonTables()?.Races;
	if (!races) {
		Log(LogLevel.ERROR, "GUICG8", "OnLoad refused: racetext table is unavailable");
		window.close();
		return null;
	}

	// The authored window can have fewer buttons than the table has rows.
	let raceCount = races.getRowCount();
	for (let id = 2; id < raceCount + 2; id++) {
		if (window.getControl(id)) continue;
		raceCount = id - 2;
		break;
	}
	if (raceCount <= 0) {
		Log(LogLevel.ERROR, "GUICG8", "OnLoad refused: no race buttons are available");
		window.close();
		return null;
	}

	setVar("Race", null); // GUICG8.py:31 — the page opens with no race chosen
	const buttons = [];
	for (let i = 0; i < raceCount; i++) {
		const button = window.getControl(i + 2);
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.setText(getString(races.queryFieldAsStrRef(i, "NAME")));
		button.setState(ButtonState.ENABLED); // :39 SetState(IE_GUI_BUTTON_ENABLED)
		// RacePress (:60–65) — the press itself already wrote the dictionary and
		// repainted the group: DoToggle → UpdateDictValue → RedrawControls
		// (Button.cpp:502, :592 → Control.cpp:148–177). Only the description and
		// the Done enable are left for the handler.
		button.setAction(ControlAction.Click, () => {
			const desc = races.queryFieldAsStrRef(i, "DESCSTR");
			showHint(window.getControl(12), getString(desc), services);
			window.getControl(0)?.setState(ButtonState.UNPRESSED);
		});
		// SetVarAssoc("Race", i-2) (:41–43) → Control::BindDictVariable
		// (Control.cpp:179–199). The SET op mirrors the control value into the
		// dictionary *at bind time*, so the last bind leaves Race = raceCount-1 and
		// Window::RedrawControls marks that radio SELECTED before any click (CG-1). The page
		// says "no race chosen" (:31), so showChoice below takes that back (LASTPICK-1).
		button.bindDictVariable("Race", i);
		buttons.push(button);
	}
	showChoice(window, "Race", -1);

	const back = window.getControl(raceCount + 3); // GUICG8.py:37–46 — last race button plus two.
	const done = window.getControl(0);
	const textArea = window.getControl(12);
	if (!back || !done || !textArea) {
		Log(LogLevel.ERROR, "GUICG8", "OnLoad refused: Back, Done or description control is missing");
		window.close();
		return null;
	}
	back.setText(getString(15416));
	back.setHotKey(GEM_KEY.ESCAPE);
	back.setAction(ControlAction.Click, () => {
		window.close();
		setNextScript("CharGen2");
		setVar("Race", 0);
	});

	done.setText(getString(11973));
	done.setHotKey(GEM_KEY.RETURN);
	done.setState(ButtonState.DISABLED);
	done.setAction(ControlAction.Click, () => {
		const race = getVar("Race");
		if (!Number.isInteger(race) || race < 0 || race >= raceCount) {
			Log(LogLevel.WARNING, "GUICG8", "NextPress refused: invalid race selection {}", race);
			return;
		}
		const raceId = races.queryFieldSigned(race, "ID");
		window.close();
		setPlayerStat(services, pc, IE.IE_RACE, raceId); // SetPlayerStat (GUICG8.py:81)
		setNextScript("CharGen3");
	});
	showHint(textArea, getString(17237), services);
	window.focus();
	return { window, selection: { raceCount, buttons } };
}

/** OnLoad (GUICG8.py:18) by script name: the Slot actor from the shared services. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG8");
	return pc ? openRaceWindow(pc, svc) : null;
}
