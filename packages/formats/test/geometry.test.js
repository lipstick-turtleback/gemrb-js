// Wave-0 faithful port pins: core/Geometry.h + Geometry.cpp (round 308).
// The pseudoAtan2 approximation is the DEFAULT angle source upstream — its
// documented max error (0.1620°) is pinned here as a property, plus quadrant
// correctness, float32 zero-case, and the int-truncation laws.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	angleFromPoints,
	area2,
	collinear,
	distance,
	intersectSegmentScanline,
	intersectSegments,
	left,
	Point,
	plotCircle,
	plotEllipse,
	Region,
	rotatePoint,
	squaredDistance,
} from "../src/core/Geometry.js";

const PI_2 = Math.fround(Math.PI / 2);

test("AngleFromPoints zero case returns −π/2 as float (Geometry.cpp:20,48)", () => {
	assert.equal(angleFromPoints(0, 0), -PI_2);
	assert.equal(angleFromPoints(new Point(3, 3), new Point(3, 3)), -PI_2);
});

test("pseudoAtan2 stays within the documented 0.1620° error bound (Geometry.cpp:12–14)", () => {
	const maxErrRad = (0.162 * Math.PI) / 180;
	let worst = 0;
	for (let deg = 0; deg < 360; deg += 1) {
		for (const r of [1, 7, 100]) {
			const a = (deg * Math.PI) / 180;
			const x = r * Math.cos(a);
			const y = r * Math.sin(a);
			const got = angleFromPoints(y, x);
			const want = Math.atan2(y, x);
			// wrap-aware difference
			let d = Math.abs(got - want);
			if (d > Math.PI) d = 2 * Math.PI - d;
			worst = Math.max(worst, d);
		}
	}
	assert.ok(worst <= maxErrRad + 1e-6, `worst error ${((worst * 180) / Math.PI).toFixed(4)}°`);
});

test("pseudoAtan2 axis cases match atan2 modulo 2π (Geometry.cpp:24–36)", () => {
	// Upstream's range is [−π/2, 3π/2) — the quadrant offset is NOT
	// wrap-normalized (q=2 for x<0,y<0), so compare wrap-aware.
	for (const [x, y] of [
		[10, 1],
		[-10, 1],
		[-10, -1],
		[10, -1],
		[0, 5],
		[0, -5],
		[5, 0],
		[-5, 0],
	]) {
		const got = angleFromPoints(y, x);
		const want = Math.atan2(y, x);
		let d = Math.abs(got - want);
		if (d > Math.PI) d = 2 * Math.PI - d;
		assert.ok(d < 0.003, `(${x},${y}): got ${got}, want ${want}`);
	}
});

test("exact mode uses atan2 (Geometry.cpp:51–55)", () => {
	const p1 = new Point(10, 10);
	const p2 = new Point(3, 7);
	assert.equal(angleFromPoints(p1, p2, true), Math.fround(Math.atan2(3, 7)));
});

test("RotatePoint truncates toward zero (Geometry.cpp:60–66)", () => {
	const p = new Point(10, 0);
	const r0 = rotatePoint(p, 0);
	assert.ok(r0.equals(new Point(10, 0)));
	const r90 = rotatePoint(p, Math.PI / 2);
	assert.ok(r90.equals(new Point(0, 10)), "cos(π/2)≈6e-17 truncates to 0");
	// distance preserved within the 1px truncation budget
	const q = new Point(7, 3);
	const rq = rotatePoint(q, 0.7);
	assert.ok(Math.abs(distance(q, new Point(0, 0)) - distance(rq, new Point(0, 0))) <= 1);
});

test("Distance is truncated sqrt, SquaredDistance exact (Geometry.h:24–38, Geometry.cpp:68–74)", () => {
	assert.equal(distance(new Point(0, 0), new Point(3, 4)), 5);
	assert.equal(distance(new Point(0, 0), new Point(1, 1)), 1, "sqrt(2)=1.414 truncates to 1");
	assert.equal(squaredDistance(new Point(0, 0), new Point(3, 4)), 25);
	assert.equal(squaredDistance(new Point(1, 1), new Point(4, 5)), 25);
});

test("area2/left/collinear orientation (Geometry.cpp:76–93)", () => {
	const a = new Point(0, 0);
	const b = new Point(10, 0);
	assert.equal(area2(a, b, new Point(5, 5)), 50);
	assert.equal(area2(a, b, new Point(5, -5)), -50);
	assert.ok(left(a, b, new Point(5, 5)));
	assert.ok(!left(a, b, new Point(5, -5)));
	assert.ok(collinear(a, b, new Point(20, 0)));
	assert.ok(!collinear(a, b, new Point(20, 1)));
});

test("intersectSegments: crossing hits, endpoints/parallel/collinear decline (Geometry.cpp:95–117)", () => {
	const s = intersectSegments(
		new Point(0, 0),
		new Point(10, 10),
		new Point(0, 10),
		new Point(10, 0),
	);
	assert.ok(s.equals(new Point(5, 5)));
	assert.equal(
		intersectSegments(new Point(0, 0), new Point(10, 0), new Point(10, 0), new Point(20, 10)),
		null,
		"endpoint touch",
	);
	assert.equal(
		intersectSegments(new Point(0, 0), new Point(10, 0), new Point(0, 5), new Point(10, 5)),
		null,
		"parallel",
	);
	assert.equal(
		intersectSegments(new Point(0, 0), new Point(10, 0), new Point(2, 0), new Point(8, 0)),
		null,
		"collinear",
	);
	// truncation toward zero on a fractional hit
	const t = intersectSegments(new Point(0, 0), new Point(3, 3), new Point(0, 2), new Point(3, 1));
	assert.ok(t.equals(new Point(1, 1)), "hit (1.5,1.5) truncates to (1,1)");
});

test("intersectSegmentScanline: same-side/flat decline, int truncation (Geometry.cpp:119–130)", () => {
	assert.equal(intersectSegmentScanline(new Point(0, 5), new Point(10, 8), 2), null, "both above");
	assert.equal(
		intersectSegmentScanline(new Point(0, 2), new Point(10, 2), 2),
		null,
		"flat on the line",
	);
	assert.equal(intersectSegmentScanline(new Point(0, 0), new Point(10, 10), 5), 5);
	assert.equal(intersectSegmentScanline(new Point(0, 0), new Point(3, 3), 2), 2);
	// negative-side truncation toward zero: a=(0,0) b=(3,-3), y=-2 → x = 0 + (3*2)/(2-(-1))… y1=2,y2=-1 → (3*2)/3=2
	assert.equal(intersectSegmentScanline(new Point(0, 0), new Point(3, -3), -2), 2);
});

test("PlotCircle r=0 emits the origin once per octant; octant order (Geometry.cpp:132–194)", () => {
	const o = new Point(5, 5);
	const z = plotCircle(o, 0);
	assert.equal(z.length, 8);
	assert.ok(z.every((p) => p.equals(o)));
	// bit0 only → the (y,x) octant sequence for r=2: Bresenham emits
	// (0,2),(1,2),(2,1) — the last GenOctants runs after x passes y.
	const b0 = plotCircle(o, 2, 1);
	assert.deepEqual(
		b0.map((p) => [p.x - 5, p.y - 5]),
		[
			[2, 0],
			[2, 1],
			[1, 2],
		],
		"octant 0 emits (y,x) per step",
	);
	// full circle: every point within 1px of the radius (Bresenham property)
	const full = plotCircle(o, 10);
	assert.ok(full.length > 40);
	for (const p of full) {
		const d = Math.sqrt((p.x - 5) ** 2 + (p.y - 5) ** 2);
		assert.ok(Math.abs(d - 10) <= 1, `point (${p.x},${p.y}) at ${d}`);
	}
});

test("PlotEllipse: invalid → empty, square delegates to circle, points contained (Geometry.cpp:196–251)", () => {
	assert.deepEqual(plotEllipse(new Region(0, 0, 0, 5)), []);
	assert.deepEqual(plotEllipse(new Region(0, 0, -2, 5)), []);
	const sq = plotEllipse(new Region(0, 0, 10, 10));
	const ci = plotCircle(new Point(5, 5), 4);
	assert.deepEqual(sq, ci, "square → PlotCircle(w/2 − 1)");
	const el = plotEllipse(new Region(0, 0, 20, 10));
	assert.ok(el.length > 20);
	for (const p of el) {
		assert.ok(p.x >= 0 && p.x < 20 && p.y >= 0 && p.y < 10, `(${p.x},${p.y}) inside the rect`);
	}
	// flat ellipse exercises the tip-finishing tail loop
	const flat = plotEllipse(new Region(0, 0, 2, 20));
	assert.ok(flat.length > 0);
	for (const p of flat) {
		assert.ok(p.x >= -1 && p.x <= 2 && p.y >= 0 && p.y < 21, `tip (${p.x},${p.y})`);
	}
});
