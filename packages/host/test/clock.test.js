// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createGameClock } from "../src/clock.js";

test("the clock of a game stands still while the host is busy, and loses no time after that", () => {
	let real = 1000;
	const clock = createGameClock(() => real);
	real += 50;
	assert.equal(clock.now(), 1050);
	clock.stop();
	real += 300;
	clock.stop(); // each waiting frame says it again
	real += 300;
	assert.equal(clock.now(), 1050);
	clock.go();
	assert.equal(clock.now(), 1050, "no jump");
	clock.go();
	real += 20;
	assert.equal(clock.now(), 1070);
	clock.stop();
	real += 5;
	clock.go();
	assert.equal(clock.now(), 1070, "pauses add up");
});
