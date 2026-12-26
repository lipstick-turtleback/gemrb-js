// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen6.py — character generation, page 6 (abilities).
//
// The rolled abilities live in the `Ability <n>` GUI variables until this page writes them
// onto the actor, because "the feat code will work" only once the stats exist (`:11`). The
// stat ids come from `ability.2da` column 3, so the order is the table's, not ours.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { getCommonTables } from "../CommonTables.js";
import { updateOverview } from "./CharOverview.js";

/** OnLoad (CharGen6.py:16–26). */
export function onLoad(svc) {
	const myChar = svc.GetVar("Slot"); // :13
	const table = getCommonTables()?.Ability; // :14
	if (!table) {
		Log(LogLevel.ERROR, "iwd2/CharGen6", "OnLoad: ability is missing");
		updateOverview(svc, 6);
		return;
	}
	const count = table.getRowCount(); // :14
	for (let i = 0; i < count; i++) {
		const statID = Number(table.queryField(i, 3)); // :16 — GetValue(i, 3, GTV_INT)
		// :17 — GetVar returns None for an unset ability; Python's SetPlayerStat would take
		// the None as a zero, so the port does too, explicitly
		const value = svc.GetVar(`Ability ${i}`) ?? 0;
		svc.SetPlayerStat(myChar, statID, value);
	}
	updateOverview(svc, 6); // :19
}
