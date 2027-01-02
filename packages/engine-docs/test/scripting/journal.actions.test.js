// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/scripting/journal.md §"Other entry points" — every claim that a script
// action writes journal state. The links are registered in core/GameScript/JournalLinks.js
// (`addjournalentry`, `deletejournalentry`, `erasejournalentry`, `journalentrydone`,
// `removejournalentry`, `setquestdone`; Actions.cpp:3856–3872) and the engine suite only
// census-checks their names/flags, never what they write.
import assert from "node:assert/strict";
import test from "node:test";
import { journalActionLinks } from "@gemrb-js/engine/core/GameScript/JournalLinks.js";
import { Journal, JournalSection } from "@gemrb-js/engine/core/Journal.js";

const action = (int0, int1 = 0, int2 = 0) => ({
	int0Parameter: int0,
	int1Parameter: int1,
	int2Parameter: int2,
});
const link = (name) => {
	const entry = journalActionLinks.find(([key]) => key === name);
	assert.ok(entry, `no ${name} link`);
	return entry[1];
};
/** A journal whose every entry is already a loaded GAM record (no feedback side effects). */
function seeded(records) {
	const journal = new Journal({ gameTime: 99, locals: { find: () => ({ value: 5 }) } });
	for (const [strRef, section, group] of records) {
		journal.appendLoadedEntry({ strRef, gameTime: 1, chapter: 1, unknown09: 0, section, group });
	}
	return journal;
}
const shape = (journal) => journal.entries.map((e) => [e.strRef, e.section, e.group]);

test("AddJournalEntry reads int0/int1/int2 as text, section and group — with no profile mapping", () => {
	const journal = seeded([]);
	link("addjournalentry")(null, action(77, JournalSection.Unsolved, 3), { journal });
	assert.deepEqual(shape(journal), [[77, 1, 3]]);
	// The sectionMap lives in DialogHandler::UpdateJournalForTransition; the action passes the
	// script integer through (Actions.cpp:3856–3858), so 0 stays Main even when the profile
	// would have mapped a 0x40|0x100 transition to UserBit/Main.
	link("addjournalentry")(null, action(78, 0, 9), { journal });
	assert.deepEqual(shape(journal)[1], [78, 0, 9]);
	// ieStrRef is ieDword and the section/group narrow to bytes: -1 → 255 for both.
	link("addjournalentry")(null, action(-2, -1, -1), { journal });
	assert.deepEqual(shape(journal)[2], [0xfffffffe, 255, 255]);
});

test("SetQuestDone and JournalEntryDone delete by text, so the Solved add always takes the append branch", () => {
	for (const name of ["setquestdone", "journalentrydone"]) {
		const start = [
			[10, JournalSection.Unsolved, 3],
			[20, JournalSection.Unsolved, 7],
			[30, JournalSection.Unsolved, 7],
		];
		const journal = seeded(start);
		link(name)(null, action(10, /* ignored */ 0, 7), { journal });
		// Delete-by-ref runs first, so by the time AddJournalEntry looks for a first match the
		// record is gone: the group is not deleted and 20/30 keep interval group 7.
		assert.deepEqual(
			shape(journal),
			[
				[20, 1, 7],
				[30, 1, 7],
				[10, 2, 7],
			],
			`${name} appends without a group delete`,
		);
		link(name)(null, action(10, 0, 7), { journal });
		assert.deepEqual(shape(journal).length, 3, `${name} is idempotent`);
		assert.deepEqual(shape(journal)[2], [10, 2, 7]);

		// Contrast the pre-delete: the same request through Game::AddJournalEntry directly hits
		// the different-section/Solved/nonzero-group branch and does delete group 7.
		const direct = seeded(start);
		direct.addJournalEntry(10, JournalSection.Solved, 7);
		assert.deepEqual(shape(direct), [
			[10, 1, 3],
			[10, 2, 7],
		]);
	}
});

test("RemoveJournalEntry, DeleteJournalEntry and EraseJournalEntry share the deletion law", () => {
	for (const name of ["removejournalentry", "deletejournalentry", "erasejournalentry"]) {
		const journal = seeded([
			[10, 1, 3],
			[10, 2, 3],
			[20, 1, 3],
		]);
		link(name)(null, action(10), { journal });
		assert.deepEqual(shape(journal), [[20, 1, 3]], `${name} removes every match`);
		link(name)(null, action(-1), { journal });
		assert.equal(journal.entries.length, 0, `${name} -1 clears the list (Game.cpp:1013–1021)`);
	}
});

test("direct group deletion takes group zero like any other, and the add-then-group pair keeps order", () => {
	const journal = seeded([
		[1, 0, 0],
		[2, 0, 0],
		[3, 1, 7],
	]);
	journal.deleteJournalGroup(0);
	assert.deepEqual(shape(journal), [[3, 1, 7]], "group 0 is not a wildcard (Game.cpp:1023–1031)");
	journal.deleteJournalGroup(-1); // ieByte: 255, matches nothing here
	assert.deepEqual(shape(journal), [[3, 1, 7]]);
	// deleteJournalGroup is what the Solved+group branch calls; the append keeps file order.
	journal.appendLoadedEntry({
		strRef: 4,
		gameTime: 0,
		chapter: 0,
		unknown09: 0,
		section: 2,
		group: 7,
	});
	assert.deepEqual(shape(journal), [
		[3, 1, 7],
		[4, 2, 7],
	]);
});

test("SetQuestDone closes a known quest without a word, and brings no unheard one into the book (QUESTDONE-1)", () => {
	const told = [];
	const journal = new Journal(
		{ gameTime: 99, locals: { find: () => ({ value: 5 }) } },
		{ hasMiscFeedback: () => true, getString: (ref) => `text ${ref}`, emit: (e) => told.push(e) },
	);
	link("addjournalentry")(null, action(10, JournalSection.Unsolved), { journal });
	assert.equal(told.length, 1);
	link("setquestdone")(null, action(10), { journal });
	link("setquestdone")(null, action(34113), { journal });
	assert.deepEqual(shape(journal), [[10, JournalSection.Solved, 0]]);
	assert.equal(told.length, 1, "the log does not repeat the old text");
	link("addjournalentry")(null, action(11, JournalSection.Unsolved), { journal });
	assert.equal(told.length, 2);
});
