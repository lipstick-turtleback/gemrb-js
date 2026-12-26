// SPDX-License-Identifier: GPL-2.0-or-later
// What the first set of release pictures showed (audit-release-pictures-2026-12-24.md).
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { labelCase } from "../src/core/GUI/Label.js";
import { SaveGame } from "../src/core/SaveGame.js";
import { parseChapter } from "../src/core/SaveGameIterator.js";
import { shareFont } from "../src/GUIScripts/GUICommon.js";
import { loadSlotDate } from "../src/GUIScripts/GUILOAD.js";
import { saveTime } from "../src/GUIScripts/GUISAVE.js";

test("a label written in lower case reads as its neighbours do (LABELCASE-1)", () => {
	const cases = {
		information: "Information",
		"level up": "Level Up",
		"center on party member": "Center on Party Member",
		"time spent with party": "Time Spent With Party",
		"dual-class": "Dual-Class",
		"Full Screen": "Full Screen", // already as the others
		"CLASS KIT": "CLASS KIT",
		"Click to select a race.": "Click to select a race.",
		"100%": "100%",
		"": "",
	};
	for (const [text, wanted] of Object.entries(cases)) assert.equal(labelCase(text), wanted);
});

/** A saved game with nothing but its header and these global variables. */
function savedGame(globals, { count = globals.length } = {}) {
	const bytes = new Uint8Array(0x60 + globals.length * 84);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("GAMEV2.0"));
	view.setUint32(0x38, 0x60, true);
	view.setUint32(0x3c, count, true);
	globals.forEach(([name, value], i) => {
		bytes.set(new TextEncoder().encode(name), 0x60 + i * 84);
		view.setUint32(0x60 + i * 84 + 0x28, value, true);
	});
	return new MemoryStream("test.gam", bytes);
}

test("the chapter of a save comes from its own global variables (SAVECHAPTER-1)", () => {
	assert.equal(
		parseChapter(
			savedGame([
				["CHAPTERS", 9],
				["Chapter", 2],
				["GOLD", 5],
			]),
		),
		2,
	);
	assert.equal(parseChapter(savedGame([["GOLD", 5]])), null);
	assert.equal(parseChapter(null), null);
	// a damaged count ends with the file
	assert.equal(parseChapter(savedGame([["GOLD", 5]], { count: 0xffffffff })), null);

	let reads = 0;
	const save = new SaveGame("/save/1", "One", "BALDUR", "1-One", 0, 1, {
		parseChapter: () => (reads++, 3),
	});
	save.getGame = () => null;
	assert.deepEqual([save.getChapter(), save.getChapter(), reads], [3, 3, 1]);
});

test("Save and Load both name the chapter of the save, not that of the game (SAVECHAPTER-1)", () => {
	const save = { getChapter: () => 2, getGameDate: () => "10 hours" };
	const svc = { gameType: "bg2ee", getString: (ref) => `[${ref}]`, getGameVar: () => 6 };
	assert.equal(saveTime(svc, save, svc), loadSlotDate(svc, "10 hours", save));
	const own = saveTime(svc, save, svc);
	const running = saveTime(svc, { getGameDate: save.getGameDate }, svc);
	assert.match(own, /^\[\d+\], 10 hours$/);
	assert.notEqual(own, running);
	assert.equal(loadSlotDate(svc, "10 hours", { getChapter: () => null }), "10 hours");
});

test("a name takes the font of the class beside it (NAMEFONT-1)", () => {
	const name = {
		font: "NORMAL",
		setFont(font) {
			this.font = font;
		},
	};
	shareFont(name, { font: "STONESML" });
	assert.equal(name.font, "STONESML");
	shareFont(name, null);
	shareFont(null, { font: "NORMAL" });
	assert.equal(name.font, "STONESML");
});
