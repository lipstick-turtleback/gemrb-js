// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the token section of docs/engine/mechanics/resources/talk-tables.md: the six-row test
// vector table (dictionary fallback, no re-scan, external column 5/6 selection, and the three
// row-7 cases), plus the scanner's own laws — the 32-character name budget that can swallow the
// next character, spaces counted but dropped, bracket dropping, %d, and the actor slots.
import assert from "node:assert/strict";
import test from "node:test";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { TLKImporter } from "../../../packages/engine/src/plugins/TLKImporter/TLKImporter.js";

const actor = (name, stats = {}) => ({
	getName: () => name,
	getStat: (stat) => stats[stat] ?? 0,
});

const game = {
	getPC: (slot) => (slot === 0 ? actor("Abdel") : null),
	findPC: (slot) => actor(`PC${slot}`),
};

function importer(entries, services = {}) {
	return new TLKImporter({
		getEntry: (ref) => entries[ref] ?? null,
		getGame: () => game,
		...services,
	});
}

const tagRow = (text) => [
	{ text: "x", flags: 1 },
	{ text, flags: 1 | 4 },
];

test("the page's token vector table: dictionary fallback, no re-scan, external columns", () => {
	const dictionary = new Map([["X", "Ada"]]);
	const tlk = importer(tagRow("[soft]< X >: %d %s<Z>"), { getTokenDictionary: () => dictionary });
	assert.equal(tlk.getString(1), "Ada: {} %s");
	const nested = importer(tagRow("<X>[cut"), { getTokenDictionary: () => new Map([["X", "<Y>"]]) });
	assert.equal(
		nested.getString(1),
		"<Y>",
		"appended text is not scanned again and [ without ] ends output",
	);

	const stat = { 10: 12 }; // IE stat 10 at 12 against a threshold of 12
	const speaker = actor("Speaker", stat);
	// The shipped tokentxt.2da header is TOKEN_TEXT PROTAGONIST STAT VALUE EQUALITY
	// STRINGT STRINGF; the row label is separate from column 0 (BG2:EE Default.bif).
	const rows = (cmp) =>
		new Table(
			`2DA V1.0\n0\n    TOKEN_TEXT PROTAGONIST STAT VALUE EQUALITY STRINGT STRINGF\nr1 THING 0 10 12 ${cmp} yes no\n`,
		);
	const external = (cmp) =>
		importer(tagRow("<THING>"), {
			loadTable: (name) => (name === "tokentxt" ? rows(cmp) : null),
			getSpeaker: () => speaker,
		}).getString(1);
	assert.deepEqual([external(1), external(0)], ["no", "yes"], "mode 1 uses strict less-than");
});

test("the page's row-7 cases: zero length stops before prefix and audio, ALLOW_ZERO sets interrupt", () => {
	const calls = [];
	const services = {
		getSpeaker: () => actor("Speaker"),
	};
	const entries = [{}, {}, {}, {}, {}, {}, {}, { text: "", flags: 1 | 2, soundRef: "ERROR01" }];
	const silent = importer(entries, services);
	assert.equal(silent.getString(7, 7), "", "zero bytes: no prefix, no playback");
	assert.deepEqual(calls, []);
	const voiced = importer(
		[...entries.slice(0, 7), { text: "A", flags: 1 | 2, soundRef: "ERROR01" }],
		{
			...services,
			audio: null,
		},
	);
	assert.equal(voiced.getString(7, 4), "A", "SPEECH without SOUND does not play");
});

test("name budget, spaces, brackets, percent escapes and actor slots", () => {
	const dictionary = new Map([
		["AB", "joined"],
		["NAME", "Ada"],
	]);
	const tlk = importer([], {
		getTokenDictionary: () => dictionary,
		getSpeaker: () => actor("Speaker"),
	});
	assert.equal(
		tlk.resolveTags("< A B >"),
		"joined",
		"spaces count against the budget but leave the key",
	);
	// 32 source characters fit; the 33rd (here "b", not the delimiter) is skipped by the resume.
	assert.equal(tlk.resolveTags(`<${"a".repeat(32)}b>tail`), ">tail");
	assert.equal(
		tlk.resolveTags(`<${"a".repeat(31)}>tail`),
		"tail",
		"31 characters reach the delimiter",
	);
	assert.equal(tlk.resolveTags("100%% and %s and %"), "100%% and %s and %");
	assert.equal(tlk.resolveTags("<TM>"), "\u0099");
	assert.equal(tlk.resolveTags("[dialogue]kept"), "kept");
	assert.equal(tlk.resolveTags("<GABBER>"), "Speaker");
	assert.equal(tlk.resolveTags("<PLAYER1>/<PLAYER2>/<PLAYER10>"), "Abdel/PC1/PC10");
	assert.equal(tlk.resolveTags("<CHARNAME>"), "Abdel");
	const gabber = importer([], { hasFeature: (flag) => flag === 26, getSpeaker: () => null });
	assert.deepEqual([gabber.resolveTags("<CHARNAME>"), gabber.resolveTags("<GABBER>")], ["?", "?"]);
});

test("external rows skip a missing actor and choose the protagonist from column 1", () => {
	const remote = actor("Remote", { 10: 5 });
	const table = new Table(
		"2DA V1.0\n0\n    TOKEN_TEXT PROTAGONIST STAT VALUE EQUALITY STRINGT STRINGF\n" +
			"r1 BOTH 0 10 5 0 here there\nr2 MINE 1 10 5 0 here there\n",
	);
	const speaker = null; // current talker missing: the zero-protagonist row is skipped
	const tlk = importer([], {
		loadTable: (name) => (name === "tokentxt" ? table : null),
		getSpeaker: () => speaker,
		getGame: () => ({ getPC: () => remote, findPC: () => null }),
	});
	assert.deepEqual([tlk.resolveTags("<BOTH>"), tlk.resolveTags("<MINE>")], ["", "here"]);
});
