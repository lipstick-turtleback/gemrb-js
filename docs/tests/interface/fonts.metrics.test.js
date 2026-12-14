// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/fonts.md § "BAM font metrics" (the law the page
// delegates to `resources/bitmap-resources.md` § BAM fonts): a BAM font's metrics come from
// the *magic* frames, not from the glyphs — `BAMFontManager.cpp:65–73` takes the baseline from
// frame 0 of cycle 0 and the line height from frame 0 of cycle 1 for a multi-cycle font, and a
// one-cycle ("numeric") font has baseline 0 and line height of its frame 0. Glyphs are keyed
// `((frame << 8) | (cycle & 0xff)) + 1` in an `ieWord`, so the code wraps at 16 bits
// (`:84–89`); the numeric font maps frame N to ASCII `'0' + N` (`:85–86`). Cell size is the
// BAM frame, placement is `(0, Baseline − Frame.y)` (`Font.cpp:193–216`), and `AddGlyph` grows
// the 1024-wide page to `glyph.h + |pos.y|` (`Font.cpp:68–98`) or starts a new page when the
// glyph would pass 1024 px (`:71–74`, `:203–213`). A `STATES*` resref lifts its first three
// state icons by their X (`:26–28`, `:47–57`); a sprite shared by two cycles becomes an alias
// (`:90–100`); a char with no glyph falls back to the lowest registered code
// (`Font.cpp:235–244`).
import assert from "node:assert/strict";
import { test } from "node:test";

import { Point, Region, Size } from "../../../packages/engine/src/core/Region.js";
import { loadBamFontFromFactory } from "../../../packages/engine/src/plugins/BAMImporter/BAMFontManager.js";

/** A BAM frame: the manager only reads `Frame` and the pixels. */
const cell = (w, h, y = 0, x = 0) => ({
	Frame: { x, y, w, h },
	pixels: new Uint8Array(w * h * 4),
	getPalette: () => null,
});

/** The AnimationFactory subset `BAMFontManager::GetFont` touches (`:36–102`). */
function factory(cycles) {
	return {
		getCycleCount: () => cycles.length,
		getCycleSize: (cycle) => cycles[cycle]?.length ?? 0,
		getFrame: (frame, cycle = 0) => cycles[cycle]?.[frame] ?? null,
		getFrameWithoutCycle: () => cycles[0]?.[0] ?? null,
	};
}

/** Cycle 0 frame 0 is 13 px tall (the baseline) and frame 1 is 16 (the line height). */
/** Two cycles, so the manager takes the multi-cycle branch (`getCycleCount() <= 1`). */
const magicCycles = () => [[cell(10, 13), cell(10, 16), cell(10, 13)], [cell(10, 16)]];

test("a multi-cycle font takes baseline 13 from frame 0 and line height 16 from frame 1", () => {
	const font = loadBamFontFromFactory(factory(magicCycles()), "NORMAL");
	assert.equal(font.Baseline, 13, "BAMFontManager.cpp:71 — GetFrame(0, 0): frame 0 of cycle 0");
	assert.equal(font.LineHeight, 16, "BAMFontManager.cpp:72 — GetFrame(0, 1): frame 0 of cycle 1");
	assert.equal(font.Atlas[0].SheetRegion.w, 1024, "the page is 1024 px wide (Font.cpp:203–213)");
	// The page starts LineHeight tall and grows to the tallest drawn row: every glyph sits
	// |Baseline − Frame.y| = 13 px below the pen, so the third cell (13 + 13) and the
	// cycle-1 cell (16 + 13) beat the 16 px start, and the page ends 29 rows tall.
	assert.equal(font.Atlas[0].SheetRegion.h, 29, "highest glyph row, not LineHeight");
});

test("a numeric (one-cycle) font has baseline 0, the line height of frame 0, and ASCII digits", () => {
	const digits = Array.from({ length: 10 }, () => cell(6, 9, 2));
	const font = loadBamFontFromFactory(factory([digits]), "NUMBERS");
	assert.equal(font.Baseline, 0, "BAMFontManager.cpp:67–69 — numeric fonts have no magic glyphs");
	assert.equal(font.LineHeight, 9);
	// frame N is `'0' + N` (`:85–86`); placement is Baseline − Frame.y = −2.
	assert.equal(font.findGlyph(48).size.w, 6, "'0' is frame 0");
	assert.deepEqual(
		font.findGlyph(57).pos,
		new Point(0, -2),
		"'9' is frame 9, raised by its Frame.y",
	);
});

test("the char code is `((frame << 8) | cycle) + 1` in an ieWord, so it wraps at 16 bits", () => {
	const wide = Array.from({ length: 256 }, () => cell(1, 1));
	const tail = Array.from({ length: 256 }, () => cell(1, 1));
	const cycles = [wide, [cell(1, 1)], ...Array.from({ length: 253 }, () => []), tail];
	const font = loadBamFontFromFactory(factory(cycles), "NORMAL");
	assert.ok(font.findGlyph(1), "cycle 0 frame 0 → 1");
	assert.ok(font.findGlyph(257), "cycle 0 frame 1 → 257");
	assert.ok(font.findGlyph(2), "cycle 1 frame 0 → 2 (the low byte is the cycle)");
	assert.ok(font.findGlyph(65281), "cycle 0 frame 255 → (255 << 8) + 1");
	assert.ok(font.findGlyph(256), "cycle 255 frame 0 → 256");
	assert.ok(font.findGlyph(0), "cycle 255 frame 255 → 65536, wrapped to 0 (`:84–88`)");
});

test("the cell is the glyph size, placement is Baseline − Frame.y, and a raised glyph grows the page", () => {
	// A 13 px cell authored with Frame.y = −4 (4 px above its cell top): pos.y = 13 − (−4) = 17.
	const raised = cell(10, 13, -4);
	const font = loadBamFontFromFactory(
		factory([[cell(10, 13), cell(10, 16), raised], [cell(10, 16)]]),
		"NORMAL",
	);
	// cycle 0 frame 2 → ((2 << 8) | 0) + 1
	const glyph = font.findGlyph(513);
	assert.deepEqual(glyph.size, new Size(10, 13), "the BAM frame is the cell");
	assert.equal(glyph.pos.y, 17, "Font.cpp:194 — Baseline − Frame.y");
	assert.equal(glyph.pos.x, 0);
	assert.equal(font.Atlas[0].SheetRegion.h, 30, "Font.cpp:76–98 — h + |pos.y|");
	// A positive pos.y keeps the bitmap that far down the page (`MapSheetSegment`, Font.cpp:100).
	assert.deepEqual(glyph.segment, new Region(20, 17, 10, 13), "packed after the two magic glyphs");
});

test("a glyph that would pass 1024 px starts a new page, and the sheet keeps packing", () => {
	// 103 cells of 10 px: the first 102 fit (1020), the 103rd cannot.
	const cells = Array.from({ length: 103 }, () => cell(10, 13));
	const font = loadBamFontFromFactory(factory([cells, []]), "NORMAL");
	assert.equal(font.Atlas.length, 2, "Font.cpp:71–74 → :203–213");
	assert.equal(font.Atlas[0].segments.size, 102, "102 × 10 px on the first page");
	// cycle 0 frame 102 → ((102 << 8) | 0) + 1
	assert.equal(font.findGlyph(26113).segment.x, 0, "the overflowing glyph restarts at x 0");
});

test("a STATES resref lifts the first three state icons by their X; another resref does not", () => {
	// Cycle 254 frame 0 is the level-up icon: x 5, y 1 (`topIconCycles[]`, :51).
	const icon = cell(10, 13, 1, 5);
	const cycles = [
		Array.from({ length: 256 }, () => cell(10, 13)),
		...Array.from({ length: 254 }, () => []),
	];
	cycles[254] = [icon];
	const states = loadBamFontFromFactory(factory(cycles), "STATES2");
	// Baseline 13 − Frame.y 5 (X copied into Y) = 8.
	assert.equal(states.findGlyph(254 + 1).pos.y, 8, "BAMFontManager.cpp:47–57 lifts it by X");
	const plain = loadBamFontFromFactory(factory(cycles), "NORMAL");
	assert.equal(plain.findGlyph(255).pos.y, 12, "the same frame, untouched: 13 − 1");
});

test("a shared sprite aliases the earlier char, and a missing char falls back to the lowest", () => {
	const shared = cell(10, 13);
	const font = loadBamFontFromFactory(
		factory([[shared, cell(10, 16, 3), shared], [cell(10, 16)]]),
		"NORMAL",
	);
	const first = font.findGlyph(1);
	const alias = font.findGlyph(513); // cycle 0 frame 2, the shared sprite again
	assert.notEqual(alias, null, "cycle 0 frame 2 is the same sprite as frame 0");
	assert.deepEqual(
		alias.segment,
		first.segment,
		"CreateAliasForChar maps the same segment (:90–100)",
	);
	assert.equal(font.Atlas.length, 1, "one page, no duplicate packing");
	// Font.cpp:235–244 — an unregistered char renders the lowest registered glyph.
	assert.equal(font.getGlyph(999), first);
});
