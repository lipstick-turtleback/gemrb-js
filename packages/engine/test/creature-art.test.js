// SPDX-License-Identifier: GPL-2.0-or-later
// CREATUREART-1: the rows of avatars.2da that the games' own files correct (data/unhardcoded/ee-creatures.js).

import assert from "node:assert/strict";
import test from "node:test";
import { parseAvatarTables } from "../src/core/Avatars.js";
import { CharAnimations } from "../src/core/CharAnimations.js";
import { UNHARDCODED_BG2EE as upstream } from "../src/data/unhardcoded/bg2ee.js";
import { correctCreatures, correctDolls } from "../src/data/unhardcoded/ee-creatures.js";
import { UNHARDCODED_BG2EE, UNHARDCODED_BGEE } from "../src/data/unhardcoded/index.js";

const TABLE = "avatars.2da";
const ids = (text) =>
	text
		.split("\n")
		.filter((line) => /^0x/i.test(line))
		.map((line) => Number.parseInt(line, 16));
const cells = (text, id) =>
	text
		.split("\n")
		.find((line) => Number.parseInt(line, 16) === id && /^0x/i.test(line))
		?.trim()
		.split(/\s+/);

test("CREATUREART-1: a corrected row replaces its own, a new one goes where its number belongs", () => {
	const text = "2DA V1.0\n*\n AT\n0x10 A\n0x30 C\n";
	assert.equal(
		correctCreatures(text, ["0x20 B", "0x30 D", "0x40 E"]),
		"2DA V1.0\n*\n AT\n0x10 A\n0x20 B\n0x30 D\n0x40 E\n",
	);
});

test("CREATUREART-1: the table stays whole and in order", () => {
	const before = ids(upstream[TABLE]);
	const after = ids(UNHARDCODED_BG2EE[TABLE]);
	assert.deepEqual(
		after,
		[...after].sort((a, b) => a - b),
	);
	assert.equal(new Set(after).size, after.length);
	assert.deepEqual(
		after.filter((id) => !before.includes(id)),
		[
			0x7314, 0x7604, 0x7802, 0x7f3f, 0x7f40, 0x7f41, 0x7f42, 0x7f43, 0x7f44, 0x7f50, 0x7f51,
			0x7f52, 0x7f53, 0x7f54, 0x7f55, 0x7f56, 0x7f60, 0x7f61, 0xe265, 0xe266,
		],
	);
	assert.equal(parseAvatarTables({ avatarsText: UNHARDCODED_BG2EE[TABLE] }).length, after.length);
	for (const id of before) assert.equal(cells(UNHARDCODED_BG2EE[TABLE], id).length, 9);
});

test("CREATUREART-1: creatures get the art the game names for them", () => {
	const row = (id) => cells(UNHARDCODED_BG2EE[TABLE], id);
	assert.equal(row(0x7f3b)[1], "MSOG", "the solar without the black haze");
	assert.deepEqual(row(0x6300).slice(1, 5), ["CHMT1", "CHMT2", "CHMT3", "CHMT4"]);
	assert.deepEqual(row(0x6112).slice(1, 5), ["CDFB1", "CDFB2", "CDFB3", "CDFF4"]);
	assert.equal(row(0x6403)[7], "0", "a skeleton is colored");
	assert.equal(row(0x1300)[7], "1", "Demogorgon is not");
	assert.deepEqual([row(0x7f41)[1], row(0x7f41)[7]], ["MDJL", "E1"]);
	assert.deepEqual(
		[row(0x7701)[7], row(0x7702)[7]],
		["RE", "GA"],
		"GHAST-1: a ghast is no revenant",
	);
	assert.equal(row(0x8000)[7], "0", "a gnoll's art is marked for coloring");
	// numbers past the new rows still find the rows they had
	for (const id of [0x7f44, 0x7f56, 0x7f61])
		assert.deepEqual(row(id).slice(1), row(0x7f3e).slice(1));
	assert.equal(row(0xe266)[1], row(0xe230)[1]);
});

test("CREATUREART-1, DOLLART-1: BG1:EE has the same creatures and figures", () => {
	// GemRB's table for BG1:EE has the same rows, and the animation files of both games agree on them
	for (const name of [TABLE, "pdolls.2da", "shtable.2da", "walksnd.2da"])
		assert.ok(UNHARDCODED_BGEE[name] === UNHARDCODED_BG2EE[name], name);
	assert.equal(
		cells(UNHARDCODED_BGEE[TABLE], 0x6403)[7],
		"0",
		"a skeleton is no longer bright yellow",
	);
});

test("HALFPALETTE-1: the frames of G2 take the second palette", () => {
	const files = new Set(["MFIEG2B", "MFISG2B", "MDJL_E2"]);
	const name = (base, pal2, stance, type = 4) =>
		CharAnimations.prototype.halfPalette.call(
			{
				getAnimType: () => type,
				addVHR2Suffix: CharAnimations.prototype.addVHR2Suffix,
				stanceID: stance,
				services: { getPalette: (ref) => (files.has(ref) ? {} : null) },
			},
			base,
			pal2,
		);
	const [strikes, walks] = [0, 10]; // IE_ANI_ATTACK is in G21, IE_ANI_WALK in G11
	assert.deepEqual(
		[walks, strikes].map((stance) => name("MFIE", "G1", stance)),
		["MFIEG1B", "MFIEG2B"],
	);
	assert.deepEqual(
		[walks, strikes].map((stance) => name("MFIS", "G1", stance)),
		["MFISG1B", "MFISG2B"],
	);
	assert.deepEqual(
		[walks, strikes].map((stance) => name("MFIE", "G3", stance)),
		["MFIEG31", "MFIEG3B"],
	);
	assert.equal(name("MFIG", "G1", strikes), "MFIGG1B", "the fire giant has one for both");
	assert.equal(name("MDJL", "E1", strikes), "MDJL_E2");
	assert.equal(name("MDJL", "E1", walks), null, "null: the name upstream makes");
	assert.equal(name("NIRO", "RD", strikes), null);
	assert.equal(name("MDOG", "WI", strikes, 14), null);
});

test("DOLLART-1: the inventory figure has the race, sex, class and armor of its owner", () => {
	const doll = (id) => cells(UNHARDCODED_BG2EE["pdolls.2da"], id).slice(1);
	const figure = (name, size) => [1, 2, 3, 4].map((armor) => `${name}${armor}INV`).concat(size);
	assert.deepEqual(doll(0x6012), figure("CDFC", "S"), "a cleric, dwarf and woman");
	assert.deepEqual(doll(0x6104), figure("CGMF", "H"), "a gnome is no halfling");
	assert.deepEqual(doll(0x6214), figure("CGFW", "S"), "a gnome mage is no thief");
	assert.deepEqual(doll(0x6300), figure("CHMT", "L"), "a thief in chain keeps the hood");
	assert.deepEqual(doll(0x6000), figure("CHMC", "L"));
	assert.deepEqual(doll(0x6500), [...Array(4).fill("CHMM1INV"), "L"]);
	assert.deepEqual(doll(0x6402), [...Array(4).fill("CMNKINV"), "M"]);
	assert.deepEqual(doll(0x7201)[0], "MBER1INV", "beasts stay");
	const table = upstream["pdolls.2da"];
	assert.deepEqual(doll(0x6203), cells(table, 0x6203).slice(1), "no art for a halfling mage");
	assert.deepEqual(ids(correctDolls(table)), ids(table));
});
