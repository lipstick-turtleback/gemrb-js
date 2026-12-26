// GlobalTimer viewport bookkeeping — the C++ value semantics the port lost.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// GemRB keeps three *copies* of the camera while panning/shaking it:
//   currentVP = gc->Viewport();        (GlobalTimer.cpp:46, :104 — a Region copy)
//   goal = gc->Viewport().origin;      (GlobalTimer.cpp:88 — a Point copy)
//   Point shakeP = gc->Viewport().origin; (GlobalTimer.cpp:99 — a Point copy)
// The port assigned the live `gc.viewport` Region / its live origin Point instead, so
// `goal` aliased the camera itself. DoStep's next `goal.Invalidate()` (GlobalTimer.cpp:64,
// Region.h:49–52 → (-1,-1)) then wrote the invalid sentinel into the viewport: the world
// raster drew nothing (a black screen) until something re-centred the camera (a portrait
// click → ChangeMap → MoveViewportTo). A critical hit reached it every time — the crit
// sets `attackProjectile.Shake = 10` (Actor.cpp:11762), whose payload calls
// `SetScreenShake(Point(Shake, Shake), Shake)` (Projectile.cpp:413–416).
//
// The fake GameControl below mirrors the ported GameControl::MoveViewportTo's very first
// test (`differs`, GameControl.js:1353 / GameControl.cpp:1733): a request for the position
// the camera already has returns false, which is the "we have moved as close to the goal
// as possible" limb that aliased `goal`.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { GlobalTimer } from "../src/core/GlobalTimer.js";

/** A GameControl stand-in whose `viewport()` hands back the live Region, exactly like
 * the ported control (the boot facade's `viewport: () => gcViewport`). */
function makeControl(origin = { x: 3100, y: 2500 }, size = { w: 1024, h: 768 }) {
	const viewport = new Region(origin.x, origin.y, size.w, size.h);
	const calls = { move: [], unlocked: [] };
	const control = {
		viewport: () => viewport,
		viewportRegion: viewport,
		calls,
		// GameControl::MoveViewportTo, reduced to the limb under test: same position ⇒ false.
		moveViewportTo(p /* , center, speed */) {
			calls.move.push({
				x: p.x,
				y: p.y,
				same: p.x === viewport.origin.x && p.y === viewport.origin.y,
			});
			if (p.x === viewport.origin.x && p.y === viewport.origin.y) return false;
			viewport.origin = new Point(p.x, p.y);
			return true;
		},
		// GameControl::MoveViewportUnlockedTo (GameControl.js:1361–1371) — assigns a Point.
		moveViewportUnlockedTo(p /* , center */) {
			calls.unlocked.push({ x: p.x, y: p.y, aliased: p === viewport.origin });
			viewport.origin = new Point(p.x, p.y);
		},
	};
	return control;
}

function makeTimer(control) {
	return new GlobalTimer({
		getMilliseconds: () => 0,
		gameControl: control,
		game: null,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
		windowManager: { fadeColor: { a: 0 } },
	});
}

test("a screen shake never invalidates the camera (crit-hit black screen)", () => {
	const control = makeControl();
	const timer = makeTimer(control);
	const start = { ...control.viewportRegion.origin };

	// Projectile::Payload (Projectile.cpp:413–416) — the crit-hit shake.
	timer.setScreenShake(new Point(10, 10), 3);

	// Run the shake out plus one settling tick (15 tps ⇒ one DoStep per tick).
	for (let i = 0; i < 12; i++) timer.doStep(1);

	const end = control.viewportRegion.origin;
	assert.notDeepEqual(
		{ x: end.x, y: end.y },
		{ x: -1, y: -1 },
		"the camera must not be invalidated",
	);
	assert.ok(
		Math.abs(end.x - start.x) <= 10 && Math.abs(end.y - start.y) <= 10,
		`the camera returns to the pre-shake spot (start ${start.x},${start.y}, end ${end.x},${end.y})`,
	);
	assert.equal(timer.shakeCounter, 0, "the shake finished");
});

test("the timer's goal is a copy, not the camera origin (DoStep aliasing)", () => {
	const control = makeControl();
	const timer = makeTimer(control);
	const liveOrigin = control.viewportRegion.origin;
	timer.setScreenShake(new Point(10, 10), 2);
	timer.doStep(1);
	assert.notEqual(timer.goal, liveOrigin, "goal aliased gc.viewport().origin");
	assert.notEqual(timer.currentVP, control.viewportRegion, "currentVP aliased gc.viewport()");
	assert.notEqual(
		timer.currentVP.origin,
		control.viewportRegion.origin,
		"currentVP.origin aliased the camera",
	);
	assert.notEqual(timer.goal, timer.currentVP.origin, "goal aliased the snapshot origin");
});

test("a pan pinned at the map edge leaves the camera alone (MoveViewportTo returned false)", () => {
	// A goal the control cannot reach: `moveViewportTo` answers false without moving, the
	// "something must have set a goal beyond the map" limb (GlobalTimer.cpp:86–90).
	const viewport = new Region(100, 100, 1024, 768);
	const control = {
		viewport: () => viewport,
		moveViewportTo: () => false,
		moveViewportUnlockedTo: (p) => {
			viewport.origin = new Point(p.x, p.y);
		},
	};
	const timer = makeTimer(control);
	timer.setMoveViewPort(new Point(4000, 4000), 40, false);
	timer.doStep(1);
	assert.deepEqual(
		{ ...viewport.origin },
		{ x: 100, y: 100 },
		"the clamped pan did not move the camera",
	);
	// The next DoStep runs the `!ViewportIsMoving()` early return → goal.Invalidate().
	timer.doStep(1);
	assert.deepEqual(
		{ ...viewport.origin },
		{ x: 100, y: 100 },
		"goal.Invalidate() reached the camera",
	);
});

test("the shake rides MoveViewportUnlockedTo with a copy (listener seam stays wired)", () => {
	const control = makeControl();
	const timer = makeTimer(control);
	timer.setScreenShake(new Point(10, 10), 3);
	for (let i = 0; i < 3; i++) timer.doStep(1);
	assert.ok(control.calls.unlocked.length >= 1, "the shake went through MoveViewportUnlockedTo");
	for (const call of control.calls.unlocked) {
		assert.equal(call.aliased, false, "the shake point must not be the live origin object");
	}
});

test("SetMoveViewPort snapshots the viewport (centring uses the snapshot size)", () => {
	const control = makeControl();
	const timer = makeTimer(control);
	timer.setMoveViewPort(new Point(4000, 4000), 0, true); // instant, centred
	assert.deepEqual(
		{ x: control.viewportRegion.origin.x, y: control.viewportRegion.origin.y },
		{ x: 4000 - 512, y: 4000 - 384 },
		"centring subtracts half the *snapshot* viewport",
	);
	assert.equal(timer.currentVP.w, 1024, "currentVP keeps the snapshot width");
});
