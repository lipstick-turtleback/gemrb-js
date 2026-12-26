// `?frame=WIDTHxHEIGHT`: the size the game lays its picture out at.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { gameFrame } from "../src/windows.js";

test("a frame of 1024x768 or more is taken, anything else keeps the usual one", () => {
	const usual = { w: 1366, h: 768 };
	assert.deepEqual(gameFrame(null), usual);
	assert.deepEqual(gameFrame("1024x768"), { w: 1024, h: 768 });
	for (const wrong of ["800x600", "1024", "1024x768x2", "widexhigh"])
		assert.deepEqual(gameFrame(wrong), usual, wrong);
});
