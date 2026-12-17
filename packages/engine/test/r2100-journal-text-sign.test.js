// r2100 — JRNL-DICT-SIGN-1: GemRB.GetJournalEntry hands the window signed fields.
// GUIScript.cpp:5055–5057 builds the dict with `"Text", (signed) je->Text` and `"GameTime",
// je->GameTime` through a `"i"` vararg slot, i.e. both are ints; the port passed the raw
// ieDword, so an INVALID text (-1) read 4294967295 and a large game time read unsigned.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { getJournalEntry } from "../src/plugins/GUIScript/GUIScript.js";

function mkGame(entries) {
	return {
		journal: { entries },
		getJournalCount: () => entries.length,
		getJournalEntry: (i) => entries[i],
	};
}

test("r2100/JRNL-DICT-SIGN-1: Text and GameTime come back as signed ints", () => {
	const game = mkGame([
		{ strRef: 0xffffffff, gameTime: 0xabcdef01, section: 1, chapter: 0 },
		{ strRef: 41000, gameTime: 54000, section: 1, chapter: 0 },
	]);
	assert.deepEqual(getJournalEntry(game, 0, 0, 1), {
		Text: -1,
		GameTime: -1412567295,
		Section: 1,
		Chapter: 0,
	});
	// preservation: ordinary values are unchanged
	assert.deepEqual(getJournalEntry(game, 0, 1, 1), {
		Text: 41000,
		GameTime: 54000,
		Section: 1,
		Chapter: 0,
	});
});
