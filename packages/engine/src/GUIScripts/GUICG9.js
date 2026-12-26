// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG9.py
// Purpose: BG2 character-generation weapon proficiency allocation window (GUICG 9).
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
import { slotActor } from "./CharGenCommon.js";
import { isBG1 } from "./GameCheck.js";
import { LUPROFS_TYPE_CHARGEN, setupProfsWindow } from "./LUProfsSelection.js";

/** RedrawSkills (GUICG9.py:17–20) — Done unlocks only when no points remain. */
function redrawSkills(done, getVar, selection) {
	const pointsLeft = getVar("ProfsPointsLeft") ?? selection?.pointsLeft ?? 0;
	done?.setState(pointsLeft > 0 ? ButtonState.DISABLED : ButtonState.UNPRESSED);
}

/** OnLoad (GUICG9.py:25–47) — open the authored proficiency window and wire navigation. */
export function openProfsWindow(pc, services) {
	const { loadWindow, getString, getVar, setVar, setNextScript } = services ?? {};
	if (!pc || !loadWindow || !getString || !getVar || !setVar || !setNextScript) {
		Log(
			LogLevel.ERROR,
			"GUICG9",
			"OnLoad refused: actor, window, string, variable or script service is missing",
		);
		return null;
	}
	const window = loadWindow(9, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "GUICG9", "OnLoad refused: GUICG window 9 is unavailable");
		return null;
	}
	const levels = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((stat) => pc.getStat(stat));
	let selection = null;
	let done = null;
	selection = setupProfsWindow(
		pc,
		LUPROFS_TYPE_CHARGEN,
		window,
		() => redrawSkills(done, getVar, selection),
		[0, 0, 0],
		levels,
		0,
		!isBG1(services), // bg1/GUICG9.py:33, bg2/GUICG9.py:27–28
		isBG1(services) ? 0 : 8,
		services,
	);
	if (!selection) {
		Log(LogLevel.ERROR, "GUICG9", "OnLoad refused: proficiency allocation setup failed");
		window.close();
		return null;
	}

	const back = window.getControl(77);
	done = window.getControl(0);
	if (!back || !done) {
		Log(LogLevel.ERROR, "GUICG9", "OnLoad refused: Back or Done control is missing");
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
		setNextScript("CharGen7");
	});
	redrawSkills(done, getVar, selection);
	window.focus();
	return { window, selection };
}

/** OnLoad (bg2/GUICG9.py:20–43) by script name: the Slot actor from the shared services. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG9");
	return pc ? openProfsWindow(pc, svc) : null;
}
