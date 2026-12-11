// Wave-0 faithful port pins: core/Region.h + Region.cpp (round 308).
// Every quirk kept 1:1: the component-wise `less`, int-division truncation
// toward zero (incl. negatives), half-open regions, edge-touch ≠ intersect.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	BasePoint,
	Point,
	Region,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	SearchmapPoint,
	Size,
} from "../src/index.js";

test("BasePoint defaults, arithmetic, sentinels (Region.h:28–52)", () => {
	const z = new BasePoint();
	assert.equal(z.x, 0);
	assert.equal(z.y, 0);
	assert.ok(z.isZero());
	assert.ok(!z.isInvalid());
	const p = new BasePoint(3, -4);
	assert.ok(p.add(new BasePoint(1, 1)).equals(new BasePoint(4, -3)));
	assert.ok(p.sub(new BasePoint(1, 1)).equals(new BasePoint(2, -5)));
	p.invalidate();
	assert.ok(p.isInvalid());
	p.reset();
	assert.ok(p.isZero());
});

test("BasePoint less quirk: (1,5) vs (2,3) fails, (1,3) vs (2,3) passes", () => {
	assert.ok(!new BasePoint(1, 5).less(new BasePoint(2, 3)));
	assert.ok(new BasePoint(1, 3).less(new BasePoint(2, 3)));
	assert.ok(new BasePoint(2, 3).less(new BasePoint(2, 3)), "reflexive — not a strict order");
	// The Cmp functor IS the lexicographic map ordering (Region.h:66–71).
	assert.ok(BasePoint.cmp(new BasePoint(1, 5), new BasePoint(2, 3)));
	assert.ok(!BasePoint.cmp(new BasePoint(2, 3), new BasePoint(1, 5)));
});

test("IsWithinRadius squared compare (Region.cpp:16–21)", () => {
	const o = new BasePoint(0, 0);
	assert.ok(o.isWithinRadius(5, new BasePoint(3, 4)), "3-4-5 on the boundary");
	assert.ok(!o.isWithinRadius(5, new BasePoint(4, 4)));
});

test("IsWithinEllipse 16/12 iso defaults (Region.cpp:23–34)", () => {
	const o = new BasePoint(0, 0);
	assert.ok(o.isWithinEllipse(1, new BasePoint(16, 0)), "a-axis extreme");
	assert.ok(o.isWithinEllipse(1, new BasePoint(0, 12)), "b-axis extreme");
	assert.ok(!o.isWithinEllipse(1, new BasePoint(16, 12)), "bbox corner is outside the ellipse");
	assert.ok(!o.isWithinEllipse(1, new BasePoint(17, 0)), "bbox reject");
	// explicit axes
	assert.ok(o.isWithinEllipse(2, new BasePoint(6, 0), 3, 4));
	assert.ok(!o.isWithinEllipse(2, new BasePoint(7, 0), 3, 4));
});

test("Point in-place ops and int division truncation toward zero (Region.cpp:46–65)", () => {
	const p = new Point(7, -7);
	p.iadd(new Point(2, 2));
	assert.ok(p.equals(new Point(9, -5)));
	p.isub(new Point(4, 4));
	assert.ok(p.equals(new Point(5, -9)));
	p.div(2);
	assert.ok(p.equals(new Point(2, -4)), "C++ int division truncates toward zero, not floor");
	assert.ok(p.add(new Point(1, 1)) instanceof Point);
});

test("SearchmapPoint conversion truncates negatives; navmap origin/center (Region.h:92–117)", () => {
	const sp = new SearchmapPoint(new Point(35, 27));
	assert.equal(sp.x, 2); // 35/16 = 2.1875 → 2
	assert.equal(sp.y, 2); // 27/12 = 2.25 → 2
	assert.ok(sp.toNavmapOrigin().equals(new Point(32, 24)));
	assert.ok(sp.toNavmapCenter().equals(new Point(40, 30)));
	const neg = new SearchmapPoint(new Point(-1, -1));
	assert.equal(neg.x, 0, "−1/16 truncates to 0, not −1");
	assert.equal(neg.y, 0);
	assert.ok(sp.add(new SearchmapPoint(1, 1)).equals(new SearchmapPoint(3, 3)));
	assert.ok(sp.mul(2).equals(new SearchmapPoint(4, 4)));
	assert.equal(SEARCHMAP_TILE_WIDTH, 16);
	assert.equal(SEARCHMAP_TILE_HEIGHT, 12);
});

test("Size center truncation, IsInvalid non-positive, half-open PointInside (Region.h:139)", () => {
	const s = new Size(7, 5);
	assert.ok(s.center().equals(new Point(3, 2)));
	assert.equal(s.area(), 35);
	assert.ok(new Size(0, 5).isInvalid(), "zero width is invalid");
	assert.ok(new Size(-1, 5).isInvalid());
	assert.ok(!s.isInvalid());
	assert.ok(s.pointInside(new Point(6, 4)));
	assert.ok(!s.pointInside(new Point(7, 4)), "max edge excluded");
	assert.ok(!s.pointInside(new Point(-1, 0)));
});

test("Region accessors alias origin/size (Region.h:155–158)", () => {
	const r = new Region(1, 2, 3, 4);
	r.x = 10;
	r.w = 30;
	assert.equal(r.origin.x, 10);
	assert.equal(r.size.w, 30);
	assert.ok(r.equals(new Region(10, 2, 30, 4)));
	const copy = new Region(r);
	copy.y = 99;
	assert.equal(r.y, 2, "copy ctor is deep");
	const ps = new Region(new Point(5, 6), new Size(7, 8));
	assert.ok(ps.equals(new Region(5, 6, 7, 8)));
});

test("Region PointInside half-open; RectInside; edge-touch does not intersect (Region.cpp:122–159)", () => {
	const r = new Region(0, 0, 10, 10);
	assert.ok(r.pointInside(new Point(0, 0)));
	assert.ok(r.pointInside(new Point(9, 9)));
	assert.ok(!r.pointInside(new Point(10, 5)), "max edge excluded");
	assert.ok(r.rectInside(new Region(2, 2, 8, 8)));
	assert.ok(r.rectInside(new Region(0, 0, 10, 10)), "self-inside");
	assert.ok(!r.rectInside(new Region(2, 2, 9, 8)));
	assert.ok(!r.intersectsRegion(new Region(10, 0, 5, 5)), "edge-touch is not intersection");
	assert.ok(r.intersectsRegion(new Region(9, 9, 5, 5)));
	assert.ok(!r.intersectsRegion(new Region(0, 10, 5, 5)));
});

test("Region Intersect may go negative-size (Region.cpp:161–169)", () => {
	const r = new Region(0, 0, 10, 10);
	const i = r.intersect(new Region(5, 5, 10, 10));
	assert.ok(i.equals(new Region(5, 5, 5, 5)));
	const disjoint = r.intersect(new Region(20, 20, 5, 5));
	assert.ok(
		disjoint.w < 0 && disjoint.h < 0,
		"upstream returns the negative overlap, not an empty rect",
	);
});

test("Region Center/Maximum int division (Region.h:175–176)", () => {
	const r = new Region(1, 1, 7, 5);
	assert.ok(r.center().equals(new Point(4, 3)), "1+7/2=4, 1+5/2=3");
	assert.ok(r.maximum().equals(new Point(8, 6)));
});

test("Region Intercept vert/horiz/diagonal (Region.cpp:171–207)", () => {
	const r = new Region(0, 0, 10, 10); // center (5,5)
	assert.ok(r.intercept(new Point(5, -20)).equals(new Point(5, 0)), "vertical up");
	assert.ok(r.intercept(new Point(5, 30)).equals(new Point(5, 10)), "vertical down");
	assert.ok(r.intercept(new Point(-20, 5)).equals(new Point(0, 5)), "horizontal left");
	assert.ok(r.intercept(new Point(30, 5)).equals(new Point(10, 5)), "horizontal right");
	// diagonal through the center hits a corner-ish border point
	const d = r.intercept(new Point(20, 20));
	assert.ok(r.pointInside(d) || d.equals(new Point(10, 10)));
	// Region.cpp:190–192 can fuse the multiply and add on some C++ targets.
	// Pin the result with separate float32 rounding on every JS host.
	const viewport = new Region(0, 0, 640, 480);
	assert.deepEqual(viewport.intercept(new Point(40, 37)), new Point(0, 8));
});

test("Region expand/scale/unscale int math (Region.cpp:209–261)", () => {
	const r = new Region(5, 5, 10, 10);
	r.expandToPoint(new Point(0, 20));
	assert.ok(r.equals(new Region(0, 5, 15, 15)));
	r.expandAllSides(2);
	assert.ok(r.equals(new Region(-2, 3, 19, 19)));
	const s = new Region(0, 0, 10, 10);
	s.scale(50);
	assert.ok(s.equals(new Region(2, 2, 5, 5)), "re-centered integer scale");
	s.unscale(50);
	assert.ok(s.equals(new Region(0, 0, 10, 10)));
	const odd = new Region(0, 0, 7, 7);
	odd.scale(50); // 7*50/100 = 3, (7-3)/2 = 2
	assert.ok(odd.equals(new Region(2, 2, 3, 3)));
});

test("ExpandToRegion four corners; RegionEnclosingRegions pair/array/empty (Region.cpp:226–232, Region.h:184–211)", () => {
	const r = new Region(0, 0, 5, 5);
	r.expandToRegion(new Region(10, 10, 5, 5));
	assert.ok(r.equals(new Region(0, 0, 15, 15)));
	const enc = Region.regionEnclosingRegions(new Region(0, 0, 5, 5), new Region(10, 10, 5, 5));
	assert.ok(enc.equals(new Region(0, 0, 15, 15)));
	const arr = Region.regionEnclosingRegions([new Region(1, 1, 2, 2), new Region(5, 5, 2, 2)]);
	assert.ok(arr.equals(new Region(1, 1, 6, 6)));
	assert.ok(Region.regionEnclosingRegions([]).equals(new Region()));
});

test("RegionFromPoints order-independent (Region.h:213–225)", () => {
	const a = new Point(10, 10);
	const b = new Point(2, 4);
	assert.ok(Region.regionFromPoints(a, b).equals(new Region(2, 4, 8, 6)));
	assert.ok(Region.regionFromPoints(b, a).equals(new Region(2, 4, 8, 6)));
});
