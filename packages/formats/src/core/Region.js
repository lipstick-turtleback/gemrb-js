// GemRB port metadata (generated)
// Upstream: core/Region.cpp core/Region.h
// Purpose: Region implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Region.h + core/Region.cpp (round 308, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Translation conventions (docs/engine/plans/full-port-plan.md):
// - Upstream class/method names kept verbatim (PascalCase) for 1:1 auditability.
// - C++ operators map to named methods: operator+ → add, operator- → sub,
//   operator+= → iadd, operator-= → isub, operator/ → div, operator== → equals,
//   operator!= → notEquals, operator< → less, operator* → mul.
// - C++ `int` division truncates toward zero → Math.trunc at the same points.
// - The Region x/y/w/h reference members (Region.h:155–158) become accessors
//   delegating to origin/size — same aliasing semantics.

/** Searchmap tile constants (Region.h:88–90). */
export const SEARCHMAP_TILE_WIDTH = 16;
export const SEARCHMAP_TILE_HEIGHT = 12;
export const SEARCHMAP_TILE_DIAGONAL = 20; // sqrt(16*16 + 12*12)

/**
 * BasePoint — point in 2d-space (Region.h:28–73). Integer coordinates; the
 * default is (0,0), the invalid sentinel (-1,-1).
 */
export class BasePoint {
	constructor(x = 0, y = 0) {
		this.x = x;
		this.y = y;
	}

	/** operator+ (Region.h:35) */
	add(p) {
		return new BasePoint(this.x + p.x, this.y + p.y);
	}

	/** operator- (Region.h:36) */
	sub(p) {
		return new BasePoint(this.x - p.x, this.y - p.y);
	}

	/** operator== (Region.h:38) */
	equals(p) {
		return this.x === p.x && this.y === p.y;
	}

	/** operator!= (Region.h:39) */
	notEquals(p) {
		return !this.equals(p);
	}

	/**
	 * operator< (Region.cpp:11–14) — QUIRK kept: this is component-wise `<=`,
	 * NOT a strict weak ordering (the Cmp functor below is the map ordering).
	 */
	less(p) {
		return this.x <= p.x && this.y <= p.y;
	}

	/** IsZero (Region.h:43–43) */
	isZero() {
		return this.x === 0 && this.y === 0;
	}

	/** IsInvalid (Region.h:44–44) */
	isInvalid() {
		return this.x === -1 && this.y === -1;
	}

	/** reset (Region.h:44–47) */
	reset() {
		this.x = 0;
		this.y = 0;
	}

	/** Invalidate (Region.h:51–54) */
	invalidate() {
		this.x = -1;
		this.y = -1;
	}

	/** IsWithinRadius (Region.cpp:16–21) — squared compare, no sqrt. */
	isWithinRadius(r, p) {
		const dx = this.x - p.x;
		const dy = this.y - p.y;
		return dx * dx + dy * dy <= r * r;
	}

	/**
	 * IsWithinEllipse (Region.cpp:23–34) — the BG2 iso ellipse, a=16 b=12
	 * defaults (Region.h:56): bbox reject, then b²x² + a²y² ≤ a²b²r².
	 */
	isWithinEllipse(r, p, a = 16, b = 12) {
		const dx = this.x - p.x;
		const dy = this.y - p.y;
		if (dx < -r * a || dx > r * a) return false;
		if (dy < -r * b || dy > r * b) return false;
		const ar = b * b * dx * dx + a * a * dy * dy;
		return ar <= a * a * b * b * r * r;
	}

	/** Cmp functor (Region.h:66–71) — lexicographic ordering for maps/sets. */
	static cmp(p1, p2) {
		return p1.x < p2.x || (p1.x === p2.x && p1.y < p2.y);
	}
}

/** Point — BasePoint with Point-typed arithmetic (Region.h:75–86). */
export class Point extends BasePoint {
	/** fmt::formatter<GemRB::Point> (Region.h:236–262) — `({:d}, {:d})`; the log formatter
	 * calls it for `{}` arguments like fmt does. */
	toString() {
		return `(${this.x}, ${this.y})`;
	}

	/** operator+ (Region.cpp:36–39) */
	add(p) {
		return new Point(this.x + p.x, this.y + p.y);
	}

	/** operator- (Region.cpp:41–44) */
	sub(p) {
		return new Point(this.x - p.x, this.y - p.y);
	}

	/** operator+= (Region.cpp:46–51) */
	iadd(rhs) {
		this.x += rhs.x;
		this.y += rhs.y;
		return this;
	}

	/** operator-= (Region.cpp:53–58) */
	isub(rhs) {
		this.x -= rhs.x;
		this.y -= rhs.y;
		return this;
	}

	/** operator/ (Region.cpp:60–65) — int division truncates toward zero. */
	div(d) {
		this.x = Math.trunc(this.x / d) | 0;
		this.y = Math.trunc(this.y / d) | 0;
		return this;
	}
}

/**
 * SearchmapPoint — the searchmap tile in navmap pixels (Region.h:92–117).
 * The Point→tile conversion is C++ int division (truncation toward zero,
 * including for negative coordinates — quirk kept).
 */
export class SearchmapPoint extends BasePoint {
	constructor(x = 0, y = 0) {
		if (x !== null && typeof x === "object") {
			// SearchmapPoint(const Point&) (Region.h:96–100) — any point-like
			// record (Point or plain {x,y}); the numeric overload is (x,y).
			super(
				Math.trunc(x.x / SEARCHMAP_TILE_WIDTH) | 0,
				Math.trunc(x.y / SEARCHMAP_TILE_HEIGHT) | 0,
			);
		} else {
			super(x, y);
		}
	}

	/** operator+ (Region.cpp:67–70) */
	add(p) {
		return new SearchmapPoint(this.x + p.x, this.y + p.y);
	}

	/** operator* (Region.cpp:72–75) */
	mul(n) {
		return new SearchmapPoint(this.x * n, this.y * n);
	}

	/** ToNavmapOrigin (Region.h:106–109) — tile top-left pixel. */
	toNavmapOrigin() {
		return new Point(this.x * SEARCHMAP_TILE_WIDTH, this.y * SEARCHMAP_TILE_HEIGHT);
	}

	/** ToNavmapCenter (Region.h:112–116) — where the search places its nodes. */
	toNavmapCenter() {
		return new Point(
			this.x * SEARCHMAP_TILE_WIDTH + SEARCHMAP_TILE_WIDTH / 2,
			this.y * SEARCHMAP_TILE_HEIGHT + SEARCHMAP_TILE_HEIGHT / 2,
		);
	}
}

/** Size (Region.h:119–137). */
export class Size {
	constructor(w = 0, h = 0) {
		this.w = w;
		this.h = h;
	}

	reset() {
		this.w = 0;
		this.h = 0;
	}

	equals(s) {
		return this.w === s.w && this.h === s.h;
	}

	notEquals(s) {
		return !this.equals(s);
	}

	/** Center (Region.h:134) — int division. */
	center() {
		return new Point(Math.trunc(this.w / 2) | 0, Math.trunc(this.h / 2) | 0);
	}

	area() {
		return this.w * this.h;
	}

	isZero() {
		return this.w === 0 && this.h === 0;
	}

	/** IsInvalid (Region.h:137–137) — non-positive, not just negative. */
	isInvalid() {
		return this.w <= 0 || this.h <= 0;
	}

	/** PointInside (Region.h:139–139) — half-open [0,w)×[0,h). */
	pointInside(p) {
		return p.x < this.w && p.y < this.h && p.x >= 0 && p.y >= 0;
	}
}

/**
 * Region — rectangular area [x,y]–[x+w,y+h] (Region.h:143–231). The C++
 * reference members x/y/w/h alias origin/size; here they are accessors.
 */
export class Region {
	constructor(x = 0, y = 0, w = 0, h = 0) {
		if (x instanceof Point) {
			// Region(const Point&, const Size&) (Region.cpp:104–108)
			this.origin = new Point(x.x, x.y);
			this.size = new Size(y.w, y.h);
		} else if (x instanceof Region) {
			// copy ctor (Region.cpp:110–112)
			this.origin = new Point(x.origin.x, x.origin.y);
			this.size = new Size(x.size.w, x.size.h);
		} else {
			this.origin = new Point(x, y);
			this.size = new Size(w, h);
		}
	}

	get x() {
		return this.origin.x;
	}
	set x(v) {
		this.origin.x = v;
	}
	get y() {
		return this.origin.y;
	}
	set y(v) {
		this.origin.y = v;
	}
	get w() {
		return this.size.w;
	}
	set w(v) {
		this.size.w = v;
	}
	get h() {
		return this.size.h;
	}
	set h(v) {
		this.size.h = v;
	}

	equals(r) {
		return this.x === r.x && this.y === r.y && this.w === r.w && this.h === r.h;
	}

	notEquals(r) {
		return !this.equals(r);
	}

	/** PointInside (Region.cpp:130–139) — half-open on the max edges. */
	pointInside(p) {
		if (p.x < this.x || p.x >= this.x + this.w) return false;
		if (p.y < this.y || p.y >= this.y + this.h) return false;
		return true;
	}

	/** RectInside (Region.cpp:141–150). */
	rectInside(r) {
		if (r.x < this.x || r.y < this.y) return false;
		if (r.x + r.w > this.x + this.w || r.y + r.h > this.y + this.h) return false;
		return true;
	}

	/** IntersectsRegion (Region.cpp:152–167) — edge-touching does NOT intersect. */
	intersectsRegion(r) {
		if (this.x >= r.x + r.w) return false;
		if (this.x + this.w <= r.x) return false;
		if (this.y >= r.y + r.h) return false;
		if (this.y + this.h <= r.y) return false;
		return true;
	}

	/** Intersect (Region.cpp:169–177) — may return a negative-size region. */
	intersect(r) {
		const ix1 = Math.max(this.x, r.x);
		const ix2 = Math.min(this.x + this.w, r.x + r.w);
		const iy1 = Math.max(this.y, r.y);
		const iy2 = Math.min(this.y + this.h, r.y + r.h);
		return new Region(ix1, iy1, ix2 - ix1, iy2 - iy1);
	}

	/** Center (Region.h:176) — int division on w/h. */
	center() {
		return new Point(this.x + (Math.trunc(this.w / 2) | 0), this.y + (Math.trunc(this.h / 2) | 0));
	}

	/** Maximum (Region.h:177–177) */
	maximum() {
		return new Point(this.x + this.w, this.y + this.h);
	}

	/**
	 * Intercept (Region.cpp:179–212) — intersection of the rect border with
	 * the infinite line Center→p. Float slope, int truncation on the hit
	 * coordinate; the terminal assert (p == mid || PointInside(p)) is a
	 * debug-only check upstream — release semantics return p unchanged.
	 */
	intercept(p) {
		const mid = this.center();
		const min = this.origin;
		const max = this.maximum();

		if (p.x === mid.x) return new Point(p.x, p.y < min.y ? min.y : max.y); // vert line
		if (p.y === mid.y) return new Point(p.x < min.x ? min.x : max.x, p.y); // horiz line

		// Region.cpp:188–206 converts to int after float_t arithmetic.
		// Round each operation explicitly so compiler-specific fusion cannot change hits.
		const f = Math.fround;
		const m = f(f(mid.y - p.y) / f(mid.x - p.x));

		if (p.x <= mid.x) {
			const newY = Math.trunc(f(f(m * f(min.x - p.x)) + f(p.y)));
			if (min.y <= newY && newY <= max.y) return new Point(min.x, newY);
		}
		if (p.x >= mid.x) {
			const newY = Math.trunc(f(f(m * f(max.x - p.x)) + f(p.y)));
			if (min.y <= newY && newY <= max.y) return new Point(max.x, newY);
		}
		if (p.y <= mid.y) {
			const newX = Math.trunc(f(f(f(min.y - p.y) / m) + f(p.x)));
			if (min.x <= newX && newX <= max.x) return new Point(newX, min.y);
		}
		if (p.y >= mid.y) {
			const newX = Math.trunc(f(f(f(max.y - p.y) / m) + f(p.x)));
			if (min.x <= newX && newX <= max.x) return new Point(newX, max.y);
		}
		return p;
	}

	/** ExpandToPoint (Region.cpp:214–229). */
	expandToPoint(p) {
		if (p.x < this.x) {
			this.w += this.x - p.x;
			this.x = p.x;
		} else if (p.x > this.x + this.w) {
			this.w = p.x - this.x;
		}
		if (p.y < this.y) {
			this.h += this.y - p.y;
			this.y = p.y;
		} else if (p.y > this.y + this.h) {
			this.h = p.y - this.y;
		}
	}

	/** ExpandToRegion (Region.cpp:231–237) — the four corners, in order. */
	expandToRegion(r) {
		this.expandToPoint(r.origin);
		this.expandToPoint(r.origin.add(new Point(r.w, 0)));
		this.expandToPoint(r.maximum());
		this.expandToPoint(r.maximum().sub(new Point(r.w, 0)));
	}

	/** ExpandAllSides (Region.cpp:239–245). */
	expandAllSides(amt) {
		this.x -= amt;
		this.w += amt * 2;
		this.y -= amt;
		this.h += amt * 2;
	}

	/** Scale (Region.cpp:247–255) — int division, re-centered. */
	scale(percent) {
		const newW = Math.trunc((this.w * percent) / 100) | 0;
		const newH = Math.trunc((this.h * percent) / 100) | 0;
		this.x += Math.trunc((this.w - newW) / 2) | 0;
		this.y += Math.trunc((this.h - newH) / 2) | 0;
		this.w = newW;
		this.h = newH;
	}

	/** Unscale (Region.cpp:258–266) — inverse, int division. */
	unscale(percent) {
		const newW = Math.trunc((this.w * 100) / percent) | 0;
		const newH = Math.trunc((this.h * 100) / percent) | 0;
		this.x += Math.trunc((this.w - newW) / 2) | 0;
		this.y += Math.trunc((this.h - newH) / 2) | 0;
		this.w = newW;
		this.h = newH;
	}

	/**
	 * RegionEnclosingRegions (Region.h:187–214) — both overloads: two regions,
	 * or an iterable of regions (empty → default Region).
	 */
	static regionEnclosingRegions(r1, r2) {
		if (r2 === undefined && typeof r1[Symbol.iterator] === "function") {
			let bounds = null;
			for (const r of r1) {
				bounds = bounds === null ? new Region(r) : Region.regionEnclosingRegions(bounds, r);
			}
			return bounds ?? new Region();
		}
		const minX = Math.min(r1.x, r2.x);
		const minY = Math.min(r1.y, r2.y);
		const maxX = Math.max(r1.x + r1.w, r2.x + r2.w);
		const maxY = Math.max(r1.y + r1.h, r2.y + r2.h);
		return Region.regionFromPoints(new Point(minX, minY), new Point(maxX, maxY));
	}

	/** RegionFromPoints (Region.h:215–227) — order-independent corners. */
	static regionFromPoints(p1, p2) {
		const dx = p2.x - p1.x;
		const dy = p2.y - p1.y;
		const x = dx < 0 ? p2.x : p1.x;
		const y = dy < 0 ? p2.y : p1.y;
		return new Region(x, y, dx < 0 ? -dx : dx, dy < 0 ? -dy : dy);
	}
}
