// Sprite facing law: the east half-circle mirrors the west art
// (CharAnimations.cpp:1064–1067 Orient > 8 → MirrorAnimation(MIRRORX); the cycle
// folds via SixteenToNine). Pins mirrorsBodyFacing + foldOrientation.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { AV_TYPE } from "@grb/engine";
import { foldOrientation, mirrorsBodyFacing } from "./sprites.js";

test("mirrorsBodyFacing: CODE_MIRROR mirrors only the east half (Orient > 8)", () => {
	const row = { animType: AV_TYPE.CODE_MIRROR };
	// compass: S=0 W=4 N=8 E=12 (Orientation.h)
	assert.equal(mirrorsBodyFacing(row, 4), false, "west: no mirror");
	assert.equal(mirrorsBodyFacing(row, 8), false, "north: no mirror");
	assert.equal(mirrorsBodyFacing(row, 12), true, "east: mirror");
	assert.equal(mirrorsBodyFacing(row, 15), true, "SSE: mirror");
	assert.equal(mirrorsBodyFacing(row, 0), false, "south: no mirror");
});

test("mirrorsBodyFacing: non-mirror families never flip", () => {
	assert.equal(mirrorsBodyFacing({ animType: AV_TYPE.ONE_FILE }, 12), false);
	assert.equal(mirrorsBodyFacing({ animType: AV_TYPE.LR }, 12), false);
	assert.equal(mirrorsBodyFacing(null, 12), false);
});

test("foldOrientation: 9-orientation family folds east back to west (SixteenToNine)", () => {
	// SixteenToNine = [0,1,2,3,4,5,6,7,8,7,6,5,4,3,2,1]
	assert.equal(foldOrientation(4, 9), 4, "west stays");
	assert.equal(foldOrientation(12, 9), 4, "east folds to west art");
	assert.equal(foldOrientation(15, 9), 1, "SSE folds to SSW");
	assert.equal(foldOrientation(8, 9), 8, "north stays");
});

test("foldOrientation: 16-orientation family keeps every facing", () => {
	assert.equal(foldOrientation(12, 16), 12);
	assert.equal(foldOrientation(15, 16), 15);
});
