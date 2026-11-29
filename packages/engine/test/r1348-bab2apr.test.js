// r1348 pins: BAB2APR's division is C++ int division (trunc toward zero,
// Actor.cpp:6800), not Math.floor — with BAB 0 and decrement > 1 upstream yields
// APR 1 (stored doubled as 2), while Math.floor wrongly yielded 0.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../src/core/Scriptable/Actor.js";

function bareActor() {
	const a = Object.create(Actor.prototype);
	a.weaponInfo = [{ extHeader: null }, { extHeader: null }];
	a.hasSpellState = () => false;
	a.BaseAttackBonusDecrement = 0;
	return a;
}

test("r1348: BAB2APR truncates toward zero like C++ int division (Actor.cpp:6800)", () => {
	const a = bareActor();
	// BAB 0, decrement 5: (0-1)/5 == 0 in C++ (trunc), -1 with Math.floor
	assert.equal(a.bAB2APR(0, 5, false), 2, "BAB 0 → APR 1, stored doubled");
	// regular fighter curve: BAB 20, dec 5 → (19/5)+1 = 4 → clamped 4 → 8
	assert.equal(a.bAB2APR(20, 5, false), 8);
	// BAB 1 → APR 1 → 2
	assert.equal(a.bAB2APR(1, 5, false), 2);
	// BAB 6, dec 5 → (5/5)+1 = 2 → 4
	assert.equal(a.bAB2APR(6, 5, false), 4);
	// decrement 1: BAB 0 → (-1/1)+1 = 0 → 0 (same under floor and trunc)
	assert.equal(a.bAB2APR(0, 1, false), 0);
});
