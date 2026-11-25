// SPDX-License-Identifier: GPL-2.0-or-later
// Paragraph layout law: GemMarkup `[p]` sets the TextSpan frame.w to -1
// (GemMarkup.cpp:148–152, 172–177) and TextSpan::LayoutInFrameAtPoint takes the
// remainder of the current line (TextContainer.cpp:38–44); after a block fills
// the line remainder the next content drops below it (the exclusion advance,
// TextContainer.cpp:572–587). This is what makes each dialogue message sit on
// its own line inside the message pane.

import assert from "node:assert/strict";
import test from "node:test";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { TextContainer } from "../src/core/GUI/TextSystem/TextContainer.js";
import { Region } from "../src/core/Region.js";

/** 5px glyphs, 10px lines — deterministic metrics for the layout law. */
function stubFont() {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	return font;
}

test("inline span flows at the layout point; paragraph span takes the line remainder", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.margin = { top: 0, right: 0, bottom: 0, left: 0 };

	container.appendSpan("Ab - ", null, false, false); // inline: 5 glyphs = 25px
	container.appendSpan("cdefghij", null, false, true); // paragraph: remainder 75px = 15 glyphs

	// Both runs land on row 0 (y equal); the paragraph continues after the inline
	// run and claims the remainder of that line.
	assert.equal(container.lines.length, 2);
	assert.equal(container.lines[0].x, 0);
	assert.equal(container.lines[1].x, 25);
	assert.equal(container.lines[0].y, container.lines[1].y);
	assert.equal(container.lines[1].end, container.text.length);
	// The paragraph block fills row 0; its bottom is the container height, and the
	// layout point for the next content sits below it (TextContainer.cpp:572–587).
	assert.equal(container.frame.h, 10);
});

test("a paragraph wraps inside its remainder and later content resumes on a fresh line", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.margin = { top: 0, right: 0, bottom: 0, left: 0 };

	container.appendSpan("Ab - ", null, false, false); // 25px consumed
	container.appendSpan("cdefghijklmnop", null, false, true); // 14 glyphs, remainder fits 15
	container.appendText("tail");

	// Rows: inline+paragraph share row 0, the tail sits on row 1 at x=0.
	const rows = [...new Set(container.lines.map((l) => l.y))];
	assert.equal(rows.length, 2);
	const tail = container.lines[container.lines.length - 1];
	assert.equal(tail.x, 0);
	assert.equal(container.text.slice(tail.start, tail.end), "tail");
	assert.equal(container.frame.h, 20);
});

test("paragraph + trailing newline does not double the advance", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.margin = { top: 0, right: 0, bottom: 0, left: 0 };
	container.appendSpan("[msg]\n", null, false, true);
	assert.equal(container.lines.length, 1);
	assert.equal(container.frame.h, 10);
});

test("TextArea dialogue markup puts each message on its own line (DisplayStringName law)", () => {
	const font = stubFont();
	const area = new TextArea(new Region(0, 0, 200, 300), font);
	// The exact DisplayFormatName shape (DisplayMessage.cpp:23–28): speaker prefix
	// inline, message inside [p], repeated per line.
	area.appendText("[color=FF0000FF]Aerie - [/color][p]Who are you?[/p]");
	area.appendText("[color=00FF00FF]Jaheira - [/color][p]Hold on, friend.[/p]");

	const lines = area.textContainer.lines;
	const rows = [...new Set(lines.map((l) => l.y))];
	assert.equal(rows.length, 2, "one row per dialogue message");
	// the speaker prefix consumed the leading run of row 0
	const prefix = lines.find((l) => l.y === rows[0]);
	assert.equal(prefix.x, 0);
	const second = lines.find((l) => l.y === rows[1]);
	assert.equal(second.x, 0, "the second message starts at the left margin");
	assert.ok(area.contentHeight() >= 20, "the pane grew past a single row");
});
