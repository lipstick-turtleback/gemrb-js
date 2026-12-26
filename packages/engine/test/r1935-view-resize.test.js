// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1935: pin View::ResizeSubviews (View.cpp:567–602) — the autoresize law
// every CHU control's layout depends on, and the `MarkDirty()` at its end that
// the port was missing.
//
// The missing mark was reachable: ContentContainer::SizeChanged assigns the frame
// directly (it cannot call SetFrame, which would recurse through SizeChanged) and
// then calls ResizeSubviews, so upstream's own dirty mark was the ONLY repaint
// request on that path (TextContainer.cpp:580–585). Without it a re-laid-out text
// container's children kept their old pixels until something else dirtied them.
//
// The flag combinations are pinned one by one because upstream's law is not the
// obvious one: ResizeRight alone moves the child's x with the delta and grows its
// width only when ResizeLeft is also set — i.e. "right" means "anchored right",
// and the width grows when both sides are anchored.

import assert from "node:assert/strict";
import test from "node:test";
import { Region, Size } from "@gemrb-js/formats/core/Region.js";
import { AutoresizeFlags, View } from "../src/core/GUI/View.js";

const A = AutoresizeFlags;

/** A parent 100x100 with one child at (10, 20) sized 30x40, flagged `flags`. */
function makePair(flags) {
	const parent = new View(new Region(0, 0, 100, 100));
	const child = new View(new Region(10, 20, 30, 40));
	child.autoResizeFlags = flags;
	parent.addSubview(child);
	return { parent, child };
}

test("ResizeNone leaves the child untouched even when the parent changes", () => {
	const { parent, child } = makePair(A.ResizeNone);
	parent.setFrameSize(new Size(200, 200));
	assert.deepEqual(child.frame, new Region(10, 20, 30, 40));
});

test("ResizeRight alone anchors the right edge: x moves, width stays", () => {
	const { parent, child } = makePair(A.ResizeRight);
	parent.setFrameSize(new Size(150, 100));
	assert.equal(child.frame.x, 60, "x = 10 + (150 - 100)");
	assert.equal(child.frame.w, 30, "the width only grows when BOTH sides anchor");
	parent.setFrameSize(new Size(100, 100));
	assert.equal(child.frame.x, 10, "shrinking moves it back");
});

test("ResizeLeft alone moves the child exactly like ResizeRight alone", () => {
	// Upstream's law is `if (ResizeRight) { if (ResizeLeft) w += d; else x += d; }
	// else if (ResizeLeft) x += d;` (View.cpp:575–583) — the names read like
	// anchors, but a single side only ever MOVES the child; only both sides
	// stretch it. Pinned so a "cleanup" cannot quietly change the meaning.
	const { parent, child } = makePair(A.ResizeLeft);
	parent.setFrameSize(new Size(150, 100));
	assert.equal(child.frame.x, 60, "x moves with the delta");
	assert.equal(child.frame.w, 30);
});

test("ResizeLeft | ResizeRight grows the width instead of moving the child", () => {
	const { parent, child } = makePair(A.ResizeLeft | A.ResizeRight);
	parent.setFrameSize(new Size(150, 100));
	assert.equal(child.frame.x, 10);
	assert.equal(child.frame.w, 80, "30 + 50");
});

test("the vertical law mirrors the horizontal one", () => {
	const bottom = makePair(A.ResizeBottom);
	bottom.parent.setFrameSize(new Size(100, 160));
	assert.equal(bottom.child.frame.y, 80, "y = 20 + 60");
	assert.equal(bottom.child.frame.h, 40);

	const both = makePair(A.ResizeTop | A.ResizeBottom);
	both.parent.setFrameSize(new Size(100, 160));
	assert.equal(both.child.frame.y, 20);
	assert.equal(both.child.frame.h, 100, "40 + 60");

	const top = makePair(A.ResizeTop);
	top.parent.setFrameSize(new Size(100, 160));
	assert.equal(top.child.frame.y, 80, "top alone moves the child, like bottom alone");
});

test("all four anchors stretch the child with the parent", () => {
	const { parent, child } = makePair(A.ResizeLeft | A.ResizeRight | A.ResizeTop | A.ResizeBottom);
	parent.setFrameSize(new Size(120, 110));
	assert.deepEqual(child.frame, new Region(10, 20, 50, 50));
	// shrinking past the child's size is clamped by setFrame, not by this law
	parent.setFrameSize(new Size(0, 0));
	assert.deepEqual(child.frame, new Region(10, 20, 0, 0));
});

test("ResizeSubviews marks the parent dirty itself (View.cpp:601)", () => {
	const { parent, child } = makePair(A.ResizeLeft | A.ResizeRight);
	// The path that made the missing mark reachable: a caller assigns the frame
	// directly and then resizes children, exactly like ContentContainer::SizeChanged.
	parent.dirty = false;
	parent.frame.w = 150;
	parent.resizeSubviews(new Size(100, 100));
	assert.equal(child.frame.w, 80);
	assert.equal(parent.dirty, true, "the resize is a repaint request");

	// A second resize after a clean draw must dirty it again.
	parent.dirty = false;
	parent.frame.w = 160;
	parent.resizeSubviews(new Size(150, 100));
	assert.equal(child.frame.w, 90);
	assert.equal(parent.dirty, true);
});

test("the mark reaches the ancestors, not just the resized view", () => {
	const root = new View(new Region(0, 0, 100, 100));
	const mid = new View(new Region(0, 0, 100, 100));
	const leaf = new View(new Region(0, 0, 10, 10));
	leaf.autoResizeFlags = A.ResizeLeft | A.ResizeRight;
	root.addSubview(mid);
	mid.addSubview(leaf);
	root.dirty = false;
	mid.dirty = false;
	mid.frame.w = 130;
	mid.resizeSubviews(new Size(100, 100));
	assert.equal(leaf.frame.w, 40);
	assert.equal(mid.dirty, true);
	assert.equal(root.dirty, true, "markDirty bubbles (View.cpp:162–185 emulation)");
});
