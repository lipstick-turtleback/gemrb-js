// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen2.py — character generation, page 2 (gender).
//
// The page only writes the gender the step collected into IE_SEX; the overview does the rest.

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { updateOverview } from "./CharOverview.js";

/** OnLoad (CharGen2.py:10–14). */
export function onLoad(svc) {
	const myChar = svc.GetVar("Slot"); // :10
	svc.SetPlayerStat(myChar, IE.IE_SEX, svc.GetVar("Gender")); // :11
	updateOverview(svc, 2); // :12
}
