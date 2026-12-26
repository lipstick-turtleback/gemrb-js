// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TextArea, TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { setGameFeatures } from "../src/core/Interface.js";

const makeFont = () => {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	return font;
};

const area = () => {
	const ta = new TextArea(new Region(0, 0, 100, 60), makeFont());
	ta.setFlags(TextAreaFlags.AutoScroll, BitOp.OR);
	return ta;
};

test("UpdateScrollview seats options below the dialog node and scrolls it to the top less a blank line (TextArea.cpp:311–348)", () => {
	const ta = area();
	ta.appendText("first\n");
	ta.appendText("second\n");
	const calls = [];
	const scroll = ta.scrollview.scrollTo.bind(ta.scrollview);
	ta.scrollview.scrollTo = (p, anim) => {
		calls.push([p.y, anim]);
		return scroll(p, anim);
	};
	ta.setSelectOptions(
		[
			{ value: 0, text: "Reply one" },
			{ value: 1, text: "Reply two" },
		],
		true,
	);
	const node = ta.dialogBeginNode;
	assert.ok(node, "the last text content is the dialog node (:686)");
	// options sit right below the text (:317–320, final re-seat :344–348)
	assert.equal(ta.selectOptions.frame.y, ta.textContainer.frame.h);
	// no DIALOGUE_SCROLLS: ScrollTo(node.y - LineHeight), anim 0 (:341–344)
	const nodeBounds = ta.textContainer.boundingBoxForContent(node);
	assert.deepEqual(calls.at(-1), [-(nodeBounds.y - ta.lineHeight()), 0]);
	// the blank space between text+options and the pane is absorbed by the
	// option stack (:331–336)
	assert.ok(ta.optionsHeight() >= ta.textContainer.frame.h, "blank height folded into optH");
	// the restyled log starts at the speaker's line, so no tail of the last message shows (TALKTOP-1)
	ta.style = {};
	ta.updateScrollview();
	assert.deepEqual(calls.at(-1), [-nodeBounds.y, 0]);
});

test("dialogueScrolls uses the dialog target and animates instead of growing the options (:326–330)", () => {
	const ta = area();
	setGameFeatures([GFFlags.DIALOGUE_SCROLLS]); // GFFlags::DIALOGUE_SCROLLS, read live (GS-1)
	ta.appendText("first\nsecond\n");
	ta.markDialogStart();
	const calls = [];
	const scroll = ta.scrollview.scrollTo.bind(ta.scrollview);
	ta.scrollview.scrollTo = (p, anim) => {
		calls.push([p.y, anim]);
		return scroll(p, anim);
	};
	ta.setSelectOptions([{ value: 0, text: "Reply" }], true);
	// dialogScrollTarget = container height at MarkDialogStart (:604–607), anim 500
	assert.deepEqual(calls.at(-1), [-ta.dialogScrollTarget, 500]);
	// the blank-height absorb (:331–336) is the *other* branch's law; with
	// dialogueScrolls the options keep their own laid-out height.
	assert.ok(ta.optionsHeight() <= ta.textContainer.frame.h + ta.lineHeight());
});

test("ClearSelectOptions re-seats scroll state with no dialog node (:637–650)", () => {
	const ta = area();
	ta.appendText("hello\n");
	ta.setSelectOptions([{ value: 0, text: "Reply" }], false);
	ta.clearSelectOptions();
	assert.equal(ta.dialogBeginNode, null);
	assert.equal(ta.selectOptions, null);
	assert.equal(ta.optionsHeight(), 0);
	// plain update path (:345) — no dialog scroll offset
	assert.equal(ta.scrollview.scrollOffset().y, 0);
});

test("the restyled log shows a new line at once, any other area slides it in (LOGSLIDE-1)", () => {
	for (const [style, duration] of [
		[{}, 0],
		[null, 500],
	]) {
		const ta = area();
		ta.style = style;
		const durations = [];
		ta.scrollview.scrollTo = (_p, ms) => durations.push(ms);
		ta.appendText("a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\n");
		assert.deepEqual(durations.slice(-1), [duration]);
	}
});
