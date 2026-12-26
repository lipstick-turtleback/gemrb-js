// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen4.py — character generation, page 4 (class and kit).
//
// The class page writes the class, the kit's CLASSID (0 when the "kit" is the base class
// itself), then zeroes every class-level stat and sets this class's level to 1. The comment
// upstream is explicit that this only works for a first-level character (`:22–24`); the port
// keeps the restriction rather than inventing a general path.

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { updateOverview } from "./CharOverview.js";
import { LEVELS } from "./IDLUCommon.js";

/** OnLoad (CharGen4.py:16–37). */
export function onLoad(svc) {
	const myChar = svc.GetVar("Slot"); // :17
	const cls = svc.GetVar("BaseClass"); // :19
	svc.SetPlayerStat(myChar, IE.IE_CLASS, cls); // :20

	// :22–28 — the kit row number; the row's CLASSID is the kit id the stat wants
	let kit = svc.GetVar("Class"); // :22
	if (kit === cls) kit = 0;
	else {
		const tables = getCommonTables();
		const kitName = tables?.Classes?.getRowName(kit - 1) ?? ""; // :26
		kit = tableGetValue(tables?.Classes, kitName, "CLASSID", GTV.INT) ?? 0; // :27
	}
	svc.SetPlayerStat(myChar, IE.IE_KIT, kit); // :28

	// :30–35 — every class level starts at 0, then this one is 1
	for (const levelStat of LEVELS) svc.SetPlayerStat(myChar, levelStat, 0);
	svc.SetPlayerStat(myChar, LEVELS[cls - 1], 1);

	updateOverview(svc, 4); // :36
}
