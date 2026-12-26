// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/SPParty2.py — the second half of the party select: create
// the chosen pre-made characters from party.ini, then hand over to the formation screen.
//
// The file is 28 lines upstream because the work is in `LoadPartyCharacters` (and in the
// engine: the flow returns through the loadscreen, which is why DonePress in SPParty.py
// queues `LoadGame(None, 22)` before setting this script).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { MAX_PARTY_SIZE } from "../GameCheck.js";
import { learnFeatInnates } from "./IDLUCommon.js";

/**
 * LoadPartyCharacters (iwd2/SPParty2.py:16–28) — create `Char1…CharN` of the selected
 * party.ini tag with `CreatePlayer(name, slot, 1)`, then give each one its feat innates.
 *
 * The second argument of `LearnFeatInnates` is the slot itself upstream (`j`), which reads
 * like a slip but is what the file does: `LearnFeatInnates(j, j, True)`. Kept verbatim —
 * with `setup` true the party flag only opens the fixed list, and the actor id is what
 * counts.
 * @returns {number} how many characters were created
 */
export function loadPartyCharacters(svc) {
	// :17–18 — the row the party select left selected
	const i = svc.getVar("PartyIdx") + svc.getVar("TopIndex");
	const tag = `Party ${i}`;
	let created = 0;
	const last = Math.min(6, MAX_PARTY_SIZE); // :19
	for (let j = 1; j <= last; j++) {
		const charName = svc.GetINIPartyKey?.(tag, `Char${j}`, "") ?? "";
		if (charName === "") continue; // :22
		svc.createPlayer?.(String(charName), j, 1); // :23
		// :27 — "ensure they get all their feat spells" (eg. Mordakai of Thay)
		learnFeatInnates(svc, j, j, true);
		created++;
	}
	return created;
}

/**
 * OnLoad (iwd2/SPParty2.py:10–13) — the only two statements in the file's body: build the
 * characters, then go to the formation screen.
 * @param {object} svc the GUI-script facade
 * @returns {number} how many characters were created
 */
export function onLoad(svc) {
	const created = loadPartyCharacters(svc);
	if (created === 0) {
		// Port addition (rule 12): upstream walks on into the formation screen with an
		// empty party and the engine then has nothing to place.
		Log(
			LogLevel.ERROR,
			"iwd2/SPParty2",
			"no characters in party row {} — party stays empty",
			svc.getVar("PartyIdx") + svc.getVar("TopIndex"),
		);
	}
	svc.setNextScript?.("SPPartyFormation"); // :12
	return created;
}
