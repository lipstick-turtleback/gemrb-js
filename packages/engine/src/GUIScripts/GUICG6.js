// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG6.py
// Purpose: BG2 character-generation thief skill allocation window (GUICG 6).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getWindow } from "../core/GUI/GUIScriptInterface.js";
import { positionCharGenWin, slotActor } from "./CharGenCommon.js";
import { isAnyEE } from "./GameCheck.js";
import { LUSKILLS_TYPE_CHARGEN, setupSkillsWindow } from "./LUSkillsSelection.js";

/**
 * OnLoad (GUICG6.py:26–60) — open the authored skill window and gate Done on
 * allocation. The upstream CharGenWindow global resolves through the scripting
 * registry; the Slot actor lookup arrives through the explicit pc argument.
 */
export function openSkillsWindow(pc, services) {
	const { loadWindow, getString, getVar, setNextScript } = services ?? {};
	if (!pc || !loadWindow || !getString || !getVar || !setNextScript) {
		Log(
			LogLevel.ERROR,
			"GUICG6",
			"OnLoad refused: actor, window, string, variable or script service is missing",
		);
		return null;
	}
	const charGenWindow = getWindow(0, "GUICG");
	if (!charGenWindow) {
		Log(LogLevel.ERROR, "GUICG6", "OnLoad refused: main GUICG window 0 is unavailable");
		return null;
	}
	const window = loadWindow(6, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "GUICG6", "OnLoad refused: GUICG window 6 is unavailable");
		return null;
	}
	positionCharGenWin(window, charGenWindow);

	const levels = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((stat) => pc.getStat(stat));
	let selection = null;
	let done = null;
	/** RedrawSkills (GUICG6.py:18–24) — Done unlocks only at zero points. */
	const redrawSkills = () => {
		// GUICG6.py:19 — RedrawSkills reads the dictionary, it does not write it.
		const pointsLeft = getVar("SkillPointsLeft") ?? 0;
		done?.setState(pointsLeft === 0 ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	};

	selection = setupSkillsWindow(
		pc,
		LUSKILLS_TYPE_CHARGEN,
		window,
		redrawSkills,
		[0, 0, 0],
		levels,
		services,
	);
	if (!selection) {
		Log(LogLevel.ERROR, "GUICG6", "OnLoad refused: skill allocation setup failed");
		window.close();
		return null;
	}

	// No assignable class skills: skip this step (:40–45). The dictionary is authoritative —
	// upstream's comment warns it "can't be moved earlier as this var will be set in the setup
	// call above".
	if (!getVar("SkillPointsLeft")) {
		window.close();
		setNextScript("GUICG9");
		return { window, selection, redrawSkills };
	}

	const back = window.getControl(isAnyEE(services) ? 31 : 25);
	done = window.getControl(0);
	if (!back || !done) {
		Log(LogLevel.ERROR, "GUICG6", "OnLoad refused: Back or Done control is missing");
		window.close();
		return null;
	}
	back.setText(getString(15416));
	back.setHotKey(GEM_KEY.ESCAPE);
	back.setAction(ControlAction.Click, () => {
		window.close();
		setNextScript("CharGen6");
	});

	done.setText(getString(11973));
	done.setHotKey(GEM_KEY.RETURN);
	done.setAction(ControlAction.Click, () => {
		window.close();
		selection.save(pc);
		setNextScript("GUICG9");
	});
	redrawSkills();
	window.focus();
	return { window, selection, redrawSkills };
}

/** OnLoad (bg2/GUICG6.py:26–61) by script name: the Slot actor from the shared services. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG6");
	return pc ? openSkillsWindow(pc, svc) : null;
}
