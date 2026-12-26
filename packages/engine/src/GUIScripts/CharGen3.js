// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGen3.py
// Purpose: BG2 character generation after race: reset class, kit and levels, show step 3.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { displayOverview, setPlayerStat, slotActor } from "./CharGenCommon.js";

/** OnLoad (CharGen3.py:10–24). */
export function onLoad(svc) {
	const pc = slotActor(svc, "CharGen3");
	if (!pc) return null;
	svc.setVar("Class", 0); // class
	svc.setVar("Class Kit", 0); // class kit
	setPlayerStat(svc, pc, IE.IE_CLASS, 0);
	setPlayerStat(svc, pc, IE.IE_KIT, 0);
	// reset all the levels (assigned in CharGen4)
	setPlayerStat(svc, pc, IE.IE_LEVEL, 0);
	setPlayerStat(svc, pc, IE.IE_LEVEL2, 0);
	setPlayerStat(svc, pc, IE.IE_LEVEL3, 0);
	return displayOverview(3, svc);
}
