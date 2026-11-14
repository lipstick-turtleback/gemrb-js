// Batch 44 EnumIndex (round 420): the enum helper templates collapsed to JS —
// enumIndex clamp, format_as identity, EnumIterator range, EnumArray keyed
// array. The C++ SFINAE/under_t machinery has no JS runtime equivalent.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { EnumArray, EnumIterator, enumIndex, formatAs } from "../src/index.js";

test("enumIndex clamps to [0, count] (EnumIndex.h:19–27)", () => {
	assert.equal(enumIndex(5, 10), 5);
	assert.equal(enumIndex(-3, 10), 0);
	assert.equal(enumIndex(99, 10), 10);
});

test("formatAs is identity for numeric enums (EnumIndex.h:13–17)", () => {
	assert.equal(formatAs(7), 7);
});

test("EnumIterator iterates [begin, end) (EnumIndex.h:29–66)", () => {
	assert.deepEqual([...new EnumIterator(0, 4)], [0, 1, 2, 3]);
	assert.deepEqual([...new EnumIterator(2, 5)], [2, 3, 4]);
	const a = new EnumIterator(1, 5);
	const b = new EnumIterator(4, 5);
	assert.equal(a.distance(b), 3);
});

test("EnumArray get/set + keyIterator (EnumIndex.h:68–130)", () => {
	const arr = new EnumArray(3, 0);
	arr.set(1, 42);
	assert.equal(arr.get(1), 42);
	assert.equal(arr.get(0), 0);
	assert.equal(arr.size, 3);
	assert.deepEqual([...arr.keyIterator()], [0, 1, 2]);
	assert.deepEqual([...arr], [0, 42, 0]);
});
