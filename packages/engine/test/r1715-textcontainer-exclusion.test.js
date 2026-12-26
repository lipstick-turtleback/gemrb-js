// SPDX-License-Identifier: GPL-2.0-or-later
// TextSpan::LayoutContents' exclusion loop (TextContainer.cpp:100–145): when a line loses all
// its width the code jumps to `newline`, which only starts the NEXT line — upstream never skips
// the rows an exclusion covers. The port advanced `lineRgn.y` to the exclusion's bottom, so a
// blocked line landed one or more rows lower than upstream (wave-13 S5-08).

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TextContainer } from "../src/core/GUI/TextSystem/TextContainer.js";

/** 5px glyphs, 10px lines — the same deterministic metrics the other layout pins use. */
function stubFont() {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	return font;
}

const rows = (container) =>
	container.layout.flatMap((line) => line.regions.map((r) => [r.region.y, r.region.w]));

test("a fully covered line starts the next one one lineheight down, not past the block", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	// Everything is excluded: each attempt loses its width and jumps to `newline`. Upstream
	// then gives up after two character-less lines (:199–202), one lineheight apart. The old
	// row skip put the second line at the exclusion's bottom (y = 100).
	container.contentRegionForRect = () => new Region(0, 0, 100, 100);
	container.appendSpan("abcdefghij", null, false, false);
	assert.deepEqual(rows(container), [
		[0, 0],
		[10, 0],
	]);
});

test("without an exclusion the same text still lays out at the origin", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.appendSpan("abcdefghij", null, false, false);
	assert.deepEqual(rows(container), [[0, 50]], "10 glyphs of 5px");
});

test("a word that cannot fit beside an exclusion gets the next full line", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	const first = new Region(0, 0, 80, 10);
	container.contentRegionForRect = (rect) => (rect.intersectsRegion(first) ? first : null);
	container.appendSpan("gem-baldur.ini", null, false, false);
	assert.deepEqual(rows(container), [
		[0, 20],
		[10, 70],
	]);
});
