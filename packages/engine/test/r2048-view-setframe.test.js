// r2048 — `core/GUI/View.cpp`'s frame law, read line by line and pinned:
//   SetFrame        View.cpp:604–608   SetFrameOrigin(r.origin); SetFrameSize(r.size)
//   SetFrameOrigin  View.cpp:610–619   same-origin early return → MarkDirty → OriginChanged
//   SetFrameSize    View.cpp:621–632   raw-size early return → clamp → ResizeSubviews → SizeChanged
//   MarkDirty       View.cpp:81–96     the overload pair (no dirty rects upstream either)
//   ContainsView    View.cpp:534–553   the direct child test is redundant with the recursion
//
// r1931 read this file's census rows and accepted the port's one-method `setFrame`
// fold as faithful. It was not: the fold dropped `OriginChanged` (a virtual with no
// overrides anywhere, so no behaviour was lost) and marked the view dirty even for a
// frame that did not change, because the fold had no early returns — upstream returns
// from both steps before touching `dirty` (:612, :623). A real origin or size change
// does dirty (the origin step :616, ResizeSubviews :601), so the drawn result was the
// same; the stray dirt only repainted an unchanged view. The three methods now mirror
// upstream's two steps and their own early returns (found-issues VIEW-1).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { AutoresizeFlags, View } from "../src/core/GUI/View.js";

/** A view that records the two frame hooks, cleaned of constructor dirt. */
function makeView(w = 100, h = 50) {
	const view = new View(new Region(0, 0, w, h));
	const calls = [];
	view.originChanged = (oldP) => calls.push(["originChanged", oldP.x, oldP.y]);
	view.sizeChanged = (oldSize) => calls.push(["sizeChanged", oldSize.w, oldSize.h]);
	view.dirty = false;
	return { view, calls };
}

test("SetFrame runs the origin step then the size step (:606–607)", () => {
	const { view } = makeView();
	const order = [];
	const origin = view.setFrameOrigin.bind(view);
	const size = view.setFrameSize.bind(view);
	view.setFrameOrigin = (p) => {
		order.push("origin");
		return origin(p);
	};
	view.setFrameSize = (s) => {
		order.push("size");
		return size(s);
	};
	view.setFrame(new Region(10, 20, 30, 40));
	assert.deepEqual(order, ["origin", "size"]);
	assert.deepEqual([view.frame.x, view.frame.y, view.frame.w, view.frame.h], [10, 20, 30, 40]);
});

test("an unchanged frame is a no-op: no dirt, no hooks (:612, :623)", () => {
	const { view, calls } = makeView();
	view.setFrame(new Region(0, 0, 100, 50));
	assert.equal(view.dirty, false, "upstream never reaches MarkDirty");
	assert.deepEqual(calls, []);
});

test("a move dirties the view and fires OriginChanged with the old origin (:616–618)", () => {
	const { view, calls } = makeView();
	view.setFrame(new Region(7, 9, 100, 50));
	assert.equal(view.dirty, true);
	assert.deepEqual(calls, [["originChanged", 0, 0]]);
});

test("a size-only change fires SizeChanged and dirties via ResizeSubviews (:623–631, :601)", () => {
	const { view, calls } = makeView();
	view.setFrame(new Region(0, 0, 60, 40));
	assert.deepEqual(calls, [["sizeChanged", 100, 50]]);
	assert.equal(view.dirty, true, "ResizeSubviews marks dirty even with no subviews (:601)");
	assert.deepEqual([view.frame.w, view.frame.h], [60, 40], "the frame still changed");
});

test("ResizeSubviews dirties the parent and applies the autoresize arms (:566–601)", () => {
	const { view } = makeView(100, 50);
	// ResizeRight alone anchors the right edge: the subview MOVES by the delta
	const mover = new View(new Region(10, 10, 10, 10));
	mover.autoResizeFlags = AutoresizeFlags.ResizeRight;
	// both horizontal bits widen it instead
	const widener = new View(new Region(10, 10, 10, 10));
	widener.autoResizeFlags = AutoresizeFlags.ResizeHorizontal;
	view.addSubview(mover);
	view.addSubview(widener);
	view.dirty = false;
	view.setFrame(new Region(0, 0, 130, 50));
	assert.equal(view.dirty, true, "ResizeSubviews ends with MarkDirty (:601)");
	assert.equal(mover.frame.x, 40, "ResizeRight alone → x += delta (:578–580)");
	assert.equal(mover.frame.w, 10, "…and the width is untouched");
	assert.equal(widener.frame.w, 40, "ResizeLeft|ResizeRight → w += delta (:578–579)");
	assert.equal(widener.frame.x, 10, "…and the origin is untouched");
});

test("the raw size is compared, then clamped with std::max(0, …) (:623, :626–627)", () => {
	const { view, calls } = makeView(0, 0);
	// raw (-5,-5) differs from (0,0) → the body runs, SizeChanged fires, the clamp keeps 0
	view.setFrame(new Region(0, 0, -5, -5));
	assert.deepEqual(calls, [["sizeChanged", 0, 0]]);
	assert.deepEqual([view.frame.w, view.frame.h], [0, 0]);
	// a permanently-negative request never converges: :623 compares the raw size with the
	// clamped-and-stored one, so every repeat runs the body again (faithful, if odd)
	calls.length = 0;
	view.setFrame(new Region(0, 0, -5, -5));
	assert.deepEqual(calls, [["sizeChanged", 0, 0]]);
});

test("markDirty has both upstream overloads; the region form dirties the same flag (:81–96)", () => {
	const { view } = makeView();
	view.markDirty();
	assert.equal(view.dirty, true);
	view.dirty = false;
	view.markDirty(new Region(1, 1, 2, 2));
	assert.equal(view.dirty, true, "the rgn overload is a no-arg overload upstream too");
});

test("containsView is recursive; the direct-child test upstream is redundant (:534–553)", () => {
	const root = new View(new Region(0, 0, 100, 100));
	const child = new View(new Region(0, 0, 10, 10));
	const grandchild = new View(new Region(0, 0, 5, 5));
	root.addSubview(child);
	child.addSubview(grandchild);
	assert.equal(root.containsView(root), true, "this == view");
	assert.equal(root.containsView(child), true);
	assert.equal(root.containsView(grandchild), true, "recursion covers the direct test");
	assert.equal(root.containsView(new View(new Region(0, 0, 1, 1))), false);
	assert.equal(child.containsView(root), false, "downwards only");
});

test("setFrameSize alone resizes and relays — the census's STUB row is a delegation, not a stub", () => {
	const { view, calls } = makeView();
	view.setFrameSize(new Point(20, 30) && { w: 20, h: 30 });
	assert.deepEqual([view.frame.w, view.frame.h], [20, 30]);
	assert.deepEqual(calls, [["sizeChanged", 100, 50]]);
});
