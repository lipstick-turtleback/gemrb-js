// SPDX-License-Identifier: GPL-2.0-or-later
// Orientation law — the one place the 16-direction compass is defined.
//
// GemRB's `orient_t` (core/Orientation.h:16–45) is the storage convention for
// every orientation byte the data files carry: ARE actor `orientation`
// dwords, CRE facing bytes, BCS Face action int0, and BAM cycle sectors
// (CharAnimations.cpp:1281 indexes `one_file[stance] * 16 + Orient` directly,
// so BAM sector 0 = S and the left half 9..15 mirrors the right via
// ReduceToHalf, Orientation.h:69–74). The enum runs S=0 clockwise through the
// WEST half: S=0, W=4, N=8, E=12. This module keeps the sim on that exact
// convention, so ARE seeds pass through raw and the renderer's BAM sector
// fold (apps/web/sprites.js foldOrientation) matches without translation.
//
// Historic bug this module fixes: the sim's early atan2 helpers quantized
// 0=north clockwise — exactly the enum's ReflectOrientation (orient ^ 8,
// Orientation.h:76–79, "reflects over the center") of the true value, so any
// actor turned by script/spell/attack appeared with its back to the target.

/** 16-point compass — Orientation.h:16–45: S=0, W=4, N=8, E=12 clockwise. */
export const ORIENT = Object.freeze({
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
});

export const MAX_ORIENT = 16;

/** Orientation.h:63–67 ClampToOrientation — `i & 15`. */
export function clampOrientation(i) {
	return ((i % MAX_ORIENT) + MAX_ORIENT) % MAX_ORIENT;
}

/**
 * Movable::SetOrientation(from, to) → GetOrient (Orientation.h:99–109),
 * ported verbatim: the y-axis is negated ("reverse Y to match our game
 * coordinate system" — world y grows southward on screen), the atan2 angle
 * gets half a segment (+π/16) added, is wrapped into [0, 2π), and counts
 * counter-clockwise segments back from E (E − segment ⇒ the clockwise enum).
 * The vertical special case (`!deltaX`) returns S when looking down, N up.
 * @param {number} fromX @param {number} fromY @param {number} toX @param {number} toY
 * @returns {number} 0–15 GemRB orient_t
 */
export function getOrient(fromX, fromY, toX, toY) {
	const deltaX = toX - fromX;
	const deltaY = toY - fromY;
	if (!deltaX) return deltaY >= 0 ? ORIENT.S : ORIENT.N;
	// reverse Y to match the game coordinate system (y grows south)
	const angle = Math.atan2(-deltaY, deltaX); // (-π, π], counter-clockwise
	const M_PI_8 = Math.PI / 8;
	const segment = (angle + M_PI_8 / 2 + 2 * Math.PI) % (2 * Math.PI);
	return clampOrientation(ORIENT.E - Math.floor(segment / M_PI_8));
}
