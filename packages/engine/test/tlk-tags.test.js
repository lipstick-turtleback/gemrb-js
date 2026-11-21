// TLKImporter tag resolution (plugins/TLKImporter/TLKImporter.cpp:104–424) — was not ported:
// <CHARNAME>, <PRO_HESHE>, <DURATION> … showed literally.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Table } from "../src/core/Table.js";
import { IE } from "../src/includes/ie_stats.js";
import { TLKImporter } from "../src/plugins/TLKImporter/TLKImporter.js";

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
