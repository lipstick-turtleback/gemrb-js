// SPDX-License-Identifier: GPL-2.0-or-later
// Paragraph layout law: GemMarkup `[p]` sets the TextSpan frame.w to -1
// (GemMarkup.cpp:148–152, 172–177) and TextSpan::LayoutInFrameAtPoint takes the
// remainder of the current line (TextContainer.cpp:45–73); after a block fills
// the line remainder the next content drops below it (the exclusion advance,
// TextContainer.cpp:554–568). This is what makes each dialogue message sit on
// its own line inside the message pane.

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { TextContainer } from "../src/core/GUI/TextSystem/TextContainer.js";

/** 5px glyphs, 10px lines — deterministic metrics for the layout law. */
function stubFont() {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	return font;
}

const rowsOf = (container) => [
	...new Set(container.layout.flatMap((l) => l.regions.map((r) => r.region.y))),
];

test("inline span flows at the layout point; paragraph span takes the line remainder", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();

	container.appendSpan("Ab - ", null, false, false); // inline: 5 glyphs = 25px
	container.appendSpan("cdefghij", null, false, true); // paragraph: remainder 75px

	assert.equal(container.layout.length, 2);
	const inline = container.layout[0].regions[0];
	const block = container.layout[1].regions[0];
	assert.deepEqual([inline.region.x, inline.region.w], [0, 25]);
	assert.equal(block.region.x, 25, "the paragraph continues after the inline run");
	assert.equal(block.region.w, 75, "frame.w=-1 takes the remainder (TextContainer.cpp:56–59)");
	assert.equal(inline.region.y, block.region.y, "both runs share row 0");
	// markup spans bypass `AppendText` upstream (`GemMarkup.cpp:206` AppendContent), so they never
	// reach `textLen`; only the parser's plain runs (`:246`) and `AppendText` itself do
	// (TXT-02, r2106). The old expectation of 13 pinned the port's appending path.
	assert.equal(container.textLen, 0, "markup spans are not counted");
	container.appendText("tail");
	assert.equal(container.textLen, 4, "AppendText counts what it appends");
});

test("a paragraph wraps inside its remainder and later content resumes on a fresh line", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();

	container.appendSpan("Ab - ", null, false, false); // 25px consumed
	container.appendSpan("cdefghijklmnop", null, false, true); // block claims the remainder
	container.appendText("tail");

	const rows = rowsOf(container);
	assert.deepEqual(rows, [0, 10]);
	const tail = container.layout[container.layout.length - 1].regions[0];
	assert.equal(tail.region.x, 0, "the exclusion advance wraps to the next row (:558–562)");
	assert.equal(tail.region.y, 10);
	assert.equal(container.text(), "Ab - cdefghijklmnoptail");
});

test("paragraph + trailing newline stays one layout region", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.appendSpan("[msg]\n", null, false, true);
	assert.equal(container.layout.length, 1);
	assert.equal(container.layout[0].regions.length, 1);
	assert.equal(container.layout[0].regions[0].endCharIdx, 6);
});

test("TextArea dialogue markup puts each message on its own line (DisplayStringName law)", () => {
	const font = stubFont();
	const area = new TextArea(new Region(0, 0, 200, 300), font);
	// The exact DisplayFormatName shape (DisplayMessage.cpp:23–28): speaker prefix
	// inline, message inside [p], repeated per line.
	area.appendText("[color=FF0000FF]Aerie - [/color][p]Who are you?[/p]");
	area.appendText("[color=00FF00FF]Jaheira - [/color][p]Hold on, friend.[/p]");

	const rows = rowsOf(area.textContainer);
	assert.equal(rows.length, 2, "one row per dialogue message");
	const first = area.textContainer.layout[0].regions[0];
	assert.equal(first.region.x, 0, "the speaker prefix starts at the left margin");
	const second = area.textContainer.layout[2].regions[0];
	assert.equal(second.region.y, rows[1]);
	assert.equal(second.region.x, 0, "the second message starts at the left margin");
	assert.ok(area.contentHeight() >= 20, "the pane grew past a single row");
});

test("SPANWRAP-1: a word that moves to the next line is not started on the line before", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.appendSpan("edit the ", null, false, false); // 45px of 100
	container.appendSpan("gem-baldur.ini", null, false, false); // 70px: the next line
	const { content, regions } = container.layout[1];
	const drawn = [];
	content.font = {
		print: (rect, text) => {
			drawn.push([rect.x, rect.y, text]);
			return text.length;
		},
	};
	content.drawContentsInRegions(regions, new Region(0, 0, 0, 0), {});
	assert.deepEqual(drawn, [[0, 10, "gem-baldur.ini"]]);
});
