// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen3.py — character generation, page 3 (race).
//
// IWD2 splits the race (IE_RACE) from the subrace (IE_SUBRACE): picking the base race leaves
// the subrace at 0, picking a subrace keeps the base in IE_RACE and puts the subrace id in the
// low byte of IE_SUBRACE (`:13–16`) — which is the half GetRace packs back together.

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { updateOverview } from "./CharOverview.js";

/** OnLoad (CharGen3.py:10–18). */
export function onLoad(svc) {
	const myChar = svc.GetVar("Slot"); // :11
	const baseRace = svc.GetVar("BaseRace"); // :12
	svc.SetPlayerStat(myChar, IE.IE_RACE, baseRace);
	let race = svc.GetVar("Race"); // :13
	if (race === baseRace) race = 0; // :14–15 — "no subrace"
	svc.SetPlayerStat(myChar, IE.IE_SUBRACE, race & 255); // :16
	updateOverview(svc, 3); // :17
}
