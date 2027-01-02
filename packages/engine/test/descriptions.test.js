// SPDX-License-Identifier: GPL-2.0-or-later
// DESCTEXT-1: one layout for the texts of items and spells.
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { readDescription, showDescription, showHint } from "../src/GUIScripts/Descriptions.js";

const AXE = [
	"Bala's Axe",
	"Bala was a prince of a clan, which was enslaved by a cruel mage. He crept into the lair one night.",
	" ",
	"STATISTICS:",
	"",
	"Combat abilities:",
	"– Hit target is affected by Miscast Magic for 100 seconds ",
	"",
	"Charge abilities:",
	"– Dispel Magic once per day",
	"  Range: 40 ft.",
	"",
	"Damage: 1d8 (slashing)",
	"Requires:",
	" 10 Strength",
	" 9 Dexterity",
	"",
	"Weight: 6",
].join("\n");

test("a description is read into its parts by its signs, not by its words", () => {
	assert.deepEqual(
		readDescription(AXE).map(({ part, text }) => `${part}: ${text.slice(0, 40)}`),
		[
			"text: Bala's Axe",
			"blank: ",
			"text: Bala was a prince of a clan, which was e",
			"blank: ",
			"heading: STATISTICS:",
			"blank: ",
			"heading: Combat abilities:",
			"item: Hit target is affected by Miscast Magic ",
			"blank: ",
			"heading: Charge abilities:",
			"item: Dispel Magic once per day",
			"detail: Range: 40 ft.",
			"blank: ",
			"row: Damage: 1d8 (slashing)",
			"row: Requires: 10 Strength, 9 Dexterity",
			"row: Weight: 6",
		],
	);
});

test("a list without dashes and a sentence with a colon stay what they are", () => {
	const list = readDescription("The effects vary:\n  10th – 14th: 2 rounds\n  15th: 3 rounds");
	assert.deepEqual(
		list.map(({ part, text }) => [part, text]),
		[
			["heading", "The effects vary:"],
			["item", "10th – 14th: 2 rounds"],
			["item", "15th: 3 rounds"],
		],
	);
	assert.equal(readDescription(`He said: ${"word ".repeat(50)}`)[0].part, "text");
	assert.deepEqual(readDescription(""), []);
});

/** Letters 4 wide, spaces 2, lines 10 high. */
function area(width) {
	const font = new Font(null, 10, 8);
	for (let code = 33; code < 127; code++)
		font.createGlyphForCharSprite(code, { Frame: { w: 4, h: 8, y: 8 } });
	font.createGlyphForCharSprite(0x2013, { Frame: { w: 4, h: 8, y: 8 } });
	font.createGlyphForCharSprite(32, { Frame: { w: 2, h: 8, y: 8 } });
	return new TextArea(new Region(0, 0, width, 400), font);
}

/** The lines of an area: y, x and the text. */
const lines = ({ textContainer }) =>
	textContainer.layout.flatMap(({ content, regions }) =>
		regions.map(({ region, inset, beginCharIdx, endCharIdx }) => [
			region.y,
			region.x + inset,
			content.text.slice(beginCharIdx, endCharIdx).trim(),
		]),
	);

const ee = { gameType: "bg2ee" };

test("a long line of a list goes on under its text, and the line after it is where it belongs", () => {
	const text = area(120);
	showDescription(text, "Abilities:\n– aaaa bbbb cccc dddd eeee ffff gggg hhhh\n\nWeight: 6", ee);
	const shown = lines(text);
	assert.deepEqual(
		shown.map(([y]) => y),
		shown.map((_, i) => i * 10),
		"no line is lost and none is doubled",
	);
	const [heading, first, second, ...rest] = shown;
	assert.equal(heading[1], 0);
	assert.ok(
		first[1] > 0 && second[1] > first[1],
		"the second line stands under the text, right of the dash",
	);
	assert.deepEqual(rest.at(-2)[2], "");
	assert.deepEqual(rest.at(-1).slice(1), [0, "Weight: 6"]);
});

test("a text that begins with a name and a colon is a text, whatever its length", () => {
	for (const text of [
		"BASTARD SWORD: The bastard sword is a double-edged sword and can be wielded with one or two hands.",
		`DAGGER: ${"The dagger is generally used by Mages and Thieves. ".repeat(5).trim()}`,
	])
		assert.equal(readDescription(text)[0].part, "text", text.slice(0, 20));
	assert.equal(readDescription("Weight: 6")[0].part, "row");
});

test("a hint has more room around it, once, and a classic game keeps its box", () => {
	const text = area(200);
	const before = text.getMargins();
	showHint(text, "First", ee);
	const room = text.getMargins();
	for (const side of ["left", "top", "right", "bottom"]) assert.ok(room[side] > before[side], side);
	showHint(text, "Second", ee);
	assert.deepEqual(text.getMargins(), room, "a second text does not shrink the box again");
	const old = area(200);
	const own = old.getMargins();
	showHint(old, "First", { gameType: "bg2" });
	assert.deepEqual(old.getMargins(), own);
});
