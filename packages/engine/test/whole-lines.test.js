// SPDX-License-Identifier: GPL-2.0-or-later
// WHOLELINES-1: a scrolled text never shows a part of a line.
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { TextContainer, TextSpan } from "../src/core/GUI/TextSystem/TextContainer.js";

const font = new Font(null, 10, 8);
for (let code = 32; code < 127; code++)
	font.createGlyphForCharSprite(code, { Frame: { w: 4, h: 8, y: 8 } });

/** Which part of ten lines, each 10 high, shows in a box from 100 to 100 + height: [from, to] in the text's own pixels. */
function shown({ whole = true, scroll = 0, height, margin = 0, text = null }) {
	const box = new TextContainer(new Region(0, 0, 200, 100), font);
	box.setMargin(margin, 0, margin, 0);
	box.wholeLines = () => whole;
	if (text) box.appendContent(new TextSpan(text, null, null));
	else for (let i = 0; i < 10; i++) box.appendContent(new TextSpan(`line ${i}\n`, null, null));
	let clip = null;
	const video = { setScreenClip: (region) => (clip = region) };
	box.willDraw(video, new Region(0, 100 - scroll, 200, 100), new Region(0, 100, 200, height));
	const from = clip.y - 100 + scroll - margin;
	return [from, from + clip.h];
}

test("a line cut by the edge of its box stays away until there is room for it", () => {
	assert.deepEqual(shown({ height: 45 }), [0, 40]);
	assert.deepEqual(shown({ scroll: 35, height: 45 }), [40, 80], "at the top too");
	assert.deepEqual(shown({ height: 48 }), [0, 48], "the space under the letters may be cut");
	assert.deepEqual(shown({ height: 100 }), [0, 100]);
});

test("the margins of a text count as its edges", () => {
	assert.deepEqual(shown({ height: 53, margin: 4 }), [0, 40]);
});

test("a long text in one piece is cut between its lines", () => {
	const text = Array.from({ length: 10 }, (_, i) => `row ${i}`).join("\n");
	assert.deepEqual(shown({ text, scroll: 15, height: 50 }), [20, 60]);
});

test("a low box and a classic game show what they can", () => {
	const box = new TextArea(new Region(0, 0, 200, 100), font);
	assert.equal(box.showsWholeLines(100), false, "a classic game");
	box.wholeLines = true;
	assert.equal(box.showsWholeLines(30), true);
	assert.equal(box.showsWholeLines(29), false);
	assert.deepEqual(shown({ whole: false, height: 45 }), [0, 45]);
});

test("the entries of a list go by the height of the list, not by their own", () => {
	const box = new TextArea(new Region(0, 0, 200, 100), font);
	box.wholeLines = true;
	box.setSelectOptions([{ value: 0, text: "first\nsecond" }], false);
	const [entry] = box.selectOptions.spans;
	assert.equal(entry.wholeLines(5), true);
	box.frame.h = 20;
	assert.equal(entry.wholeLines(5), false);
});
