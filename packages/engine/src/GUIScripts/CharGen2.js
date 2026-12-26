// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGen2.py
// Purpose: BG2 character generation after gender: reset the race, show step 2.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { displayOverview, setPlayerStat, slotActor } from "./CharGenCommon.js";

/** OnLoad (CharGen2.py:10–17). */
export function onLoad(svc) {
	const pc = slotActor(svc, "CharGen2");
	if (!pc) return null;
	svc.setVar("Race", 0); // race
	setPlayerStat(svc, pc, IE.IE_RACE, 0);
	return displayOverview(2, svc);
}
