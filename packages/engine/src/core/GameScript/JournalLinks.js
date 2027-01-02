// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp
// Purpose: BCS quest journal updates.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { JournalSection } from "../Journal.js";

/** Actions.cpp:3856–3872. */
function add(_sender, action, { journal }) {
	journal.addJournalEntry(action.int0Parameter, action.int1Parameter, action.int2Parameter);
}

function remove(_sender, action, { journal }) {
	journal.deleteJournalEntry(action.int0Parameter);
}

function solve(_sender, action, { journal }) {
	journal.deleteJournalEntry(action.int0Parameter);
	journal.addJournalEntry(action.int0Parameter, JournalSection.Solved, action.int2Parameter);
}

/**
 * SetQuestDone. Port deviation (rule 25; QUESTDONE-1): it closes what the book holds, without a word. Upstream
 * (Actions.cpp:3861–3866) adds the entry anew, so a list of all that a quest could have told wrote unheard news into the
 * book and repeated old texts in the log: Hrothgar of Easthaven closes the news of Everard's messenger this way.
 */
function close(sender, action, services) {
	const { journal } = services;
	if (!journal.findJournalEntry(action.int0Parameter)) {
		Log(LogLevel.DEBUG, "GameScript", "SetQuestDone: the book has no {}", action.int0Parameter);
		return;
	}
	journal.silently(() => solve(sender, action, services));
}

export const journalActionLinks = [
	["addjournalentry", add, 0],
	["deletejournalentry", remove, 0],
	["erasejournalentry", remove, 0],
	["journalentrydone", solve, 0],
	["removejournalentry", remove, 0],
	["setquestdone", close, 0],
];
