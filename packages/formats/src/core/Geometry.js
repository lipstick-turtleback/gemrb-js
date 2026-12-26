// GemRB port metadata (generated)
// Upstream: core/Geometry.cpp core/Geometry.h
// Purpose: Geometry implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Geometry.h + core/Geometry.cpp (round 308, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Conventions: upstream names kept; C++ `float_t` is 32-bit float — the
// pseudoAtan2 approximation reinterprets float bits, so the port runs the
// arithmetic through Math.fround at the same points and uses a shared
// Float32/Uint32 view for the bit casts (Geometry.cpp:16–37). Integer
// divisions/truncations use Math.trunc (C++ int casts truncate toward zero).

import { Point, Region } from "./Region.js";

const F32 = new Float32Array(1);
const U32 = new Uint32Array(F32.buffer);
const f = Math.fround;
const bitsOf = (v) => {
	F32[0] = v;
	return U32[0];
};
const floatOf = (b) => {
	U32[0] = b;
	return F32[0];
};
const PI_2 = f(Math.PI / 2); // M_PI_2 as float

/**
 * pseudoAtan2 (Geometry.cpp:16–37) — rcor's rational approximation of
 * atan2(y, x), maximum error 0.1620 degrees. QUIRK kept: this is the DEFAULT
 * angle source (AngleFromPoints exact=false), so orientation math upstream
 * rides the approximation, not Math.atan2. Float32 bit ops translated 1:1.
 */
function pseudoAtan2(y, x) {
	const b = f(0.596227);
	if (x === 0 && y === 0) return -PI_2;

	// Extract the sign bits (uint32 reinterpretation of the floats)
	const xS = 0x80000000 & bitsOf(x);
	const yS = 0x80000000 & bitsOf(y);

	// Quadrant offset: ((~xS & yS) >> 29) | (xS >> 30), unsigned shifts
	const q = (((~xS & yS) >>> 29) | (xS >>> 30)) >>> 0;

	// Arctangent in the first quadrant, float32 at each step
	const bxy = f(Math.abs(f(f(b * x) * y)));
	const num = f(bxy + f(y * y));
	const atan1q = f(num / f(f(f(x * x) + bxy) + num));

	// Translate to the proper quadrant (sign-bit OR into the float bits)
	const uatan2q = ((xS ^ yS) | bitsOf(atan1q)) >>> 0;
	return f(f(q + floatOf(uatan2q)) * PI_2);
}

/** AngleFromPoints(float y, float x) (Geometry.cpp:39–42). */
export function angleFromPoints(y, x, exact = false) {
	if (y instanceof Point) {
		// AngleFromPoints(p1, p2, exact=false) (Geometry.cpp:44–58)
		const p1 = y;
		const p2 = x;
		const xdiff = p1.x - p2.x;
		const ydiff = p1.y - p2.y;
		if (xdiff === 0 && ydiff === 0) return -PI_2;
		return exact ? f(Math.atan2(ydiff, xdiff)) : pseudoAtan2(ydiff, xdiff);
	}
	return pseudoAtan2(y, x);
}

/** RotatePoint (Geometry.cpp:60–66) — float trig, int truncation. */
export function rotatePoint(p, angle) {
	const c = f(Math.cos(angle));
	const s = f(Math.sin(angle));
	const newx = Math.trunc(f(f(p.x * c) - f(p.y * s))) | 0;
	const newy = Math.trunc(f(f(p.x * s) + f(p.y * c))) | 0;
	return new Point(newx, newy);
}

/**
 * Distance (Geometry.h:22–37) — sqrt(x²+y²), deliberately NOT hypot (the
 * upstream comment: exact-integer range at IE map scales, single instruction).
 * Returns the truncated unsigned result.
 */
export function distance(p, q) {
	const x = p.x - q.x;
	const y = p.y - q.y;
	return Math.trunc(Math.sqrt(x * x + y * y));
}

/** SquaredDistance (Geometry.cpp:68–74). */
export function squaredDistance(p, q) {
	const x = p.x - q.x;
	const y = p.y - q.y;
	return (x * x + y * y) >>> 0;
}

/** area2 (Geometry.cpp:76–81) — twice the signed triangle area. */
export function area2(a, b, c) {
	return (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
}

/** left (Geometry.cpp:83–87) — c is to the left of a-b. */
export function left(a, b, c) {
	return area2(a, b, c) > 0;
}

/** collinear (Geometry.cpp:89–93). */
export function collinear(a, b, c) {
	return area2(a, b, c) === 0;
}

/**
 * intersectSegments (Geometry.cpp:95–117) — false when an endpoint lies on
 * the other segment or the lines are parallel; the hit point is truncated
 * toward zero (the upstream comment says "rounded down" but the int cast
 * truncates — quirk kept). Returns {x, y} or null (the C++ out-param).
 */
export function intersectSegments(a, b, c, d) {
	if (collinear(a, b, c) || collinear(a, b, d) || collinear(c, d, a) || collinear(c, d, b)) {
		return null;
	}
	if (!(left(a, b, c) !== left(a, b, d) && left(c, d, a) !== left(c, d, b))) {
		return null;
	}
	const A1 = area2(c, d, a);
	const A2 = area2(d, c, b);
	return new Point(
		Math.trunc((b.x * A1 + a.x * A2) / (A1 + A2)) | 0,
		Math.trunc((b.y * A1 + a.y * A2) / (A1 + A2)) | 0,
	);
}

/**
 * intersectSegmentScanline (Geometry.cpp:119–130) — segment × horizontal
 * scanline; returns the x hit or null. Int division truncates toward zero.
 */
export function intersectSegmentScanline(a, b, y) {
	const y1 = a.y - y;
	const y2 = b.y - y;
	if (y1 * y2 > 0) return null;
	if (y1 === 0 && y2 === 0) return null;
	return a.x + (Math.trunc(((b.x - a.x) * y1) / (y1 - y2)) | 0);
}

/**
 * PlotCircle (Geometry.cpp:132–194) — 2nd-order Bresenham, points emitted in
 * octant order under the octants bitmask (bit0 → (y,x), bit1 → (−y,x), …).
 */
export function plotCircle(origin, r, octants = 0xff) {
	const points = [];
	const genOctants = (x, y) => {
		if (octants & (1 << 0)) points.push(origin.add(new Point(y, x)));
		if (octants & (1 << 1)) points.push(origin.add(new Point(-y, x)));
		if (octants & (1 << 2)) points.push(origin.add(new Point(x, y)));
		if (octants & (1 << 3)) points.push(origin.add(new Point(-x, y)));
		if (octants & (1 << 4)) points.push(origin.add(new Point(x, -y)));
		if (octants & (1 << 5)) points.push(origin.add(new Point(-x, -y)));
		if (octants & (1 << 6)) points.push(origin.add(new Point(y, -x)));
		if (octants & (1 << 7)) points.push(origin.add(new Point(-y, -x)));
	};

	let x = 0;
	let y = r;
	let fm = 1 - r;
	let de = 3; // east vector
	let dse = -2 * r + 5; // SE vector

	genOctants(x, y); // middle row first
	while (x < y) {
		if (fm <= 0) {
			fm += de;
		} else {
			fm += dse;
			dse += 2;
			--y;
		}
		de += 2;
		dse += 2;
		++x;
		genOctants(x, y);
	}
	return points;
}

/**
 * PlotEllipse (Geometry.cpp:196–251) — the fast integer ellipse inside a
 * Region; square regions delegate to PlotCircle(r = w/2 − 1). Flat ellipses
 * get the tip-finishing tail loop. Point order is the upstream quadrant
 * order (I, II, III, IV per step).
 */
export function plotEllipse(rect) {
	if (rect.size.isInvalid()) return [];
	if (rect.w === rect.h) {
		return plotCircle(rect.center(), Math.trunc(rect.w / 2) - 1);
	}

	const p1 = new Point(rect.origin.x, rect.origin.y);
	const p2 = rect.maximum().sub(new Point(1, 1)); // contain inside the rect

	let a = p2.x - p1.x;
	const b = p2.y - p1.y;
	let b1 = b & 1; // values of diameter
	let dx = 4 * (1 - a) * b * b;
	let dy = 4 * (b1 + 1) * a * a; // error increment
	let err = dx + dy + b1 * a * a;

	p1.y += Math.trunc((b + 1) / 2);
	p2.y = p1.y - b1; // starting pixel
	a = 8 * a * a; // Geometry.cpp:225 `a *= 8 * a` (8a²), written lint-clean
	b1 = 8 * b * b;

	const points = [];
	do {
		points.push(new Point(p2.x, p1.y)); // I. quadrant
		points.push(new Point(p1.x, p1.y)); // II. quadrant
		points.push(new Point(p1.x, p2.y)); // III. quadrant
		points.push(new Point(p2.x, p2.y)); // IV. quadrant

		const e2 = 2 * err;
		if (e2 <= dy) {
			++p1.y;
			--p2.y;
			dy += a;
			err += dy;
		}
		if (e2 >= dx || 2 * err > dy) {
			++p1.x;
			--p2.x;
			dx += b1;
			err += dx;
		}
	} while (p1.x <= p2.x);

	while (p1.y - p2.y < b) {
		// too-early stop of flat ellipses a=1 → finish the tips
		points.push(new Point(p1.x - 1, p1.y));
		points.push(new Point(p2.x + 1, p1.y++));
		points.push(new Point(p1.x - 1, p2.y));
		points.push(new Point(p2.x + 1, p2.y--));
	}
	return points;
}

export { Point, Region };
