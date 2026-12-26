// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp
// Purpose: BCS quest journal updates.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { JournalSection } from "../Journal.js";

/** Actions.cpp:3853–3869. */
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

export const journalActionLinks = [
	["addjournalentry", add, 0],
	["deletejournalentry", remove, 0],
	["erasejournalentry", remove, 0],
	["journalentrydone", solve, 0],
	["removejournalentry", remove, 0],
	["setquestdone", solve, 0],
];
