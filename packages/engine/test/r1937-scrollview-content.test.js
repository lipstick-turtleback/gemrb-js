// SPDX-License-Identifier: GPL-2.0-or-later
// r1937 — ScrollView's content-view box pinned (ScrollView.cpp, read at r1937):
//   - ResizeToSubviews (:39–68): the content view behaves as if RESIZE_WIDTH and
//     RESIZE_HEIGHT were always set — it is at least the parent's size, and it
//     grows to enclose every subview, however far outside the viewport.
//   - SizeChanged (:15–27): a resized content view scrolls the parent by the size
//     delta, so the content keeps the same on-screen position.
//   - SubviewAdded/SubviewRemoved (:29–37) and Update (:289–292) all re-run it.
//   - SubviewAt (:283–287) never returns the content view itself.
//   - ScrollTo (:331–352) clamps the content origin to [viewport - content, 0];
//     the one-argument forms are the `duration = 0` overloads (:316–319, :326–329).
//   - SetScrollIncrement (:306–314) sets both bars' step.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr } from "../src/core/GUI/EventMgr.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ScrollView } from "../src/core/GUI/ScrollView.js";
import { View } from "../src/core/GUI/View.js";

// The import order above (not the names) is what breaks the View↔Window↔ScrollView
// module cycle; these three are referenced once so lint keeps them.
void [ControlAction, EventMgr, ScrollBar];

const mk = () => new ScrollView(new Region(0, 0, 100, 100));

test("r1937 ResizeToSubviews: the content view is at least the parent and takes the hull of its subviews (ScrollView.cpp:39–68)", () => {
	const sv = mk();
	assert.deepEqual(
		[sv.contentView.frame.w, sv.contentView.frame.h],
		[100, 100],
		"content view starts at the viewport size",
	);

	// Upstream's quirk, worth pinning: the content takes the hull's *width/height*,
	// not its far edge, so a lone subview far to the right grows nothing.
	const far = new View(new Region(150, 150, 50, 30));
	sv.contentView.addSubview(far); // SubviewAdded (:29–32) resizes
	assert.deepEqual(
		[sv.contentView.frame.w, sv.contentView.frame.h],
		[100, 100],
		"a subview at (150,150) has hull w/h 50/30 — smaller than the viewport",
	);

	const origin = new View(new Region(0, 0, 40, 40));
	sv.contentView.addSubview(origin);
	assert.deepEqual(
		[sv.contentView.frame.w, sv.contentView.frame.h],
		[200, 180],
		"two subviews spanning (0,0)-(200,180) do grow it",
	);
	assert.equal(sv.canScroll(new Point(0, 0)), true, "the grown content now scrolls");

	sv.contentView.removeSubview(origin);
	sv.contentView.subviewRemoved(); // SubviewRemoved (:34–37)
	assert.deepEqual([sv.contentView.frame.w, sv.contentView.frame.h], [100, 100]);

	// A frame assigned behind the hooks' back is only noticed on the next Update (:289–292).
	far.setFrame(new Region(0, 0, 300, 40));
	assert.equal(sv.contentView.frame.w, 100, "no hook ran yet");
	sv.update();
	assert.equal(sv.contentView.frame.w, 300, "Update re-runs ResizeToSubviews");
});

test("r1937 SizeChanged: resizing the scroll view scrolls the content by the delta (ScrollView.cpp:15–27)", () => {
	const sv = mk();
	sv.contentView.addSubview(new View(new Region(0, 0, 40, 40)));
	sv.contentView.addSubview(new View(new Region(150, 150, 50, 50))); // content 200x200
	sv.scrollTo(new Point(-40, -60));
	assert.deepEqual([sv.contentView.frame.x, sv.contentView.frame.y], [-40, -60]);

	sv.setFrame(new Region(0, 0, 150, 150)); // dx = +50, dy = +50
	assert.deepEqual(
		[sv.contentView.frame.w, sv.contentView.frame.h],
		[200, 200],
		"the content still encloses both children",
	);
	assert.deepEqual(
		[sv.contentView.frame.x, sv.contentView.frame.y],
		[0, -10],
		"origin moved by the delta (-40+50 clamps to 0, -60+50 = -10)",
	);
});

test("r1937 SubviewAt: the content view itself is never a hit (ScrollView.cpp:283–287)", () => {
	const sv = mk();
	const child = new View(new Region(10, 10, 20, 20));
	sv.contentView.addSubview(child);

	// Non-recursive, every hit inside the viewport lands on the content view — which
	// upstream masks to NULL, so nothing is reported at all.
	assert.equal(sv.subviewAt(new Point(15, 15), false, false), null, "content view masked out");
	// Recursive reaches the child, and a point that only hits the content is still masked.
	assert.equal(sv.subviewAt(new Point(15, 15), false, true), child, "child hit");
	assert.equal(
		sv.subviewAt(new Point(60, 60), false, true),
		null,
		"inside the content but outside the child: the content view is masked out",
	);
});

test("r1937 ScrollTo/ScrollDelta: the origin is clamped to the overflow and the one-arg forms mean duration 0 (ScrollView.cpp:316–352)", () => {
	const sv = mk();
	// A subview that big is what keeps the content at 200x200: assigning the
	// content frame directly would be undone by the next ResizeToSubviews.
	sv.contentView.addSubview(new View(new Region(0, 0, 200, 200)));
	assert.deepEqual([sv.contentView.frame.w, sv.contentView.frame.h], [200, 200]);

	sv.scrollTo(new Point(50, 50));
	assert.deepEqual(
		[sv.contentView.frame.x, sv.contentView.frame.y],
		[0, 0],
		"clamped at the top-left",
	);

	sv.scrollTo(new Point(-1000, -1000));
	assert.deepEqual(
		[sv.contentView.frame.x, sv.contentView.frame.y],
		[-100, -100],
		"clamped at viewport - content",
	);

	sv.scrollTo(new Point(0, 0));
	sv.scrollDelta(new Point(-30, -40));
	assert.deepEqual([sv.contentView.frame.x, sv.contentView.frame.y], [-30, -40]);
	assert.equal(sv.isAnimated(), false, "the one-argument form cancels the animation");
});

test("r1937 SetScrollIncrement: both bars take the same step (ScrollView.cpp:306–314)", () => {
	const sv = mk();
	const hbar = { stepIncrement: 1 };
	const vbar = { stepIncrement: 1 };
	sv.hscroll = hbar;
	sv.vscroll = vbar;
	sv.setScrollIncrement(7);
	assert.equal(hbar.stepIncrement, 7);
	assert.equal(vbar.stepIncrement, 7);

	const bare = mk();
	bare.setScrollIncrement(9); // both bars null — no throw, no effect
});
