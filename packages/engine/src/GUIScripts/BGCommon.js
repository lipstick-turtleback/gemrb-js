// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/BGCommon.py
// Purpose: Shared Baldur's Gate chargen helpers (starting reputation).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { setPlayerStat, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { isBG1 } from "./GameCheck.js";

/** SetReputation (BGCommon.py:10–27) — the alignment's repstart row, ×10; the
 * protagonist also sets the party reputation (GameSetReputation). */
export function setReputation(svc) {
	const myChar = slotActor(svc, "BGCommon");
	if (!myChar) return;
	// If Rep > 0 then MyChar is an imported character with a saved reputation,
	// in which case the reputation shouldn't be overwritten (bg1, but not bg2).
	let rep = myChar.getStat(IE.IE_REPUTATION);
	if (rep <= 0 || !isBG1(svc)) {
		// use the alignment to apply starting reputation
		const alignment = myChar.getStat(IE.IE_ALIGNMENT);
		const alignmentAbbrev = getCommonTables().Aligns.findTableValue(3, alignment);
		const repTable = svc.loadTable?.("repstart") ?? svc.gameData?.loadTable?.("repstart", true);
		if (!repTable) {
			Log(LogLevel.ERROR, "BGCommon", "SetReputation: repstart is missing");
			return;
		}
		rep = tableGetValue(repTable, alignmentAbbrev, 0) * 10;
		setPlayerStat(svc, myChar, IE.IE_REPUTATION, rep);
	}
	// set the party rep if this is the main char
	if (svc.getVar("Slot") === 1) {
		if (svc.game) svc.game.setReputation(rep >>> 0);
		else Log(LogLevel.ERROR, "BGCommon", "SetReputation: no game for GameSetReputation");
	}
}
