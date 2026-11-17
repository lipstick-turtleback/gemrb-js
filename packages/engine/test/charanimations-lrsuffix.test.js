// Synthetic pin for CharAnimations::AddLRSuffix (CharAnimations.cpp:2369+): the LR
// stance → suffix/cycle mapping (g2 attack/cast/shoot blocks, g1 walk/ready/etc),
// with the east-half "e" mirror suffix for orient > 9.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CharAnimations, Stance } from "../src/core/CharAnimations.js";

const lr = (stance, orient) =>
	CharAnimations.prototype.addLRSuffix.call({}, "CHMB1", stance, 0, orient, {});

test("AddLRSuffix: attack block g2, cycle orient/2", () => {
	const r = lr(Stance.ATTACK, 4);
	assert.equal(r.dest, "CHMB1g2");
	assert.equal(r.cycle, 2);
});

test("AddLRSuffix: cast/conjure g2, cycle 8+orient/2", () => {
	const r = lr(Stance.CAST, 2);
	assert.equal(r.dest, "CHMB1g2");
	assert.equal(r.cycle, 9);
});

test("AddLRSuffix: shoot/jab g2, cycle 16+orient/2", () => {
	assert.equal(lr(Stance.SHOOT, 6).cycle, 19);
});

test("AddLRSuffix: walk g1 cycle orient/2; ready g1 16+orient/2", () => {
	assert.equal(lr(Stance.WALK, 4).dest, "CHMB1g1");
	assert.equal(lr(Stance.WALK, 4).cycle, 2);
	assert.equal(lr(Stance.READY, 0).cycle, 16);
});

test("AddLRSuffix: orient > 9 appends the east mirror 'e'", () => {
	const r = lr(Stance.READY, 12);
	assert.equal(r.dest, "CHMB1g1e");
	assert.equal(r.cycle, 22);
	assert.equal(r.equipData.Suffix, "g1e");
});
