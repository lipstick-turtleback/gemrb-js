// SPDX-License-Identifier: GPL-2.0-or-later
// r1613 — GameControl::ApplyKeyScrolling pinned (GameControl.cpp:2506–2523,
// ported but untested): vpVector resets to (0,0); the held arrow-key flags set
// x from LEFT/RIGHT (else-if, LEFT wins) and y from UP/DOWN (UP wins), scaled by
// the "Keyboard Scroll Speed" dictionary value (default 64).

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { GameControl, SK } from "../src/core/GUI/GameControl.js";

const mk = (dict = {}) =>
	new GameControl(new Region(0, 0, 200, 100), {
		getDictionary: (key, dflt) => dict[key] ?? dflt,
	});

test("r1613 ApplyKeyScrolling: no keys → zero vector; single keys set one axis (GameControl.cpp:2506–2523)", () => {
	const gc = mk();
	gc.applyKeyScrolling();
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [0, 0]);
	gc.scrollKeysActive = SK.LEFT;
	gc.applyKeyScrolling();
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [-64, 0]);
	gc.scrollKeysActive = SK.DOWN;
	gc.applyKeyScrolling();
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [0, 64]);
});

test("r1613 ApplyKeyScrolling: opposing keys are else-if (LEFT beats RIGHT, UP beats DOWN); diagonal combines", () => {
	const gc = mk({ "Keyboard Scroll Speed": 32 });
	gc.scrollKeysActive = SK.LEFT | SK.RIGHT | SK.UP | SK.DOWN;
	gc.applyKeyScrolling();
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [-32, -32], "LEFT wins x, UP wins y");
	gc.scrollKeysActive = SK.RIGHT | SK.DOWN;
	gc.applyKeyScrolling();
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [32, 32]);
});

test("r1613 ApplyKeyScrolling: dictionary speed scales the vector, default 64", () => {
	const gc = mk({ "Keyboard Scroll Speed": 100 });
	gc.scrollKeysActive = SK.RIGHT | SK.UP;
	gc.applyKeyScrolling();
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [100, -100]);
	const gc2 = mk(); // no dictionary entry → default 64
	gc2.scrollKeysActive = SK.LEFT;
	gc2.applyKeyScrolling();
	assert.equal(gc2.vpVector.x, -64);
});

/** Hold RIGHT for `ms` of real time at `fps` frames a second; answers how far the view went. */
function hold(fps, ms, speed = 20) {
	let now = 1000;
	const gc = new GameControl(new Region(0, 0, 200, 100), {
		getDictionary: () => speed,
		getMilliseconds: () => now,
	});
	const steps = [];
	gc.updateCursor = () => {};
	gc.isReceivingEvents = () => true;
	gc.currentArea = () => null;
	gc.moveViewportTo = (p) => {
		steps.push(p.x - gc.viewport.x);
		gc.viewport.x = p.x;
		return true;
	};
	const frames = Math.round((ms * fps) / 1000);
	const press = () => {
		gc.scrollKeysActive = SK.RIGHT;
		gc.applyKeyScrolling();
	};
	press();
	for (let i = 0; i < frames; i++) {
		gc.willDraw();
		now += 1000 / fps;
	}
	return {
		gc,
		steps,
		press,
		distance: gc.viewport.x,
		advance: (by) => {
			now += by;
		},
	};
}

test("KEYSCROLL-3: the arrow keys scroll by real time, whatever the frame rate", () => {
	const at60 = hold(60, 2000).distance;
	// 0.8 s from a quarter to full speed (1200 px a second) is 600, then 1.2 s at full speed 1440
	assert.ok(Math.abs(at60 - 2040) < 20, `${at60}`);
	for (const fps of [20, 30, 144]) {
		const { distance } = hold(fps, 2000);
		// the last frame's way may not be drawn yet
		assert.ok(
			Math.abs(distance - at60) < 1200 / fps + 10,
			`${fps} fps: ${distance}, 60 fps: ${at60}`,
		);
	}
	// a slow setting moves less than a pixel a frame at first, and none of it is lost
	assert.ok(Math.abs(hold(144, 2000, 5).distance - at60 / 4) < 15);
});

test("KEYSCROLL-3: a held key speeds up, a new press starts slowly, a hung frame does not leap", () => {
	const run = hold(60, 2000);
	assert.equal(run.steps[0], 5, "a quarter of the 20 pixels");
	assert.ok(Math.abs(run.steps.at(-1) - 20) <= 1, "full speed");
	const before = run.gc.viewport.x;
	run.advance(5000);
	run.gc.willDraw();
	assert.ok(run.gc.viewport.x - before <= 121, "at most a tenth of a second's way");
	run.gc.scrollKeysActive = 0;
	run.gc.applyKeyScrolling();
	run.press();
	run.gc.willDraw();
	assert.equal(run.steps.at(-1), 5, "slow again");
});
