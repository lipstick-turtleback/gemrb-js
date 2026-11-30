// SPDX-License-Identifier: GPL-2.0-or-later
// r1613 — GameControl::ApplyKeyScrolling pinned (GameControl.cpp:2506–2523,
// ported but untested): vpVector resets to (0,0); the held arrow-key flags set
// x from LEFT/RIGHT (else-if, LEFT wins) and y from UP/DOWN (UP wins), scaled by
// the "Keyboard Scroll Speed" dictionary value (default 64).

import assert from "node:assert/strict";
import test from "node:test";
import { GameControl, SK } from "../src/core/GUI/GameControl.js";
import { Region } from "../src/core/Region.js";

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
