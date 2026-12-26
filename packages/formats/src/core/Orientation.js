// GemRB port metadata (generated)
// Upstream: core/Orientation.h
// Purpose: Orientation declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Orientation.h (round 322, wave 2).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The 16-orientation compass (S=0 clockwise) + the orientation helpers.
// GetOrient uses AngleFromPoints (the pseudoAtan2 approximation by default)
// with Y reversed for the game coordinate system.

import { angleFromPoints } from "./Geometry.js";
import { Point } from "./Region.js";
import { RAND } from "./RNG.js";

/** orient_t (Orientation.h:16–50). */
export const Orient = Object.freeze({
	S: 0,
	SSW: 1,
	SW: 2,
	WSW: 3,
	W: 4,
	WNW: 5,
	NW: 6,
	NNW: 7,
	N: 8,
	NNE: 9,
	NE: 10,
	ENE: 11,
	E: 12,
	ESE: 13,
	SE: 14,
	SSE: 15,
	INVALID: 16,
	MAX: 16,
});
export const MAX_ORIENT = 0x10;

export const SixteenToNine = [0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1];
export const SixteenToFive = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 3, 3, 2, 2, 1, 1];
/** SixteenToFive2 (Projectile.cpp:32) — projectile 5-face orientation fold. */
export const SixteenToFive2 = [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1];

export function randomOrientation() {
	return RAND(0, MAX_ORIENT - 1);
}
export function clampToOrientation(i) {
	return i & (MAX_ORIENT - 1);
}
export function reduceToHalf(orient) {
	return clampToOrientation(orient & ~1);
}
export function reflectOrientation(orient) {
	return orient ^ 8;
}
export function flipOrientation(orient) {
	return 16 - orient;
}
export function nextOrientation(orient, step = 1) {
	return clampToOrientation(orient + step);
}
export function prevOrientation(orient, step = 1) {
	return clampToOrientation(orient - step);
}

/** GetOrient (Orientation.h:99–112) — facing from→to.
 *
 * Upstream's locals are `float_t` (C `<math.h>`: single precision, since
 * FLT_EVAL_METHOD is 0 on every host we target) and the wrapping uses
 * `std::fmod`, so a near-degenerate segment can land in the neighbouring
 * segment's last digits. The port rounds every step through Math.fround at the
 * same points; JS `%` shares std::fmod's sign rule (the remainder takes the
 * dividend's sign), so the wrap stays a plain `%`.
 */
export function getOrient(from, to) {
	const f = Math.fround;
	const deltaX = Math.trunc(to.x - from.x);
	const deltaY = Math.trunc(to.y - from.y);
	if (!deltaX) return deltaY >= 0 ? Orient.S : Orient.N;
	// reverse Y to match the game coordinate system
	const angle = f(angleFromPoints(-deltaY, deltaX));
	const M_PI_8 = f(Math.PI / 8);
	const segment = f(f(angle + f(M_PI_8 / 2) + 2 * Math.PI) % f(2.0 * Math.PI));
	return prevOrientation(Orient.E, Math.trunc(f(segment / M_PI_8)));
}

/** OrientedOffset (Orientation.h:114–134). */
export function orientedOffset(face, offset) {
	let x;
	let y;
	if (face >= Orient.WNW && face <= Orient.ENE) y = -1;
	else if (face === Orient.W || face === Orient.E) y = 0;
	else y = 1;
	if (face >= Orient.SSW && face <= Orient.NNW) x = -1;
	else if (face === Orient.S || face === Orient.N) x = 0;
	else x = 1;
	return new Point(x * offset, y * offset);
}

/** GetNextFace (Orientation.h:136–147) — slow turning one step toward next. */
export function getNextFace(old, next) {
	let o = old;
	if (o !== next) {
		if (clampToOrientation(next - o) <= MAX_ORIENT / 2) o = nextOrientation(o);
		else o = prevOrientation(o);
	}
	return o;
}

/** GetMathyOrientation (Orientation.h:151–154). */
export function getMathyOrientation(face) {
	return prevOrientation(Orient.E, face);
}
