// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/interaction.md § 5 "Hint and cursor law": the hint's
// *size*, which the placement law consumes. `Tooltip::SetText` measures the text with
// `metrics.size = background->MaxTextSize()` and `forceBreak` (Tooltip.cpp:89–100), and
// `MaxTextSize` is `(bg.w − margin*2, bg.h)` with `margin = 5` by default (Tooltip.cpp:42–45,
// Tooltip.h:17). A hint therefore wraps at the paper width minus two margins, at the strict
// `lineW + w > stop->w` boundary (Font.cpp:572–573), and its height is `LineHeight * lines`
// (Font.cpp:655). Without a background the fallback is `Size(128, 128)` (Tooltip.cpp:95);
// `SetText` re-arms the unroll through `background->Reset()` (:98–99, :22–30).
import assert from "node:assert/strict";
import { test } from "node:test";

import { Font } from "../../../packages/engine/src/core/GUI/TextSystem/Font.js";
import { Tooltip, TooltipBackground } from "../../../packages/engine/src/core/GUI/Tooltip.js";
import { Point, Region, Size } from "../../../packages/engine/src/core/Region.js";

/** A sprite sheet stand-in: only the Frame geometry matters to the tooltip. */
const sheet = (w, h) => ({
	Frame: { x: 0, y: 0, w, h },
	getPalette: () => null,
	hasTransparency: () => true,
});

/** Every glyph is 6 px wide and 9 px tall, so a string's width is 6 × its length. */
function font6() {
	const font = new Font(null, 10, 8);
	for (const ch of "abcdefg") font.createGlyphForCharSprite(ch.charCodeAt(0), sheet(6, 9));
	return font;
}

/** The BG2 TOOLSCRL shape (15 px curls) over a 40x20 paper, so maxTextSize = (30, 20). */
const paper40 = () => new TooltipBackground(sheet(40, 20), sheet(15, 20), sheet(15, 20));

test("MaxTextSize is the paper minus two margins, and the default margin is 5 (Tooltip.cpp:42–45, Tooltip.h:17)", () => {
	const bg = paper40();
	assert.equal(bg.margin, 5, "Tooltip.h:17 — the class default, before any ini row");
	assert.deepEqual(bg.maxTextSize(), new Size(30, 20), "40 − 2*5 by 20");
	bg.setMargin(0);
	assert.deepEqual(bg.maxTextSize(), new Size(40, 20), "no margin, no deduction");
});

test("a hint wraps at MaxTextSize, strictly — 30 px fits, 36 px breaks mid-word (Font.cpp:572–573)", () => {
	const font = font6();
	const bg = paper40();
	// "abcde" is exactly 30 px: `lineW + w > stop->w` is false at equality, so one line.
	assert.deepEqual(new Tooltip("abcde", font, null, bg).TextSize(), new Size(30, 10));
	// "abcdef" is 36 px: the sixth glyph passes the boundary, so the line breaks and the
	// measured size is the longest line (30) by two line heights — not the raw 36.
	assert.deepEqual(new Tooltip("abcdef", font, null, bg).TextSize(), new Size(30, 20));
	// "abcdefg" is 42 px: still two lines, because 6 px of it fits on the second.
	assert.deepEqual(new Tooltip("abcdefg", font, null, bg).TextSize(), new Size(30, 20));
	assert.equal(font.LineHeight, 10, "Font.cpp:655 multiplies this");
});

test("without a background the same text measures against the 128 px fallback (Tooltip.cpp:95)", () => {
	const font = font6();
	assert.deepEqual(new Tooltip("abcdef", font, null, null).TextSize(), new Size(36, 10));
	assert.deepEqual(new Tooltip("abcdefg", font, null, null).TextSize(), new Size(42, 10));
});

test("margin moves the wrap boundary: with margin 0 the 36 px word fits on one line", () => {
	const font = font6();
	const bg = paper40();
	bg.setMargin(0);
	assert.deepEqual(new Tooltip("abcdef", font, null, bg).TextSize(), new Size(36, 10));
	// 42 px is still past the 40 px line, so it breaks after the sixth glyph: the longest
	// line is 36, and the height is two lines, not 42 wide.
	assert.deepEqual(new Tooltip("abcdefg", font, null, bg).TextSize(), new Size(36, 20));
});

test("SetText re-arms the unroll: a new hint starts from the curled width (Tooltip.cpp:98–99, :22–30)", () => {
	const bg = paper40();
	bg.setAnimationSpeed(10);
	const tooltip = new Tooltip("", font6(), null, bg);
	const video = { blitSprite() {}, setScreenClip() {} };
	const textr = new Region(new Point(100, 50), new Size(60, 20));

	tooltip.setText("abcde");
	assert.equal(bg.animationPos, 30, "left curl 15 + right curl 15 (Reset, :26)");
	// Five 6 px glyphs are exactly the 30 px line, so one line (:89–100).
	assert.deepEqual(tooltip.TextSize(), new Size(30, 10), "five glyphs: one 30 px line");
	bg.draw(video, textr);
	assert.equal(bg.animationPos, 40, "a draw advances the unroll by the speed (:78)");

	tooltip.setText("abcdef");
	assert.equal(bg.animationPos, 30, "SetText calls background->Reset() (:98–99)");
	// The sixth glyph breaks the line, so the *value* changes with the text — a stale
	// textSize would still be (30, 10) here.
	assert.deepEqual(tooltip.TextSize(), new Size(30, 20), "re-measured: now two lines");
});
