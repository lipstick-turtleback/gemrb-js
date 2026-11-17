// Synthetic pin for CharAnimations::GetZOrder (CharAnimations.cpp:1389–1404): the
// equipment part draw order per orientation (mirror16 / 8 / two-piece tables).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AnimCode, CharAnimations } from "../src/core/CharAnimations.js";

const zorder = (type, orient) =>
	CharAnimations.prototype.getZOrder.call({ getAnimType: () => type }, orient);

test("GetZOrder: CODE_MIRROR uses the 16-entry table", () => {
	assert.deepEqual(zorder(AnimCode.CODE_MIRROR, 0), [0, 3, 2, 1]);
	assert.deepEqual(zorder(AnimCode.CODE_MIRROR, 4), [1, 0, 3, 2]);
	assert.deepEqual(zorder(AnimCode.CODE_MIRROR, 13), [0, 3, 1, 2]);
	assert.deepEqual(zorder(AnimCode.CODE_MIRROR, 15), [0, 3, 2, 1]);
});

test("GetZOrder: TWENTYTWO folds orientation /2 into the 8-entry table", () => {
	assert.deepEqual(zorder(AnimCode.TWENTYTWO, 0), [0, 3, 2, 1]);
	assert.deepEqual(zorder(AnimCode.TWENTYTWO, 3), [0, 3, 1, 2]);
	assert.deepEqual(zorder(AnimCode.TWENTYTWO, 6), [1, 2, 0, 3]);
	assert.deepEqual(zorder(AnimCode.TWENTYTWO, 15), [2, 0, 3, 1]);
});

test("GetZOrder: TWO_PIECE fixed order, FOUR_FILES/default null", () => {
	assert.deepEqual(zorder(AnimCode.TWO_PIECE, 5), [1, 0]);
	assert.equal(zorder(AnimCode.FOUR_FILES, 0), null);
	assert.equal(zorder(99, 0), null);
});
