// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ScrollView } from "../src/core/GUI/ScrollView.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";

test("ScrollView lays out content, reserves the bar at the edge, and clamps scroll offsets", () => {
	const view = new ScrollView(new Region(3, 5, 80, 40));
	const bar = new ScrollBar(new Region(72, 0, 8, 40));
	view.setVScroll(bar);
	assert.equal(bar.superView, view);
	assert.equal(bar.isVisible(), false);
	assert.equal(bar.frame.w, 0);
	assert.deepEqual(view.contentRegion(), new Region(0, 0, 80, 40));

	const content = new View(new Region(0, 0, 110, 140));
	view.addSubview(content);
	assert.equal(content.superView, view.contentView);
	assert.deepEqual(view.subViews, [view.contentView, bar]);
	assert.equal(bar.isVisible(), true);
	assert.equal(bar.frame.w, 8);
	assert.equal(bar.max, 100);
	assert.deepEqual(view.contentRegion(), new Region(0, 0, 72, 40));
	assert.equal(view.subviewAt(new Point(75, 3), false, true), bar);
	assert.equal(view.subviewAt(new Point(30, 3)), null);
	assert.equal(view.subviewAt(new Point(30, 3), false, true), content);

	view.setScrollIncrement(12);
	bar.scrollDown();
	assert.deepEqual(view.scrollOffset(), new Point(0, -12));
	view.onMouseWheelScroll(new Point(0, -3));
	assert.equal(bar.value, 24, "the content wheel handler takes one line step");
	view.scrollTo(new Point(-99, -200));
	assert.deepEqual(view.scrollOffset(), new Point(-30, -100));
	assert.equal(bar.value, 100);
	view.setFrameSize({ w: 80, h: 60 });
	assert.equal(bar.max, 80);
	assert.deepEqual(view.scrollOffset(), new Point(-30, -60));
	assert.equal(bar.value, 60);

	view.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	assert.equal(bar.isVisible(), false);
	view.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
	view.update();
	assert.equal(bar.isVisible(), true);
	view.scrollTo(new Point());
	assert.equal(view.removeSubview(content), content);
	assert.equal(bar.isVisible(), false);
	assert.deepEqual(view.contentView.frame, new Region(0, 0, 80, 60));
});

test("ScrollView transfers a vertical bar and clips only edge bars out of the content region", () => {
	const original = new ScrollView(new Region(0, 0, 60, 40));
	const next = new ScrollView(new Region(0, 0, 60, 40));
	const bar = new ScrollBar(new Region(0, 0, 8, 40));
	original.setVScroll(bar);
	assert.equal(bar.isVisible(), false);
	next.setVScroll(bar);
	assert.deepEqual(original.subViews, [original.contentView]);
	assert.equal(original.vscroll, null);
	next.addSubview(new View(new Region(0, 0, 60, 80)));
	assert.deepEqual(next.contentRegion(), new Region(8, 0, 52, 40));
	bar.setFrameOrigin(new Point(20, 0));
	assert.deepEqual(next.contentRegion(), new Region(0, 0, 60, 40));
	next.setVScroll(null);
	assert.equal(bar.superView, null);
	assert.equal(bar.supportsAction(ControlAction.ValueChange), false);
});

test("ScrollView arrow keys respect the content-region checks on both axes", () => {
	const view = new ScrollView(new Region(0, 0, 60, 40));
	const content = new View(new Region(0, 0, 60, 80));
	view.addSubview(content);
	assert.equal(view.onKeyPress({ keycode: GEM_KEY.DOWN }), false);
	content.setFrameSize({ w: 85, h: 80 });
	view.update();
	assert.equal(view.onKeyPress({ keycode: GEM_KEY.DOWN }), true);
	assert.equal(view.onKeyPress({ keycode: GEM_KEY.RIGHT }), true);
	assert.deepEqual(view.scrollOffset(), new Point(-10, -10));
	assert.equal(view.onKeyPress({ keycode: GEM_KEY.LEFT }), true);
	assert.deepEqual(view.scrollOffset(), new Point(0, -10));
});

test("ScrollView time-animates ScrollTo and only needs redraws while animating", () => {
	let now = 1000;
	const view = new ScrollView(new Region(0, 0, 80, 40));
	view.addedToWindow({ manager: { services: { getMilliseconds: () => now } } });
	const content = new View(new Region(0, 0, 80, 140));
	view.addSubview(content);

	assert.equal(view.isAnimated(), false);
	view.scrollTo(new Point(0, -100), 100);
	assert.equal(view.isAnimated(), true);
	assert.deepEqual(
		view.contentView.frame.origin,
		new Point(0, -100),
		"ScrollTo applies the target origin immediately (ScrollView.cpp:342)",
	);
	view.dirty = false;
	assert.equal(view.needsDraw(), true, "an animating view redraws without being dirty");

	const video = { setScreenClip() {} };
	view.willDraw(video, null, null);
	assert.deepEqual(view.contentView.frame.origin, new Point(0, 0), "first frame sits at the start");
	view.didDraw(video, null, null);
	assert.deepEqual(
		view.contentView.frame.origin,
		new Point(0, -100),
		"DidDraw restores the target",
	);

	now = 1050;
	view.willDraw(video, null, null);
	assert.deepEqual(view.contentView.frame.origin, new Point(0, -50));
	assert.equal(view.isAnimated(), true);

	now = 1100;
	view.willDraw(video, null, null);
	assert.deepEqual(view.contentView.frame.origin, new Point(0, -100));
	assert.equal(view.isAnimated(), false, "the animation ends exactly at its duration");
	view.dirty = false;
	assert.equal(view.needsDraw(), false);
});

test("ScrollView restores a hidden bar from savedSBSize", () => {
	const view = new ScrollView(new Region(0, 0, 80, 40));
	const bar = new ScrollBar(new Region(72, 0, 8, 40));
	view.setVScroll(bar);
	assert.equal(bar.isVisible(), false);
	assert.equal(bar.frame.w, 0);
	assert.equal(view.savedSBSize.w, 8);

	view.addSubview(new View(new Region(0, 0, 110, 140)));
	assert.equal(bar.isVisible(), true);
	assert.equal(bar.frame.w, 8);

	view.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	assert.equal(bar.isVisible(), false);
	assert.equal(bar.frame.w, 0);
	view.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
	view.update();
	assert.equal(bar.isVisible(), true);
	assert.equal(bar.frame.w, 8);
});

test("ScrollView drags the content by the mouse delta while the action button is held", () => {
	const view = new ScrollView(new Region(0, 0, 80, 40));
	view.addSubview(new View(new Region(0, 0, 110, 140)));
	assert.equal(view.onMouseDrag({ buttonStates: GEM_MB.MENU, deltaX: 0, deltaY: -10 }), false);
	assert.deepEqual(view.scrollOffset(), new Point(0, 0));
	assert.equal(view.onMouseDrag({ buttonStates: GEM_MB.ACTION, deltaX: -5, deltaY: -10 }), true);
	assert.deepEqual(view.scrollOffset(), new Point(-5, -10));
	assert.equal(view.onMouseDrag({ buttonStates: GEM_MB.ACTION, deltaX: 0, deltaY: 40 }), true);
	assert.deepEqual(view.scrollOffset(), new Point(-5, 0), "drags clamp at the content edge");
});

test("TextArea clones the shared bar and ScrollView restores it on SetVScroll(null)", () => {
	const font = new Font(null, 13, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 3, h: 8, y: 8 } });
	const template = new ScrollBar(new Region(0, 0, 8, 0));
	const area = new TextArea(new Region(0, 0, 80, 60), font, null, template);
	const fallback = area.scrollview.vscroll;
	assert.equal(fallback.isVisible(), false);
	area.setText("A\n".repeat(20));
	assert.equal(fallback.isVisible(), true);
	assert.equal(fallback.stepIncrement, 13);
	// The old pin here was `fallback.textarea === area` — a field upstream never had:
	// ScrollBar.h declares no back-pointer to the TextArea, and TextArea::SetScrollbar
	// (TextArea.cpp:652) reaches the bar only through its ScrollView. Pin the real link
	// instead (the bar is the scroll view's subview once it is visible).
	assert.equal(fallback.superView, area.scrollview);
	const authored = new ScrollBar(new Region(80, 0, 9, 60));
	area.setScrollbar(authored);
	assert.equal(area.scrollview.vscroll, authored);
	assert.equal(fallback.superView, null);
	// SetScrollbar(null) is not a detach: upstream dereferences the bar (TextArea.cpp:654), so
	// the port refuses it and keeps the authored link. The template restore is SetVScroll(null)'s.
	area.setScrollbar(null);
	assert.equal(area.scrollview.vscroll, authored);
	area.scrollview.setVScroll(null);
	const replacement = area.scrollview.vscroll;
	assert.notEqual(replacement, template, "a fresh SBGLOB copy, not the injected template");
	assert.notEqual(replacement, fallback);
	assert.equal(replacement.isVisible(), true);
});
