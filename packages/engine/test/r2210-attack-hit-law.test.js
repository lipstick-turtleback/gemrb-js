// r2210 (R20-TEST-01): the attack hit comparison, pinned exactly.
//
// The ledger row said "no test pins the hit comparison": `r1340-combat-ee.test.js` and
// `boot-combat.test.js` both assert only "the target lost HP", so flipping `>` to `>=` in
// Actor.cpp:7573's `success = (roll + rollMod) > (ReverseToHit ? tohit : defense)` kept the
// suite green. The comparison now lives in one exported function (`resolveNonCriticalAttack`)
// and is pinned here at its boundaries — TIEHITS-1 (a THAC0 tie hits, as the manual says), the tie, the tie+1, the natural 1, the immobile
// autohit, and the ReverseToHit branch.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { resolveNonCriticalAttack } from "../src/core/Scriptable/Actor.js";

/** A hit roll that is not a critical and not a natural 1. */
const roll = (over = {}) => ({
	roll: 10,
	rollMod: 5,
	defense: 15,
	toHit: 15,
	reverseToHit: false,
	immobile: false,
	...over,
});

test("a roll that exactly ties the defense misses (strict >, Actor.cpp:7573)", () => {
	// 10 + 5 = 15 vs defense 15
	assert.equal(resolveNonCriticalAttack(roll()), false, "tie is a miss");
	assert.equal(resolveNonCriticalAttack(roll({ roll: 9 })), false, "one under is a miss");
	assert.equal(resolveNonCriticalAttack(roll({ roll: 11 })), true, "one over is a hit");
});

test("a natural 1 always misses, however large the bonus (Actor.cpp:7570)", () => {
	assert.equal(resolveNonCriticalAttack(roll({ roll: 1, rollMod: 50 })), false);
	// ... and a natural 2 with the same bonus hits, so the branch is about the die alone
	assert.equal(resolveNonCriticalAttack(roll({ roll: 2, rollMod: 50 })), true);
});

test("an immobile or sleeping target is hit even on a natural 1 (Actor.cpp:7566–7569)", () => {
	// upstream tests Immobile() *before* the natural-1 branch
	assert.equal(resolveNonCriticalAttack(roll({ roll: 1, immobile: true })), true);
	assert.equal(resolveNonCriticalAttack(roll({ roll: 1, rollMod: -20, immobile: true })), true);
});

test("TIEHITS-1: with THAC0, meeting the number needed hits (manual, pp. 15–16)", () => {
	// rollMod is defense in that mode, so the sum is (roll + defense) and the right side is THAC0
	const reverse = roll({ roll: 10, rollMod: 2, defense: 2, toHit: 12, reverseToHit: true });
	assert.equal(resolveNonCriticalAttack(reverse), true, "12 meets 12");
	assert.equal(resolveNonCriticalAttack({ ...reverse, toHit: 13 }), false, "12 is short of 13");
	// the manual's own example: THAC0 18 against armour class 5 needs a 13
	const penthos = { ...reverse, rollMod: 5, defense: 5, toHit: 18 };
	assert.equal(resolveNonCriticalAttack({ ...penthos, roll: 13 }), true);
	assert.equal(resolveNonCriticalAttack({ ...penthos, roll: 12 }), false);
	// the same numbers in the normal direction are a different answer — the branch really switches
	assert.equal(resolveNonCriticalAttack({ ...reverse, reverseToHit: false }), true, "12 > 2 hits");
});

test("defense 0 still needs roll + mod > 0", () => {
	assert.equal(resolveNonCriticalAttack(roll({ roll: 2, rollMod: -2, defense: 0 })), false);
	assert.equal(resolveNonCriticalAttack(roll({ roll: 3, rollMod: -2, defense: 0 })), true);
});
