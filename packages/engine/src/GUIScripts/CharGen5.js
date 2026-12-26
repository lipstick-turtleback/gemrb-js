// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGen5.py
// Purpose: BG2 character generation after alignment: zero the abilities, show step 5.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { displayOverview, setPlayerStat, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";

/** OnLoad (CharGen5.py:11–26). */
export function onLoad(svc) {
	const pc = slotActor(svc, "CharGen5");
	if (!pc) return null;
	const ability = getCommonTables()?.Ability;
	if (!ability) {
		Log(LogLevel.ERROR, "CharGen5", "OnLoad: the ability table is not loaded");
		return null;
	}
	const abilityCount = ability.getRowCount();
	// set all our abilites to zero
	svc.setVar("Ability -1", 0);
	svc.setVar("StrExtra", 0);
	setPlayerStat(svc, pc, IE.IE_STREXTRA, 0);
	for (let i = 0; i < abilityCount; i++) {
		svc.setVar(`Ability ${i}`, 0);
		const statID = ability.queryFieldSigned(i, 3);
		setPlayerStat(svc, pc, statID, 0);
	}
	return displayOverview(5, svc);
}
