// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen.py — character generation, page 1.
//
// The page itself is almost empty: it builds the base creature in the chargen slot and hands
// the overview the first step. `charbase` is the classless template every later page writes
// onto, and the `0x8000` flag is CreatePlayer's "this slot is being generated" bit
// (GUIScript.cpp:4341–4355) — the same bit CancelPress uses to throw the character away.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { updateOverview } from "./CharOverview.js";

/** OnLoad (CharGen.py:10–18). */
export function onLoad(svc) {
	const myChar = svc.GetVar("Slot"); // :10
	svc.CreatePlayer("charbase", myChar | 0x8000); // :11 — the slot is under construction

	// :13 — the main menu stays disabled while chargen owns the screen
	const startWin = svc.GetView("STARTWIN");
	if (startWin) startWin.setDisabled?.(true);
	else Log(LogLevel.WARNING, "iwd2/CharGen", "OnLoad: the STARTWIN alias is not registered");

	// Port deviation (rule 25; FRESHHERO-1): upstream keeps what was chosen for the hero before. The second one began with the
	// name and the class of the first, and anyone made after a ranger hated the same enemy.
	svc.SetToken("CHARNAME", "");
	for (const name of ["Class", "HatedRace"]) svc.SetVar(name, 0);

	updateOverview(svc, 1); // :14
}
