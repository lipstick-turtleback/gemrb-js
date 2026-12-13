// SPDX-License-Identifier: GPL-2.0-or-later
// The coordinate conversion law of View (View.cpp:310–392) on a three-level
// chain: window root R(200,50) → child C(10,20) → grandchild G(5,7).
//
// Every literal below is derived by hand from the oracle, not from the port:
// ToSuper/FromSuper add or subtract one frame origin (:310–318);
// ToWindow/FromWindow walk to the null superView and stop there (:326, :335 —
// the root's own origin never enters the sum); ToScreen/FromScreen perform the
// same walk but apply the root origin as well (:341–345, :351–355). A Window's
// frame origin is its screen position, so that one term is the entire
// difference between the two pairs.
//
// Every call site converts once, at the Window (HIT_TEST,
// WindowManager.cpp:360–361), so the root branch of FromWindow is the recursion
// base that makes the argument window-local: the dispatch test drives the real
// Window.dispatchEvent with a screen point and asserts the third-level control
// is handed (3,4). WPC-1 was the opposite — the root subtracted its own frame,
// aliasing FromWindow to FromScreen and losing `FromWindow(ToWindow(p)) == p`;
// the last test now pins the identity instead.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Control } from "../../../packages/engine/src/core/GUI/Control.js";
import { EventType } from "../../../packages/engine/src/core/GUI/EventMgr.js";
import { View } from "../../../packages/engine/src/core/GUI/View.js";
import { Window } from "../../../packages/engine/src/core/GUI/Window.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";

// R is offset on both axes so any root term that leaks into a window-local
// conversion shows up as a wrong sign, not as a coincidence.
const ROOT = new Region(200, 50, 320, 240);
const CHILD = new Region(10, 20, 100, 100);
const GRAND = new Region(5, 7, 40, 40);

const chain = () => {
	const root = new Window(new Region(ROOT));
	const child = new View(new Region(CHILD));
	const grand = new View(new Region(GRAND));
	root.addSubview(child);
	child.addSubview(grand);
	return { root, child, grand };
};

const P = new Point(3, 4);

test("ToSuper/FromSuper are ±frame.origin, one view at a time (View.cpp:310–318)", () => {
	const { root, child, grand } = chain();
	assert.deepEqual(root.convertPointToSuper(P), new Point(203, 54));
	assert.deepEqual(child.convertPointToSuper(P), new Point(13, 24));
	assert.deepEqual(grand.convertPointToSuper(P), new Point(8, 11));

	assert.deepEqual(root.convertPointFromSuper(new Point(203, 54)), P);
	assert.deepEqual(child.convertPointFromSuper(new Point(13, 24)), P);
	assert.deepEqual(grand.convertPointFromSuper(new Point(8, 11)), P);
});

test("ToWindow stops at the root frame; ToScreen includes it (View.cpp:320–327, 338–346)", () => {
	const { root, child, grand } = chain();
	// Window-local: the root is the identity, each level adds only its own origin.
	assert.deepEqual(root.convertPointToWindow(P), P);
	assert.deepEqual(child.convertPointToWindow(P), new Point(13, 24));
	assert.deepEqual(grand.convertPointToWindow(P), new Point(18, 31));

	// Screen: the same sums plus the root's own frame origin.
	assert.deepEqual(root.convertPointToScreen(P), new Point(203, 54));
	assert.deepEqual(child.convertPointToScreen(P), new Point(213, 74));
	assert.deepEqual(grand.convertPointToScreen(P), new Point(218, 81));

	// The two pairs are one term apart, at every depth — independently computed.
	for (const view of [root, child, grand]) {
		const d = view.convertPointToScreen(P).x - view.convertPointToWindow(P).x;
		assert.equal(d, ROOT.x);
		assert.equal(view.convertPointToScreen(P).y - view.convertPointToWindow(P).y, ROOT.y);
	}
});

test("FromScreen inverts ToScreen at every level; drawingFrame is window-local (View.cpp:194–197, 348–356)", () => {
	const { root, child, grand } = chain();
	assert.deepEqual(root.convertPointFromScreen(new Point(203, 54)), P);
	assert.deepEqual(child.convertPointFromScreen(new Point(213, 74)), P);
	assert.deepEqual(grand.convertPointFromScreen(new Point(218, 81)), P);

	for (const view of [root, child, grand]) {
		assert.deepEqual(view.convertPointFromScreen(view.convertPointToScreen(P)), P);
	}

	// DrawingFrame = Region(ConvertPointToWindow(Point()), Dimensions()).
	assert.deepEqual(root.drawingFrame(), new Region(0, 0, 320, 240));
	assert.deepEqual(child.drawingFrame(), new Region(10, 20, 100, 100));
	assert.deepEqual(grand.drawingFrame(), new Region(15, 27, 40, 40));
});

test("region conversions move the origin and keep the size (View.cpp:370–392)", () => {
	const { grand } = chain();
	const r = new Region(3, 4, 10, 20);
	assert.deepEqual(grand.convertRegionToWindow(r), new Region(18, 31, 10, 20));
	assert.deepEqual(grand.convertRegionToScreen(r), new Region(218, 81, 10, 20));
	assert.deepEqual(grand.convertRegionFromScreen(new Region(218, 81, 10, 20)), r);
	assert.deepEqual(grand.convertRegionToSuper(r), new Region(8, 11, 10, 20));
	assert.deepEqual(grand.convertRegionFromSuper(new Region(8, 11, 10, 20)), r);
});

/** Records the point the engine hands a handler. */
class Probe extends Control {
	seen = null;
	onMouseDown(point) {
		this.seen = point;
		return true;
	}
}

test("a screen press lands on the third-level control at its local point (Window.cpp:326–338, 489–611)", () => {
	const root = new Window(new Region(ROOT));
	const child = new View(new Region(CHILD));
	const grand = new View(new Region(GRAND));
	const probe = new Probe(new Region(0, 0, 40, 40));
	grand.addSubview(probe);
	child.addSubview(grand);
	root.addSubview(child);

	// Screen point over probe-local (3,4): 200+10+5+3, 50+20+7+4.
	const screen = new Point(218, 81);
	assert.equal(root.dispatchEvent({ type: EventType.MouseDown, pos: screen }), true);
	assert.deepEqual(probe.seen, new Point(3, 4));
	assert.equal(root.trackingView, probe, "the press is tracked on the control");
	// One conversion, at the Window: the press's own position stays screen-space.
	assert.deepEqual(root.dragOrigin, screen);
});

// The whole WPC-1 fix is: make this test fail. Upstream's FromWindow is the
// identity at the root, so grand.FromWindow((18,31)) is (3,4); this port reads
// its argument as screen space instead and returns FromScreen's body.
test("the root branch of FromWindow is the identity, so the pair round-trips (View.cpp:329–336)", () => {
	const { root, child, grand } = chain();
	// Window-local: the root frame is NOT part of the sum, so the root is the identity.
	assert.deepEqual(root.convertPointFromWindow(P), P);
	assert.deepEqual(child.convertPointFromWindow(new Point(13, 24)), P);
	assert.deepEqual(grand.convertPointFromWindow(new Point(18, 31)), P);

	// The two pairs differ by exactly the root origin, never by a per-level term.
	assert.deepEqual(grand.convertPointToScreen(P), new Point(218, 81));
	assert.deepEqual(grand.convertPointFromScreen(new Point(218, 81)), P);
	const views = [root, child, grand];
	assert.deepEqual(
		views.map((v) => {
			const screen = v.convertPointToScreen(P);
			const local = v.convertPointToWindow(P);
			return new Point(screen.x - local.x, screen.y - local.y);
		}),
		views.map(() => new Point(ROOT.x, ROOT.y)),
	);

	// WPC-1 used to lose the root frame here; both round trips are the identity now.
	assert.deepEqual(
		views.map((v) => v.convertPointFromWindow(v.convertPointToWindow(P))),
		views.map(() => P),
	);
	assert.deepEqual(
		views.map((v) => v.convertPointFromScreen(v.convertPointToScreen(P))),
		views.map(() => P),
	);
	assert.deepEqual(
		grand.convertRegionFromWindow(grand.convertRegionToWindow(new Region(3, 4, 10, 20))),
		new Region(3, 4, 10, 20),
	);
});
