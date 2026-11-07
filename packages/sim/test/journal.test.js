// Game::AddJournalEntry / DeleteJournal* unit tests — the journal engine
// port (Game.cpp:1009–1100): dedupe by strref + section, quest-group
// collapse on Solved, CHAPTER capture, and the INVALID-sentinel wipe.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Game,
	JOURNAL_SECTION_MAIN,
	JOURNAL_SECTION_SOLVED,
	JOURNAL_SECTION_UNSOLVED,
	JOURNAL_SECTION_USER,
} from "@grb/sim";

const g = () => new Game({});

test("addJournalEntry records time, chapter, section, and group", () => {
	const game = g();
	game.setVariable("CHAPTER", "GLOBAL", 3);
	game.gameTime = 12345;
	assert.equal(game.addJournalEntry(500, JOURNAL_SECTION_UNSOLVED, 9), true);
	assert.deepEqual(game.journal, [
		{ strRef: 500, gameTime: 12345, chapter: 3, section: JOURNAL_SECTION_UNSOLVED, group: 9 },
	]);
});

test("re-adding the same strref in the same section is a no-op (Game.cpp:1031–1035)", () => {
	const game = g();
	assert.equal(game.addJournalEntry(500), true);
	game.gameTime = 999;
	assert.equal(game.addJournalEntry(500, JOURNAL_SECTION_MAIN), false);
	assert.equal(game.journal.length, 1);
	assert.equal(game.journal[0].gameTime, 0, "original entry untouched");
});

test("same strref in a new section mutates the entry in place (Game.cpp:1040–1049)", () => {
	const game = g();
	game.addJournalEntry(500, JOURNAL_SECTION_UNSOLVED);
	game.gameTime = 86400;
	game.setVariable("CHAPTER", "GLOBAL", 2);
	// USER, not SOLVED: Solved+group takes the group-wipe + append path
	// (Game.cpp:1036–1038) instead of the in-place mutation.
	assert.equal(game.addJournalEntry(500, JOURNAL_SECTION_USER, 4), true);
	assert.equal(game.journal.length, 1);
	assert.deepEqual(game.journal[0], {
		strRef: 500,
		gameTime: 86400,
		chapter: 2,
		section: JOURNAL_SECTION_USER,
		group: 4,
	});
});

test("Solved with a group wipes the group and appends a fresh entry (Game.cpp:1037–1038)", () => {
	const game = g();
	game.addJournalEntry(100, JOURNAL_SECTION_UNSOLVED, 5);
	game.addJournalEntry(101, JOURNAL_SECTION_UNSOLVED, 5);
	game.addJournalEntry(102, JOURNAL_SECTION_UNSOLVED, 6);
	// strRef 101 already exists: solved+group path deletes group 5, then adds.
	assert.equal(game.addJournalEntry(101, JOURNAL_SECTION_SOLVED, 5), true);
	assert.deepEqual(
		game.journal.map((e) => [e.strRef, e.section, e.group]),
		[
			[102, JOURNAL_SECTION_UNSOLVED, 6],
			[101, JOURNAL_SECTION_SOLVED, 5],
		],
	);
});

test("solved+group appends even with an entry present — GemRB's duplicate quirk", () => {
	const game = g();
	// Entry's group (0) differs from the solved group (4), so the wipe
	// leaves the old entry behind and the append follows unconditionally.
	game.addJournalEntry(500, JOURNAL_SECTION_UNSOLVED);
	assert.equal(game.addJournalEntry(500, JOURNAL_SECTION_SOLVED, 4), true);
	assert.deepEqual(
		game.journal.map((e) => [e.strRef, e.section, e.group]),
		[
			[500, JOURNAL_SECTION_UNSOLVED, 0],
			[500, JOURNAL_SECTION_SOLVED, 4],
		],
	);
});

test("deleteJournalEntry is selective; the INVALID sentinel wipes everything", () => {
	const game = g();
	game.addJournalEntry(1);
	game.addJournalEntry(2);
	game.deleteJournalEntry(1);
	assert.deepEqual(
		game.journal.map((e) => e.strRef),
		[2],
	);
	game.deleteJournalEntry(-1); // ieStrRef(-1) == 0xffffffff
	assert.equal(game.journal.length, 0);
	game.addJournalEntry(3);
	game.deleteJournalEntry(0xffffffff);
	assert.equal(game.journal.length, 0);
});

test("deleteJournalGroup removes exactly the group", () => {
	const game = g();
	game.addJournalEntry(1, JOURNAL_SECTION_MAIN, 1);
	game.addJournalEntry(2, JOURNAL_SECTION_UNSOLVED, 2);
	game.addJournalEntry(3, JOURNAL_SECTION_USER, 2);
	game.deleteJournalGroup(2);
	assert.deepEqual(
		game.journal.map((e) => e.strRef),
		[1],
	);
});

test("findJournalEntry returns the live entry or null", () => {
	const game = g();
	game.addJournalEntry(7, JOURNAL_SECTION_USER);
	assert.equal(game.findJournalEntry(7)?.section, JOURNAL_SECTION_USER);
	assert.equal(game.findJournalEntry(8), null);
});
