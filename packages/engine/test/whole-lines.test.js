// SPDX-License-Identifier: GPL-2.0-or-later
// WHOLELINES-1: a scrolled text never shows a part of a line.
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { TextContainer, TextSpan } from "../src/core/GUI/TextSystem/TextContainer.js";

const font = new Font(null, 10, 8);
for (let code = 32; code < 127; code++)
	font.createGlyphForCharSprite(code, { Frame: { w: 4, h: 8, y: 8 } });

/** The rows of ten lines, each 10 high, that are drawn in a box from 100 to 100 + height. */
function drawn(whole, scroll, height) {
	const text = new TextContainer(new Region(0, 0, 200, 100), font);
	text.wholeLines = () => whole;
	for (let i = 0; i < 10; i++) text.appendContent(new TextSpan(`line ${i}\n`, null, null));
	const rows = [];
	text.drawContents = ({ regions }) => rows.push(...regions.map(({ region }) => region.y / 10));
	text.drawSelf({}, new Point(0, 100 - scroll), new Region(0, 100, 200, height));
	return rows;
}
const from = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

test("a line cut by the edge of its box stays away until there is room for it", () => {
	assert.deepEqual(drawn(true, 0, 45), from(0, 3));
	assert.deepEqual(drawn(true, 35, 45), from(4, 7), "at the top too");
	assert.deepEqual(drawn(true, 0, 48), from(0, 4), "the space under the letters may be cut");
	assert.deepEqual(drawn(true, 0, 100), from(0, 9));
});

test("a low box and a classic game show what they can", () => {
	assert.deepEqual(drawn(true, 0, 15), from(0, 9));
	assert.deepEqual(drawn(false, 0, 45), from(0, 9));
});
