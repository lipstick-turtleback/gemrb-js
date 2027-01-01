// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import {
	GFFlags,
	HCStrings,
	ieVarsMap,
	initializeIEScript,
	Journal,
	JournalSection,
	Scriptable,
	ScriptableType,
	Table,
} from "../src/index.js";
import { parseGam, serializeGam } from "../src/plugins/GAMImporter/GAMImporter.js";

const { Main, Unsolved, Solved, User } = JournalSection;
const gameState = () => ({ gameTime: 10, locals: new ieVarsMap() });

test("duplicate entries leave timestamps and group intact, while section moves update in place", () => {
	const game = gameState();
	const feedback = [];
	const journal = new Journal(game, {
		getStringSound: () => "update",
		emit: (event) => feedback.push(event),
	});
	game.locals.set("CHAPTER", 258);
	assert.equal(journal.addJournalEntry(20, Unsolved, 1), true);
	const entry = journal.findJournalEntry(20);
	assert.deepEqual(entry, {
		strRef: 20,
		gameTime: 10,
		chapter: 2,
		unknown09: 0,
		section: Unsolved,
		group: 1,
	});
	game.locals.set("CHAPTER", 3);
	game.gameTime = 40;
	assert.equal(journal.addJournalEntry(20, Unsolved, 2), false);
	assert.equal(entry.gameTime, 10);
	assert.equal(entry.group, 1);
	assert.equal(journal.addJournalEntry(20, User, 258), true);
	assert.equal(journal.getJournalEntry(0), entry);
	assert.equal(entry.group, 2);
	assert.equal(entry.gameTime, 40);
	assert.equal(entry.chapter, 3);
	assert.deepEqual(feedback, [{ type: "sound", sound: "update" }]);
});

test("solving an existing entry removes the requested group and appends, including the mismatched-group case", () => {
	const journal = new Journal(gameState());
	journal.addJournalEntry(1, Unsolved, 3);
	journal.addJournalEntry(2, Unsolved, 4);
	journal.addJournalEntry(3, Unsolved, 4);
	journal.addJournalEntry(1, Solved, 4);
	assert.deepEqual(
		journal.entries.map(({ strRef, section, group }) => [strRef, section, group]),
		[
			[1, Unsolved, 3],
			[1, Solved, 4],
		],
	);
	journal.addJournalEntry(9, Solved, 3);
	assert.equal(journal.getJournalCount(), 3, "an absent solved entry does not clear the group");
	journal.deleteJournalEntry(1);
	assert.deepEqual(
		journal.entries.map((entry) => entry.strRef),
		[9],
	);
	journal.deleteJournalGroup(3);
	assert.equal(journal.getJournalCount(), 0);
});

test("journal feedback builds GemRB's markup, keeps the first line and the base-string sound", () => {
	const events = [];
	let enabled = true;
	let onscreen = false;
	const game = gameState();
	game.locals.set("CHAPTER", 4);
	const journal = new Journal(game, {
		hasFeature: (flag) =>
			flag === GFFlags.NO_NEW_VARIABLES || (flag === GFFlags.ONSCREEN_TEXT && onscreen),
		hasMiscFeedback: () => enabled,
		getConstantStrRef: (constant) => (constant === HCStrings.JournalChange ? 77 : 0),
		getString: (ref) =>
			({ 77: "Journal updated", 10: "Default\nignored", 88: "Alternate\nignored" })[ref] ?? "",
		getStringSound: (ref) => (ref === 77 ? "notice" : ""),
		emit: (event) => events.push(event),
	});
	// Game.cpp:1072–1092 — "\n[color=bcefbc]" + JournalChange + " - [/color]
	// [p][color=ffd4a9]" + first line + "[/color][/p]"; the port leaves the paragraph out (JOURNALWIDE-1)
	const markup = (line) =>
		`\n[color=bcefbc]Journal updated - [/color][color=ffd4a9]${line}[/color]\n`;
	journal.addJournalEntry(10, Main, 0);
	journal.addJournalEntry(11, Main, 0, 88);
	onscreen = true;
	journal.addJournalEntry(12, Main, 0);
	enabled = false;
	journal.addJournalEntry(13, Main, 0);
	assert.equal(journal.getJournalEntry(0).chapter, 0);
	assert.deepEqual(events, [
		{ type: "markup", text: markup("Default") },
		{ type: "sound", sound: "notice" },
		{ type: "markup", text: markup("Alternate") },
		{ type: "sound", sound: "notice" },
		{ type: "onscreen", constant: HCStrings.JournalChange, duration: 120 },
		{ type: "sound", sound: "notice" },
		{ type: "sound", sound: "notice" },
	]);
});

test("GAM round-trip preserves duplicate loaded entries and opaque journal bytes", () => {
	const events = [];
	const journal = new Journal(gameState(), { emit: (event) => events.push(event) });
	const loaded = [
		{ strRef: 42, gameTime: 987, chapter: 255, unknown09: 17, section: 4, group: 99 },
		{ strRef: 42, gameTime: 123, chapter: 1, unknown09: 31, section: 2, group: 21 },
	];
	for (const entry of parseGam({ bytes: serializeGam({ journal: loaded }) }).journal)
		journal.appendLoadedEntry(entry);
	assert.deepEqual(journal.entries, loaded);
	assert.equal(journal.findJournalEntry(42).unknown09, 17);
	assert.equal(journal.getJournalEntry(-1), null);
	assert.equal(journal.getJournalEntry(2), null);
	assert.deepEqual(parseGam({ bytes: serializeGam({ journal: journal.entries }) }).journal, loaded);
	assert.deepEqual(events, []);
	journal.deleteJournalEntry(-1);
	assert.equal(journal.getJournalCount(), 0);
});

test("registered journal actions add, solve and erase entries through the script queue", () => {
	const tables = {
		trigger: parseIds("IDS"),
		object: parseIds("IDS"),
		instant: parseIds("IDS"),
		action: parseIds(
			"IDS\n20 AddJournalEntry(I:Ref*,I:Section*,I:Group*)\n21 JournalEntryDone(I:Ref*,I:Section*,I:Group*)\n22 EraseJournalEntry(I:Ref*)",
		),
	};
	const { runtime } = initializeIEScript({
		game: gameState(),
		loadSymbol: (name) => tables[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
	});
	const sender = new Scriptable(ScriptableType.ST_AREA, { scriptRuntime: runtime });
	const run = (text) => {
		runtime.executeString(sender, text);
		sender.processActions();
	};
	run("AddJournalEntry(55,1,7)");
	run("AddJournalEntry(56,1,7)");
	run("JournalEntryDone(55,0,7)");
	assert.deepEqual(
		runtime.journal.entries.map(({ strRef, section }) => [strRef, section]),
		[
			[56, Unsolved],
			[55, Solved],
		],
	);
	run("EraseJournalEntry(55)");
	assert.equal(runtime.journal.findJournalEntry(55), null);
	run("EraseJournalEntry(-1)");
	assert.equal(runtime.journal.getJournalCount(), 0);
});

// r1742 (wave-13 S3-16): the entry chapter is always the CHAPTER global.
test("addJournalEntry takes upstream's four arguments and ignores an extra chapter", () => {
	const game = gameState();
	const journal = new Journal(game, { getStringSound: () => "", emit: () => {} });
	game.locals.set("CHAPTER", 3);
	// upstream Game.cpp:1033 has no fifth parameter; extra arguments must not reach the entry
	journal.addJournalEntry(31, Unsolved, 5, 0, 9);
	const entry = journal.entries.find((e) => e.strRef === 31);
	assert.equal(entry.chapter, 3, "the CHAPTER global, not the caller's extra argument");
	assert.equal(
		journal.addJournalEntry.length,
		3,
		"strRef, section, group (+ the defaulted feedback)",
	);
});
