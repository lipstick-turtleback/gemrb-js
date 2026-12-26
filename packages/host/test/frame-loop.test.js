// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createFrameLoop, FAULT_LIMIT } from "../src/frame-loop.js";

function looping({ draw = () => {}, hz = 60 } = {}) {
	const waiting = [];
	const drawn = [];
	const failures = [];
	let now = 1000;
	const loop = createFrameLoop({
		maxFps: 60,
		draw(at) {
			drawn.push(at);
			draw(at);
		},
		failed: (error, inARow, stopped) => failures.push([error.message, inARow, stopped]),
		request: (callback) => waiting.push(callback),
	});
	return {
		loop,
		waiting,
		drawn,
		failures,
		show(pictures) {
			for (let i = 0; i < pictures; i++) {
				now += 1000 / hz;
				for (const callback of waiting.splice(0)) callback(now);
			}
		},
	};
}

test("a fast display does not make the game work more", () => {
	for (const [hz, most] of [
		[60, 60],
		[120, 60],
		[144, 72], // every second picture: 72 are closer to 60 than 48
		[30, 30],
	]) {
		const { loop, drawn, show } = looping({ hz });
		loop.start();
		show(hz);
		assert.ok(drawn.length <= most && drawn.length > most / 2, `${hz} Hz: ${drawn.length}`);
	}
});

test("starting twice makes one loop, and a stopped one asks for nothing more", () => {
	const { loop, waiting, drawn, show } = looping();
	loop.start();
	loop.start();
	assert.equal(waiting.length, 1);
	show(3);
	loop.stop();
	show(3);
	assert.equal(drawn.length, 3);
	assert.equal(waiting.length, 0);
	loop.start();
	show(1);
	assert.equal(drawn.length, 4);
});

test("a paused loop draws only the steps it is asked for", () => {
	const { loop, drawn, show } = looping();
	loop.start();
	loop.pause();
	show(5);
	assert.equal(drawn.length, 0);
	loop.step(2);
	show(5);
	assert.equal(drawn.length, 2);
	loop.start();
	show(1);
	assert.equal(drawn.length, 3);
});

test("a frame that fails is reported once and the next one comes (UE-HOST-1)", () => {
	let broken = true;
	const { loop, drawn, failures, show } = looping({
		draw() {
			if (broken) throw new Error("bad frame");
		},
	});
	loop.start();
	show(3);
	assert.deepEqual(failures, [["bad frame", 1, false]]);
	broken = false;
	show(1);
	broken = true;
	show(1);
	assert.equal(failures.length, 2, "a new failure is news");
	assert.equal(drawn.length, 5);
});

test("a loop that only fails stops by itself", () => {
	const { loop, drawn, failures, waiting, show } = looping({
		draw() {
			throw new Error("always");
		},
	});
	loop.start();
	show(FAULT_LIMIT + 50);
	assert.equal(drawn.length, FAULT_LIMIT);
	assert.deepEqual(failures.at(-1), ["always", FAULT_LIMIT, true]);
	assert.equal(waiting.length, 0);
});
