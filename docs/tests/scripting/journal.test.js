// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Game, GFFlags, getJournalGameTime, Journal } from "../../../packages/engine/src/index.js";
import {
	parseGam,
	serializeGam,
} from "../../../packages/engine/src/plugins/GAMImporter/GAMImporter.js";
import {
	getJournalEntry,
	getJournalSize,
	setJournalEntry,
} from "../../../packages/engine/src/plugins/GUIScript/GUIScript.js";

const raw = {
	strRef: 0x12345678,
	gameTime: 0xabcdef01,
	chapter: 11,
	unknown09: 0xa5,
	section: 4,
	group: 255,
};
test("GAM preserves duplicate records and both possible source bytes", () => {
	const journal = [raw, { ...raw, group: 31 }];
	const bytes = Buffer.from(serializeGam({ version: "GAMEV2.0", journal }));
	assert.equal(bytes.readUInt32LE(0x4c), 2);
	const start = bytes.readUInt32LE(0x50);
	assert.equal(
		bytes.subarray(start, start + 24).toString("hex"),
		"7856341201efcdab0ba504ff7856341201efcdab0ba5041f",
	);
	assert.deepEqual(parseGam({ bytes }).journal, journal);
});
test("lookup is first-match, solving an existing entry deletes the requested group only", () => {
	const events = [];
	const j = new Journal(
		{ gameTime: 19, locals: { find: (key) => (key === "CHAPTER" ? { value: 259 } : null) } },
		{ getStringSound: () => "BELL", emit: (e) => events.push(e.type) },
	);
	for (const [strRef, group] of [
		[10, 3],
		[20, 7],
		[30, 7],
	])
		j.appendLoadedEntry({ ...raw, strRef, group, section: 1 });
	assert.equal(j.addJournalEntry(10, 1, 7), false);
	assert.equal(j.entries[0].group, 3);
	assert.equal(j.addJournalEntry(10, 2, 7), true);
	assert.deepEqual(
		j.entries.map((e) => [e.strRef, e.section, e.group]),
		[
			[10, 1, 3],
			[10, 2, 7],
		],
	);
	assert.deepEqual(events, ["sound"]);
	assert.equal(j.addJournalEntry(10, 2, 0), true);
	assert.deepEqual(j.entries[0], {
		strRef: 10,
		gameTime: 19,
		chapter: 3,
		unknown09: 165,
		section: 2,
		group: 0,
	});
	assert.deepEqual(events, ["sound"]);
	j.deleteJournalEntry(10);
	assert.equal(j.entries.length, 0);
});
test("a new solved reference leaves its group intact and notification follows the append", () => {
	for (const onscreen of [true, false]) {
		const events = [];
		const j = new Journal(
			{ gameTime: 5, locals: { find: () => ({ value: -1 }) } },
			{
				hasFeature: (f) => f === GFFlags.ONSCREEN_TEXT && onscreen,
				hasMiscFeedback: () => true,
				getConstantStrRef: () => 4,
				getString: (id) => (id === 4 ? "Update" : "Title\r\nBody"),
				getStringSound: () => "BELL",
				emit: (e) => events.push(e),
			},
		);
		j.appendLoadedEntry({ ...raw, group: 7 });
		assert.ok(j.addJournalEntry(99, 2, 263));
		assert.equal(j.entries.length, 2);
		assert.deepEqual(j.entries[1], {
			strRef: 99,
			gameTime: 5,
			chapter: 255,
			unknown09: 0,
			section: 2,
			group: 7,
		});
		assert.deepEqual(
			events.map((e) => e.type),
			[onscreen ? "onscreen" : "markup", "sound"],
		);
		if (onscreen) assert.equal(events[0].duration, 120);
		else assert.match(events[0].text, /Title\r\[\/color\]/);
		j.deleteJournalEntry(0xffffffff);
		assert.equal(j.entries.length, 0);
	}
});

test("the selected chapter becomes the note group while the global supplies the stored chapter", () => {
	const game = new Game();
	game.locals.set("CHAPTER", 5);
	game.gameTime = 112500;
	setJournalEntry(game, "New note", 0, 2, 61434, (text) => {
		assert.equal(text, "New note");
		return 77;
	});
	assert.equal(game.getJournalEntry(0).group, 2);
	assert.equal(getJournalSize(game, 2), 0);
	assert.equal(getJournalSize(game, 5), 1);
	assert.equal(getJournalEntry(game, 5, 0, 1), null);
	assert.deepEqual(getJournalEntry(game, 5, 0, 0), {
		Text: 77,
		Chapter: 5,
		Section: 0,
		GameTime: 112500,
	});
	setJournalEntry(game, -1, 0);
	assert.equal(game.getJournalCount(), 0);
});
test("BG2 day and hour tokens carry through a 365-day year before applying campaign offsets", () => {
	for (const [ticks, days, hour, year, day] of [
		[4499, 0, 0, 0, 0],
		[4500, 0, 1, 0, 0],
		[112500, 1, 1, 0, 1],
		[39419999, 364, 23, 0, 364],
		[39420000, 365, 0, 1, 0],
	]) {
		const out = {};
		const put = (key, value) => {
			out[key] = value;
		};
		assert.equal(
			getJournalGameTime(ticks, { SetToken: put, setVar: put, getString: (ref) => ref }),
			15980,
		);
		assert.deepEqual(out, {
			GAMEDAYS: String(days),
			HOUR: String(hour),
			YEAR: String(year),
			DAYANDMONTH: day,
		});
	}
});
