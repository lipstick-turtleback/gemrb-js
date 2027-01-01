// TLKImporter tag resolution (plugins/TLKImporter/TLKImporter.cpp:104–424) — was not ported:
// <CHARNAME>, <PRO_HESHE>, <DURATION> … showed literally.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { TLKImporter } from "@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js";
import { Table } from "../src/core/Table.js";

const strings = new Map([
	[1, { text: "first", flags: 1 }],
	[10, { text: "he", flags: 1 }],
	[11, { text: "she", flags: 1 }],
	[20, { text: "Hello <CHARNAME>, <PRO_HESHE> said.", flags: 1 | 4 }],
	[21, { text: "Rested for <DURATION>.", flags: 1 }],
]);
const actor = (name, sex) => ({ getName: () => name, getStat: (s) => (s === IE.IE_SEX ? sex : 0) });

function importer({ speaker = null, pc = actor("Abdel", 1), tokens = new Map() } = {}) {
	const gender = new Table("2DA V1.0\n0\n          TYPE MALE FEMALE\nPRO_HESHE 0    10   11\n");
	return new TLKImporter({
		getEntry: (ref) => strings.get(ref) ?? null,
		loadTable: (name) => (name === "gender" ? gender : null),
		getSpeaker: () => speaker,
		getGame: () => ({ getPC: () => pc, findPC: () => null }),
		getTokenDictionary: () => tokens,
	});
}

test("entries flagged with tokens resolve on read; built-in and gender tokens (:190–255)", () => {
	assert.equal(importer().getString(20), "Hello Abdel, he said.");
	assert.equal(
		importer({ pc: actor("Imoen", IE.SEX_FEMALE) }).getString(20),
		"Hello Imoen, she said.",
	);
});

test("plain entries resolve only with RESOLVE_TAGS; the token dictionary is case-insensitive", () => {
	const tokens = new Map([["duration", "8 hours"]]);
	const tlk = importer({ tokens });
	assert.equal(tlk.getString(21), "Rested for <DURATION>.");
	assert.equal(tlk.getString(21, 16 /* RESOLVE_TAGS */), "Rested for 8 hours.");
});

test("ResolveTags: %d becomes {}, [voice directives] drop, spaces inside tokens are skipped (:288–344)", () => {
	const tlk = importer({ tokens: new Map([["GOLD", "12"]]) });
	assert.equal(
		tlk.resolveTags("[SOUND]Paid < GOLD > gold, %d xp, 50%"),
		"Paid 12 gold, {} xp, 50%",
	);
	assert.equal(tlk.resolveTags("<TM>"), "\u0099");
	assert.equal(tlk.resolveTags("<UNKNOWN>!"), "!");
});

test("GetString: strref 0 is empty unless ALLOW_ZERO; STRREFON prefixes the number (:356–419)", () => {
	const tlk = importer();
	assert.equal(tlk.getString(0), "");
	assert.equal(tlk.getString(10, 1 /* STRREFON */), "10: he");
});

test("the Enhanced Editions' time-of-day tokens follow the game clock (TOKEN-DAY-1)", () => {
	const words = ["day", "night", "morning", "afternoon", "evening"];
	const at = (hour, dayParts = { day: 1, night: 2, morning: 3, afternoon: 4, evening: 5 }) =>
		new TLKImporter({
			getEntry: (ref) => ({ text: words[ref - 1], flags: 1 }),
			getGame: () => ({
				gameTime: hour,
				time: { getHour: (time) => time },
				isDay: () => hour >= 5 && hour <= 20,
				getPC: () => actor("Abdel", 1),
			}),
			dayParts,
		}).resolveTags("<DAYNIGHTALL>/<daynight>/<PRO_CHARNAME>");
	// IESDP bgeetokens.htm: both sides of every border
	const all = [5, 6, 11, 12, 17, 18, 21, 22].map((hour) => at(hour).split("/")[0]);
	assert.deepEqual(all, [
		"night",
		"morning",
		"morning",
		"afternoon",
		"afternoon",
		"evening",
		"evening",
		"night",
	]);
	assert.equal(at(12), "afternoon/day/Abdel");
	assert.equal(at(23), "night/night/Abdel");
	assert.equal(at(12, null), "//", "a game without the strings keeps upstream's empty text");
});

test("a recording that the game never shipped is a note, once, and plays nothing (QUIETLOG-1)", (t) => {
	const lines = [];
	const writer = { writeLogMessage: (line) => lines.push(line.message), flush() {} };
	const before = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	addLogWriter(writer);
	t.after(() => {
		removeLogWriter(writer);
		setMainLogLevel(before);
	});
	const played = [];
	const tlk = new TLKImporter({
		getEntry: (ref) => ({
			text: "You cannot rest; there are monsters nearby.",
			flags: 3,
			soundRef: ref === 16500 ? "ERROR17" : "ERROR10",
		}),
		hasSound: (name) => name === "ERROR10",
		audio: {
			getAudioSettings: () => null,
			getAudioPlayback: () => ({ play: (name) => played.push(name) }),
			setStrrefHandle: () => {},
		},
	});
	for (const ref of [16500, 16500, 16493])
		assert.match(tlk.getString(ref, STRING_FLAGS.SOUND), /^You cannot rest/);
	assert.deepEqual(played, ["ERROR10"]);
	assert.equal(tlk.getStringBlock(16500).Sound, "");
	assert.equal(tlk.getStringBlock(16493).Sound, "ERROR10");
	assert.equal(lines.filter((one) => /No recording/.test(one)).length, 1);
});
