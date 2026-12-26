// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1931: pin the two real gaps the r1930 seam census ranked out of
// core/GUI/View.cpp's flagged rows (plan §8 item 4's per-file read):
//
//   - IsDisabledCursor (View.cpp:145–151) — the disabled-cursor hint exists only
//     under `DebugMode::VIEWS`; the port returned false unconditionally, so a
//     VIEWS debug session never saw the hint the cursor lookup
//     (WindowManager.cpp:499–527 via WindowManager.js:522) asks for.
//   - RemoveSubview (View.cpp:431–456) — upstream refuses a view whose
//     `superView` is not this view *before* touching the list; the port went
//     straight to `indexOf`, so an inconsistent pointer could unlink a child.
//
// The rest of the flagged rows were read in the same pass and are artefacts or
// documented deviations, not thin bodies: `Draw` (View.cpp:237–308) carries the
// whole law plus the VIEWS debug overlay (#drawViewDebugOverlay mirrors
// :271–305), `DrawBackground` (:204–235) is a documented deviation (the port
// always clips with the drawing frame), `SetFrameSize` (:621–632) delegates to
// `setFrame`, which does the clamp/ResizeSubviews/SizeChanged order, and
// `ContainsView` (:534–553) is recursive both ways. Pinned here so the census
// flags stay "read", not "unknown".

import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region, Size } from "@gemrb-js/formats/core/Region.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";

/** A view whose flags can be set without dragging in a Control. */
class Probe extends View {
	constructor(frame = new Region()) {
		super(frame);
		this.removed = [];
		this.removals = [];
	}

	removedFromView(parent) {
		this.removed.push(parent);
	}

	subviewRemoved(sub, caller) {
		this.removals.push({ sub, caller });
	}
}

/** Run `fn` with the VIEWS debug bit set, then restore the word. */
function withViewsDebug(fn) {
	const previous = setDebugMode(DebugMode.VIEWS, BitOp.SET);
	try {
		return fn();
	} finally {
		// `setDebugMode(NONE, SET)` clears every bit — the module word is global,
		// so a test that leaks VIEWS would change every later Icon/cursor read.
		setDebugMode(DebugMode.NONE, BitOp.SET);
		assert.equal(previous, true, "SetDebugMode accepts the VIEWS bits");
	}
}

test("IsDisabledCursor answers false in a normal build, the view's own state in VIEWS debug", () => {
	const view = new Probe();
	assert.equal(view.isDisabledCursor(), false, "release builds never report the hint");

	view.setFlags(ViewFlags.Disabled, BitOp.SET);
	assert.equal(view.isDisabledCursor(), false, "still false without the VIEWS mode");

	withViewsDebug(() => {
		assert.equal(view.isDisabledCursor(), true, "VIEWS debug + Disabled = the hint");
		const enabled = new Probe();
		assert.equal(enabled.isDisabledCursor(), false, "VIEWS debug alone is not disabled");
	});
	assert.equal(view.isDisabledCursor(), false, "the mode word is restored, not leaked");
});

test("a window forwards the hint from itself and the hovered subview (Window.cpp:495–497)", async () => {
	const { Window } = await import("../src/core/GUI/Window.js");
	withViewsDebug(() => {
		const win = new Window(new Region(0, 0, 100, 100));
		const child = new View(new Region(0, 0, 10, 10));
		win.addSubview(child);
		win.hoverView = child;
		assert.equal(win.isDisabledCursor(), false);

		child.setFlags(ViewFlags.Disabled, BitOp.SET);
		assert.equal(
			win.isDisabledCursor(),
			true,
			"the window reports the hovered control's disabled state",
		);
	});
});

test("RemoveSubview refuses a view that does not belong to this view", () => {
	const parent = new Probe();
	const other = new Probe();
	const child = new Probe();
	other.addSubview(child);
	assert.equal(child.superView, other);

	assert.equal(parent.removeSubview(child), null, "no unlink across parents");
	assert.equal(child.superView, other, "the real parent keeps its child");
	assert.equal(other.subViews.length, 1);
	assert.equal(parent.removeSubview(null), null, "a null view is refused, not thrown at");

	// The stale-pointer case the guard exists for: the child is listed here but
	// its superView points elsewhere. Upstream returns NULL before the list scan.
	const stale = new Probe();
	parent.addSubview(stale);
	stale.superView = other;
	assert.equal(parent.removeSubview(stale), null);
	assert.equal(parent.subViews.length, 1, "the list is untouched");
});

test("RemoveSubview unlinks, notifies the parent chain and the removed view", () => {
	const root = new Probe();
	const parent = new Probe();
	const child = new Probe();
	root.addSubview(parent);
	parent.addSubview(child);
	child.removed.length = 0;
	parent.removals.length = 0;
	root.removals.length = 0;

	assert.equal(parent.removeSubview(child), child);
	assert.equal(child.superView, null, "superView cleared");
	assert.deepEqual(parent.subViews, [], "unlinked from the child list");
	assert.deepEqual(child.removed, [parent], "RemovedFromView fired once, with the parent");
	assert.equal(parent.removals.length, 1, "the parent is told first");
	assert.equal(parent.removals[0].sub, child);
	assert.equal(root.removals.length, 1, "then every superview up the chain (View.cpp:446–455)");
	assert.equal(root.removals[0].sub, child);
	assert.equal(root.removals[0].caller, parent, "the caller is the view it left");
});

test("SetFrameSize keeps the clamp and the resize order through setFrame", () => {
	const parent = new Probe(new Region(10, 20, 100, 100));
	const child = new View(new Region(0, 0, 100, 100));
	child.autoResizeFlags = 0; // ResizeNone — the child keeps its frame
	parent.addSubview(child);
	let resized = 0;
	let sizeChangedTo = null;
	const originalResize = parent.resizeSubviews.bind(parent);
	parent.resizeSubviews = (oldSize) => {
		resized++;
		originalResize(oldSize);
	};
	parent.sizeChanged = (oldSize) => {
		sizeChangedTo = oldSize;
	};

	parent.setFrameSize(new Size(120, 90));
	assert.deepEqual(parent.frame.size, new Size(120, 90));
	assert.equal(resized, 1, "ResizeSubviews runs once on a real size change");
	assert.deepEqual(sizeChangedTo, new Size(100, 100), "SizeChanged gets the OLD size");

	resized = 0;
	parent.setFrameSize(new Size(120, 90));
	assert.equal(resized, 0, "a no-op resize takes the oldSize == s early return");

	// View.cpp:626–627 — std::max(0, …) on both dimensions.
	parent.setFrameSize(new Size(-5, -7));
	assert.deepEqual(parent.frame.size, new Size(0, 0), "negative dimensions clamp to 0");
});

test("ContainsView is recursive and refuses null (View.cpp:534–553)", () => {
	const root = new Probe();
	const mid = new Probe();
	const leaf = new Probe();
	const stranger = new Probe();
	root.addSubview(mid);
	mid.addSubview(leaf);

	assert.equal(root.containsView(root), true, "a view contains itself");
	assert.equal(root.containsView(leaf), true, "membership is recursive");
	assert.equal(leaf.containsView(root), false, "not upwards");
	assert.equal(root.containsView(stranger), false);
	assert.equal(root.containsView(null), false);
});
