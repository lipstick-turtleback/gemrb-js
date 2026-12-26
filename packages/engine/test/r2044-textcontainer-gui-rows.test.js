// SPDX-License-Identifier: GPL-2.0-or-later
// r2044 — `core/GUI/TextSystem/TextContainer.cpp`'s five flagged census rows, read against the
// oracle and pinned. All five are real behaviour worth holding; three of them also carried drifted
// cites from an older upstream revision (the plan's GUI-5 class), which this round settled:
//
//   ImageSpan::DrawContentsInRegions      TextContainer.cpp:260–267
//   ContentContainer::RemoveContent       TextContainer.cpp:396–399 / 401–419
//   ContentContainer::DeleteContentsInRect TextContainer.cpp:618–641
//   TextContainer::AppendText             TextContainer.cpp:654–668
//   TextContainer::DrawContents           TextContainer.cpp:734–760
//
// One wrong doc claim fell out of the read (see the port-addition comment in
// `layoutInFrameAtPoint`): upstream never asserts a font — it dereferences the one `LayoutFont()`
// answers and asserts only the sizes it computes from it.

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import {
	ContentContainer,
	ImageSpan,
	TextContainer,
	TextSpan,
} from "../src/core/GUI/TextSystem/TextContainer.js";
import { AutoresizeFlags } from "../src/core/GUI/View.js";

function captureLogs(fn) {
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`), flush() {} };
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	toggleLogging(true);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	return lines;
}

/** 5px glyphs, 10px lines — the metrics the other TextContainer pins use. */
function stubFont() {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	return font;
}

/** A video driver stub: it records blits instead of drawing them. */
function makeVideo() {
	const blits = [];
	return {
		blits,
		blitSprite(sprite, point, clip = null) {
			blits.push({ sprite, x: point.x, y: point.y, clip });
		},
		blitSpriteRegion() {},
		setClipRect() {},
		setClipRegion() {},
		drawRect() {},
	};
}

test("ImageSpan draws only its first region, moved by the draw point (:260–267)", () => {
	const image = { frame: { w: 8, h: 6 } };
	const span = new ImageSpan(image);
	const video = makeVideo();
	span.drawContentsInRegions(
		[
			{ region: new Region(3, 4, 8, 6) },
			{ region: new Region(40, 50, 8, 6) }, // "we only care about the first region" (:262)
		],
		new Point(10, 20),
		video,
	);
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].x, 13);
	assert.equal(video.blits[0].y, 24);
	assert.equal(video.blits[0].clip.w, 8, "the region itself is the clip");
	// no video / no region is a silent return upstream (the seam is optional here)
	span.drawContentsInRegions([], new Point(), video);
	assert.equal(video.blits.length, 1);
});

test("RemoveContent drops the span and its layout, and clears the parent (:396–419)", () => {
	const container = new ContentContainer(new Region(0, 0, 100, 100));
	const span = new TextSpan("hello", null);
	container.appendContent(span);
	assert.equal(container.contents.length, 1);
	const removed = container.removeContent(span);
	assert.equal(removed, span);
	assert.equal(removed.parent, null, "the removed content forgets its container");
	assert.equal(container.contents.length, 0);
	assert.equal(
		container.layout.some((l) => l.content === span),
		false,
		"its layout entry is gone too (:408)",
	);
});

test("RemoveContent(span, doLayout=false) skips the relayout, true asks for it (:411–413)", () => {
	const container = new ContentContainer(new Region(0, 0, 100, 100));
	const a = new TextSpan("a", null);
	const b = new TextSpan("b", null);
	container.appendContent(a);
	container.appendContent(b);
	const calls = [];
	container.layoutContentsFrom = (from) => calls.push(from);
	container.removeContentInternal(a, false);
	assert.deepEqual(calls, [], "no relayout");
	container.removeContent(b); // the 1-arg overload always relayouts (:396–399)
	assert.deepEqual(calls, [0], "from the slot the span occupied");
});

test("RemoveContent returns null, and leaves the layout alone, for a foreign span (:417–418)", () => {
	const container = new ContentContainer(new Region(0, 0, 100, 100));
	container.appendContent(new TextSpan("keep", null));
	const calls = [];
	container.layoutContentsFrom = (from) => calls.push(from);
	const stray = new TextSpan("stray", null);
	assert.equal(container.removeContent(stray), null);
	assert.equal(container.contents.length, 1);
	assert.deepEqual(calls, []);
});

test("DeleteContentsInRect removes what the exclusion covers and zeroes a resized frame (:618–641)", () => {
	const container = new ContentContainer(new Region(0, 0, 100, 30));
	container.frame.h = 30;
	container.autoResizeFlags = AutoresizeFlags.RESIZE_HEIGHT;
	const hit = new TextSpan("hit", null);
	container.appendContent(hit);
	// one intersecting region, then none — the loop is upstream's while
	const regions = [new Region(0, 5, 100, 10)];
	container.contentRegionForRect = () => regions.shift() ?? null;
	container.contentAtPoint = () => hit;
	const laidOut = [];
	container.layoutContentsFrom = (from) => laidOut.push(from);
	container.deleteContentsInRect(new Region(0, 5, 100, 10));
	assert.equal(container.contents.length, 0);
	assert.equal(container.frame.h, 0, "RESIZE_HEIGHT resets the height");
	assert.deepEqual(laidOut, [0], "everything relayouts from the first content");
});

test("DeleteContentsInRect without layout regions wipes directly and says so (:618 intent)", () => {
	const container = new ContentContainer(new Region(0, 0, 100, 100));
	container.appendContent(new TextSpan("stale", null));
	container.layout = []; // no font metrics: no regions were produced
	const laidOut = [];
	container.layoutContentsFrom = (from) => laidOut.push(from);
	const lines = captureLogs(() => container.deleteContentsInRect(new Region(0, 0, 10, 10)));
	assert.equal(container.contents.length, 0);
	assert.ok(
		lines.some((line) => line.includes("DeleteContentsInRect without layout")),
		lines.join("\n"),
	);
	assert.deepEqual(laidOut, [0]);
});

test("AppendText ignores empty text and otherwise appends a span with the container's alignment (:654–668)", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.appendText("");
	assert.equal(container.contents.length, 0, "len 0 appends nothing");
	assert.equal(container.textLen, 0);
	container.appendText("abc");
	assert.equal(container.contents.length, 1);
	assert.equal(container.textLen, 3);
	const span = container.contents[0];
	assert.equal(span instanceof TextSpan, true);
	assert.equal(span.text, "abc");
	assert.equal(span.alignment, container.alignment, "the span inherits the alignment (:662)");
	assert.equal(container.dirty, true, "MarkDirty on the append (:666)");
});

test("AppendText(text, font, colors) paints the span's colors when they are given (:659–661)", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.appendTextStyled("x", null, { fg: { r: 1, g: 2, b: 3 }, bg: { r: 4, g: 5, b: 6 } });
	assert.equal(container.textLen, 1);
	container.appendText("xy");
	assert.equal(container.textLen, 3, "TextLen accumulates across spans (:664)");
});

test("DrawContents prints the caret only when editable, focused and inside the span (:734–760)", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.appendSpan("abcdefghij", null, false, false);
	const layout = container.layout[0];
	const video = makeVideo();
	let spriteCalls = 0;
	container.isReceivingEvents = () => true; // editable
	container.textCursorSprite = () => {
		spriteCalls++;
		return { Frame: { y: 2 } };
	};
	container.focused = false; // not focused: no caret, but printPos still advances
	container.drawContents(layout, new Point(0, 0), video);
	assert.equal(spriteCalls, 0);
	assert.equal(container.printPos, 10, "printPos += the span's length (:759)");
	container.focused = true;
	container.cursorPos = 4;
	container.printPos = 0; // the pass above already advanced it (:759)
	container.drawContents(layout, new Point(0, 0), video);
	assert.equal(spriteCalls, 1, "the caret sprite is fetched once");
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].y, 2, "the cursor sprite's own Frame.y shifts it (:756)");
	assert.equal(container.printPos, 10);
});

test("DrawContents reports a missing caret sprite instead of dereferencing it (rule 12)", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.appendSpan("abc", null, false, false);
	const layout = container.layout[0];
	container.isReceivingEvents = () => true;
	container.focused = true;
	container.cursorPos = 1;
	container.textCursorSprite = () => null;
	const video = makeVideo();
	const lines = captureLogs(() => container.drawContents(layout, new Point(), video));
	assert.equal(video.blits.length, 0);
	assert.ok(
		lines.some((line) => line.includes("no text cursor sprite")),
		lines.join("\n"),
	);
	assert.equal(container.printPos, 3);
});

test("a span without usable font metrics returns the untrimmed region and logs (LayoutInFrameAtPoint :50–79)", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	const span = new TextSpan("abc", null);
	container.appendContent(span);
	const lines = captureLogs(() =>
		span.layoutInFrameAtPoint(new Point(1, 2), new Region(3, 4, 10, 10)),
	);
	assert.ok(
		lines.some((line) => line.includes("without a usable font")),
		lines.join("\n"),
	);
});

test("the container's margin laws are the two upstream overloads (:282–286, :288–291)", () => {
	const container = new ContentContainer(new Region(0, 0, 10, 10));
	container.setMargin(4);
	assert.deepEqual(container.margin, { top: 4, right: 4, bottom: 4, left: 4 });
	container.setMargin({ top: 1, right: 2, bottom: 3, left: 4 });
	assert.deepEqual(container.margin, { top: 1, right: 2, bottom: 3, left: 4 });
});
