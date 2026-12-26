// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGen4.py
// Purpose: BG2 character generation after class: reset alignment and reputation, show step 4.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { displayOverview, setPlayerStat, slotActor } from "./CharGenCommon.js";

/** OnLoad (CharGen4.py:16–24). */
export function onLoad(svc) {
	const pc = slotActor(svc, "CharGen4");
	if (!pc) return null;
	svc.setVar("Alignment", null); // alignment
	setPlayerStat(svc, pc, IE.IE_ALIGNMENT, 0);
	setPlayerStat(svc, pc, IE.IE_REPUTATION, 0);
	return displayOverview(4, svc);
}
