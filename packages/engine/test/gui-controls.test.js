// Pins for GUI Slider (value clamp/range), TextEdit (maxLength), TextArea (scrollbar
// attach), ScrollBar — Slider.cpp/TextEdit.cpp/TextArea.cpp/ScrollBar.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { ControlAction, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { ScrollBar, SLIDER_HORIZONTAL } from "../src/core/GUI/ScrollBar.js";
import { Slider, SliderImage } from "../src/core/GUI/Slider.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { TextContainer } from "../src/core/GUI/TextSystem/TextContainer.js";

function scrollBarFrames() {
	return [
		new Sprite2D(new Region(0, 0, 7, 4)),
		new Sprite2D(new Region(0, 0, 7, 4)),
		new Sprite2D(new Region(0, 0, 7, 6)),
		new Sprite2D(new Region(0, 0, 7, 6)),
		new Sprite2D(new Region(1, 1, 6, 5)),
		new Sprite2D(new Region(2, 3, 4, 8)),
	];
}

test("Slider: value clamps to range + ValueChange", () => {
	const s = new Slider(new Region());
	s.setValueRange(0, 10);
	let changes = 0;
	s.setAction(ControlAction.ValueChange, () => changes++);
	s.setValue(5);
	assert.equal(s.value, 5);
	s.setValue(99);
	assert.equal(s.value, 10);
	assert.equal(changes, 2);
});

test("Slider draws the active knob at its step and only notifies on a changed point selection", () => {
	const slider = new Slider(new Region(10, 20, 60, 10), new Point(2, 3), 6, 8);
	const knob = new Sprite2D(new Region(1, 2, 3, 4));
	const grabbed = new Sprite2D(new Region(1, 2, 4, 5));
	slider.setImage(SliderImage.Knob, knob);
	slider.setImage(SliderImage.GrabbedKnob, grabbed);
	const selections = [];
	slider.setAction(ControlAction.ValueChange, () => selections.push(slider.getPosition()));
	slider.setPosition(8);
	slider.setPosition(9);
	assert.equal(slider.getPosition(), 8, "direct assignment accepts the last authored step");
	slider.setPositionFromPoint({ x: 100 });
	slider.setPositionFromPoint({ x: 100 });
	assert.equal(slider.getPosition(), 7, "point beyond the range selects count - 1");
	slider.setPositionFromPoint({ x: 13 });
	assert.equal(slider.getPosition(), 2, "the nearest step (SLIDERNEAR-1; upstream: 1)");
	const blits = [];
	const video = { blitSprite: (...args) => blits.push(args) };
	// r1650 W10-UIC-1: View::Draw calls drawSelf (Slider.cpp:22–35), never drawImage
	const frame = slider.drawingFrame();
	slider.drawSelf(video, frame);
	slider.setState(SliderImage.GrabbedKnob);
	slider.drawSelf(video, frame);
	slider.setState(SliderImage.Background);
	slider.drawSelf(video, frame);
	// Slider.cpp:29 — BlitSprite(Knob, p) with the default null clip
	assert.deepEqual(blits, [
		[knob, new Point(frame.x + 14, frame.y + 3), null, BlitFlags.NONE],
		[grabbed, new Point(frame.x + 14, frame.y + 3), null, BlitFlags.NONE],
	]);
	slider.setPositionFromPoint({ x: 0 });
	assert.deepEqual(selections, [7, 2, 0]);
});

test("TextEdit: truncates to maxLength", () => {
	const e = new TextEdit(new Region(), 4);
	e.setText("abcdef");
	assert.equal(e.queryText(), "abcd");
});

test("TextArea links its scrollbar and uses the regular font's line step (TextArea.cpp:652–678)", () => {
	const ta = new TextArea(new Region(), { LineHeight: 11 });
	const sb = new ScrollBar(new Region());
	ta.setScrollbar(sb);
	assert.equal(ta.scrollbar, sb);
	assert.equal(ta.scrollview.vscroll, sb);
	// The bar keeps no back-reference (ScrollBar.h:32–104 — W18-S5-08 deleted the invented
	// `textarea`/`textareaId`/`setTextarea` trio); the live link is the area's own fields.
	assert.equal("textarea" in sb, false, "no invented textarea member");
	assert.equal(sb.stepIncrement, 11);
	// upstream has no detach path: a second area adopts the bar and the first keeps its reference
	const next = new TextArea(new Region(), { LineHeight: 13 });
	next.setScrollbar(sb);
	assert.equal(ta.scrollbar, sb, "the previous area is not detached");
	assert.equal(next.scrollbar, sb);
	assert.equal(ta.scrollbar, sb, "the first area keeps its own reference");
	assert.equal(sb.stepIncrement, 13);
	// a null bar is upstream's dereference; the port refuses it and leaves the link alone
	next.setScrollbar(null);
	assert.equal(next.scrollbar, sb);
});

test("TextArea wraps plain text and resets scrolling when the text is replaced", () => {
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	font.createGlyphForCharSprite(32, { Frame: { w: 2, h: 8, y: 8 } });
	// The text below uses B–E as well; register them so the wrap is driven by the authored
	// widths instead of GetGlyph's fallback (Font.cpp:235–244 picks the LOWEST char code).
	for (const chr of [66, 67, 68, 69]) {
		font.createGlyphForCharSprite(chr, { Frame: { w: 4, h: 8, y: 8 } });
	}
	const area = new TextArea(new Region(0, 0, 24, 24), font);
	const bar = new ScrollBar(new Region(24, 0, 5, 24));
	area.setScrollbar(bar);
	const text = "AA BB\n\nABCDE";
	area.setText(text);
	assert.equal(area.text, text);
	// Layout regions stack one row per wrapped line (TextSpan::LayoutForPointInRegion,
	// TextContainer.cpp:75–147); begin/end ranges follow upstream's carry-over.
	const ys = area.textContainer.layout.flatMap((l) => l.regions.map((r) => r.region.y));
	assert.deepEqual(ys, [0, 10, 20, 30, 40]);
	assert.equal(area.textContainer.frame.h, 50);
	assert.equal(bar.isVisible(), true);
	assert.equal(bar.max, 26);
	bar.scrollDown();
	assert.deepEqual(area.scrollview.scrollOffset(), new Point(0, -10));
	area.setFrameSize({ w: 60, h: 60 });
	// View::SetFrame does not reframe the text container upstream
	// (View.cpp:604–631); the per-frame UpdateScrollview does (TextArea.cpp:316).
	area.updateTextFrame();
	assert.equal(area.textContainer.layout.flatMap((l) => l.regions).length, 3);
	assert.equal(bar.isVisible(), false);
	area.setText("AA BB");
	assert.equal(bar.value, 0);
	assert.deepEqual(area.scrollview.scrollOffset(), new Point());
	assert.equal(area.textContainer.frame.h, 10);
	assert.equal(area.textContainer.frame.w, 60);
	area.setText("");
	assert.equal(area.textContainer.frame.h, 0);
});

test("TextContainer includes vertical margins and stops when even one glyph cannot fit", () => {
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	font.createGlyphForCharSprite(88, { Frame: { w: 30, h: 8, y: 8 } });
	const text = new TextContainer(new Region(0, 0, 14, 0), font);
	text.setMargin({ top: 2, right: 1, bottom: 3, left: 1 });
	text.appendText("A\nX");
	// The first row fits (12px usable inside the margins); the oversized "X"
	// cannot fit even one glyph, so the layout logs and stops (TextContainer.cpp
	// wrap law) instead of spinning. The frame grew by content + margins.
	const regions = text.layout.flatMap((l) => l.regions);
	assert.equal(regions.length, 1);
	assert.deepEqual([regions[0].region.x, regions[0].region.y, regions[0].region.w], [0, 0, 12]);
	assert.equal(text.frame.h, 15, "content 10px + top 2 + bottom 3");
});

test("ScrollBar draws both arrows and clips its tiled trough between them", () => {
	const frames = scrollBarFrames();
	const [up, , down, , trough, thumb] = frames;
	const bar = new ScrollBar(new Region(10, 20, 4, 39), frames);
	assert.equal(bar.frame.w, 7);
	assert.equal(bar.sliderPxRange(), 21);
	assert.equal(bar.isOpaque(), true);
	bar.setValueRange(0, 100);
	bar.setValue(50);
	const blits = [];
	const video = { blitSprite: (...args) => blits.push(args) };
	bar.drawImage(video);
	// r1018 faithful law (ScrollBar.cpp:114–157): arrows and the slider blit
	// with **no clip rect** (upstream passes NULL); only the tiled trough is
	// clipped to the region between the arrows.
	const clip = new Region(10, 24, 7, 29);
	assert.deepEqual(blits, [
		[up, new Point(10, 20), null, undefined],
		...[25, 30, 35, 40, 45, 50].map((y) => [trough, new Point(11, y), clip, undefined]),
		[thumb, new Point(13, 38), null, undefined],
		[down, new Point(10, 53), null, undefined],
	]);

	const short = new ScrollBar(new Region(0, 0, 7, 10), frames);
	blits.length = 0;
	short.drawImage(video);
	assert.deepEqual(blits, [
		[up, new Point(0, 0), null, undefined],
		[down, new Point(0, 4), null, undefined],
	]);
	short.scrollTo({ y: 10 });
	// ScrollBar.cpp:61–69 with a negative pxRange: Clamp(p.y, 0, pxRange) returns
	// pxRange itself, so percent = 1 and SetValue(round(-pxRange)) is clamped by
	// Control::SetValue (Control.cpp:119–124, Clamp(val, 0, pxRange) → lo = 0).
	assert.equal(short.value, 0);
	assert.deepEqual(short.axisPosFromValue(), new Point()); // range.second <= range.first → Point()
});

test("ScrollBar::AxisPosFromValue sets the selected axis from State (ScrollBar.cpp:71–84)", () => {
	const bar = new ScrollBar(new Region(0, 0, 7, 40), scrollBarFrames());
	bar.setValueRange(0, 10);
	bar.setValue(5);
	// A vertical bar: the offset lives in y, and the x stays zero.
	assert.deepEqual(bar.axisPosFromValue(), new Point(0, Math.round(bar.sliderPxRange() / 2)));
	// The horizontal bit is what upstream reads (State), so the same value lands in x.
	bar.state |= SLIDER_HORIZONTAL;
	assert.deepEqual(bar.axisPosFromValue(), new Point(Math.round(bar.sliderPxRange() / 2), 0));
	// A delta whose *selected* axis is zero returns early; the other axis is ignored.
	bar.setValue(5);
	const before = bar.value;
	bar.scrollDelta({ x: 7, y: 0 }); // horizontal bar: -x = -7 is the selected axis
	assert.notEqual(bar.value, before, "the selected axis moves the value");
});

test("ScrollBar steps, jumps and drags with independent state for shared sprites", () => {
	const frames = scrollBarFrames();
	const bar = new ScrollBar(new Region(0, 0, 7, 40), frames);
	const sibling = new ScrollBar(new Region(0, 0, 7, 40), frames);
	bar.stepIncrement = 4;
	// ScrollView::UpdateScrollbars seeds the attached bar with SetValue(-origin.y) = 0
	// (ScrollView.cpp:198); a free-standing bar keeps the Control.h:218 INVALID_VALUE.
	bar.setValue(0);
	const changes = [];
	bar.setAction(ControlAction.ValueChange, () => changes.push(bar.value));
	const blits = [];
	const video = { blitSprite: (sprite) => blits.push(sprite) };
	assert.equal(bar.onMouseDown({ x: -1, y: 0 }), false);
	assert.equal(bar.onMouseDown({ x: 2, y: 39 }), true);
	bar.drawImage(video);
	assert.equal(blits.at(-1), frames[3]);
	assert.equal(bar.onMouseWheelScroll({ y: -1 }), false);
	bar.onMouseUp();
	bar.onMouseWheelScroll({ y: -9 });
	assert.equal(bar.value, 22, "wheel steps clamp at the upper bound");
	bar.onMouseDown({ x: 2, y: 0 });
	blits.length = 0;
	bar.drawImage(video);
	assert.equal(blits[0], frames[1]);
	bar.onMouseUp();
	bar.onMouseDown({ x: 2, y: 18 });
	assert.equal(bar.value, 10, "track click centers the thumb at the pointer");
	bar.onMouseUp();
	bar.onMouseDown({ x: 2, y: 15 });
	bar.onMouseDrag({ x: 2, y: 19 });
	assert.equal(bar.value, 14);
	assert.equal(frames[5].Frame.y, 3, "drag offset stays local to the active bar");
	assert.equal(sibling.value, INVALID_VALUE, "the sibling bar stays untouched");
	bar.onMouseUp();
	bar.scrollDelta({ y: -1 });
	bar.setValueRange(0, 20);
	assert.deepEqual(changes, [4, 22, 18, 10, 14, 22, 20]);
});

test("Label reads LOWER_LABEL_TEXT from the live feature source, not only a parent window", async () => {
	const { Label } = await import("../src/core/GUI/Label.js");
	const { setLabelFeatureProvider } = await import("../src/core/GUI/GUIScriptInterface.js");
	const { GFFlags } = await import("@gemrb-js/formats/core/globals.js");
	const { IE_FONT_ALIGN_CENTER } = await import("@gemrb-js/formats/core/GUI/TextSystem/Font.js");
	// A label that is not parented to a window still needs core->HasFeature (Label.cpp:39,61):
	// SetAlignment compares the MODIFIED value, so an exactly-centered label in a frame two
	// lines tall is the only shape that reaches the pass — and the control may have no window
	// yet (CHUImporter creates every control before it is parented).
	const font = new Font(null, 10, 8);
	setLabelFeatureProvider((flag) => flag === GFFlags.LOWER_LABEL_TEXT);
	try {
		const label = new Label(new Region(0, 0, 40, 30), font, "Hello THERE");
		label.setAlignment(IE_FONT_ALIGN_CENTER);
		assert.equal(label.text, "hello there");
	} finally {
		setLabelFeatureProvider(null);
	}
	const plain = new Label(new Region(0, 0, 40, 30), font, "Hello THERE");
	plain.setAlignment(IE_FONT_ALIGN_CENTER);
	assert.equal(plain.text, "Hello THERE", "no feature source and no window → unchanged");
});

test("Slider::OnMouseUp repaints only when the knob changes state (Slider.cpp:134–141)", () => {
	const slider = new Slider(new Region(0, 0, 60, 10), new Point(), 6, 8);
	// A grabbed knob -> mouse-up releases it: that is a state change, so one repaint.
	slider.setState(SliderImage.GrabbedKnob);
	slider.dirty = false;
	assert.equal(slider.onMouseUp(), true);
	assert.equal(slider.state, SliderImage.Knob, "the state is the released knob");
	assert.equal(slider.dirty, true, "leaving another state repaints");

	// Already released (a second mouse-up with no drag): upstream's `if` is false,
	// so nothing is marked — the earlier port marked dirty on every release.
	slider.dirty = false;
	assert.equal(slider.onMouseUp(), true);
	assert.equal(slider.dirty, false, "no repaint when the state is already the knob");
});
