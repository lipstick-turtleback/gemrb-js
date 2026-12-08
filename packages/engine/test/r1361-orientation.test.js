// r1361 — pin the Orientation.h inline laws (Orientation.h:16–45 enum, :99–113 GetOrient,
// :122–141 OrientedOffset, :143–153 GetNextFace/GetPrevFace) that the manifest listed as
// ported-unverified. GetOrient: zero deltaX folds to S/N by deltaY sign; otherwise the
// angle segment (16 sectors of PI/8 starting half a sector in) maps through
// PrevOrientation(E, segment).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	getMathyOrientation,
	getNextFace,
	getOrient,
	nextOrientation,
	Orient,
	orientedOffset,
	prevOrientation,
} from "../src/core/Orientation.js";
import { Point } from "../src/core/Region.js";

const O = (dx, dy) => getOrient(new Point(0, 0), new Point(dx, dy));

test("r1361 GetOrient: cardinal and diagonal facings (Orientation.h:99–113)", () => {
	// zero deltaX folds by deltaY sign (:103)
	assert.equal(O(0, 1), Orient.S);
	assert.equal(O(0, -1), Orient.N);
	assert.equal(O(0, 0), Orient.S);
	// axis directions: angle 0 (east) lands in segment 0 -> E; west -> W; etc.
	assert.equal(O(1, 0), Orient.E);
	assert.equal(O(-1, 0), Orient.W);
	assert.equal(O(1, 1), Orient.SE, "screen down-right = SE (y reversed, :105–106)");
	assert.equal(O(-1, -1), Orient.NW);
	assert.equal(O(1, -1), Orient.NE);
	assert.equal(O(-1, 1), Orient.SW);
	// sector boundaries: SE spans tan in (tan(3pi/16), tan(5pi/16)) = (0.667, 1.5) of dy/dx
	assert.equal(O(8, 3), Orient.ESE, "3/8 = 0.375 < 0.667 -> ESE, not SE");
	assert.equal(O(2, 1), Orient.ESE, "0.5 < 0.667");
	assert.equal(O(3, 8), Orient.SSE, "8/3 = 2.67 > 1.5 -> SSE");
	assert.equal(O(1, 2), Orient.SSE, "2.0 in (1.5, 2.414)");
});

test("r1361 orientation stepping wraps at 16 (Orientation.h:34–45)", () => {
	assert.equal(nextOrientation(Orient.SSE), Orient.S);
	assert.equal(prevOrientation(Orient.S), Orient.SSE);
	// ClampToOrientation is `i & 15` (Orientation.h:63–66): 17 & 15 = 1
	assert.equal(nextOrientation(Orient.INVALID), Orient.SSW, "16+1 wraps to 1");
	assert.equal(prevOrientation(Orient.S, 17), Orient.SSE, "0-17 & 15 = 15");
});

test("r1361 OrientedOffset and face stepping (Orientation.h:122–153)", () => {
	assert.deepEqual(orientedOffset(Orient.E, 10), new Point(10, 0));
	assert.deepEqual(orientedOffset(Orient.N, 10), new Point(0, -10));
	assert.deepEqual(orientedOffset(Orient.SW, 10), new Point(-10, 10));
	assert.deepEqual(orientedOffset(Orient.NE, 5), new Point(5, -5));
	// GetNextFace turns one step toward the target (:137–147); GetMathyOrientation (:157–160)
	assert.equal(getNextFace(Orient.S, Orient.W), Orient.SSW);
	assert.equal(getNextFace(Orient.S, Orient.E), Orient.SSE, "short way round is clockwise here");
	assert.equal(getNextFace(Orient.E, Orient.E), Orient.E, "already facing: no turn");
	// GetMathyOrientation(face) = PrevOrientation(E, face) = (12 - face) & 15
	assert.equal(getMathyOrientation(Orient.E), Orient.S, "E(12) maps to mathy 0 = S");
	assert.equal(getMathyOrientation(Orient.S), Orient.E, "S(0) maps to mathy 12 = E");
});
