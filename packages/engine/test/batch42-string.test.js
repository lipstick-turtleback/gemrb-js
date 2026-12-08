// Batch 42 Strings/String helpers (round 418): find/trim/explode/count/
// asRanges. JS strings are native (the u16string collapse); trim returns a new
// string; npos is -1.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	asRanges,
	count,
	explode,
	findFirstNotOf,
	findFirstOf,
	findLastNotOf,
	ltrim,
	rtrim,
	stringToLower,
	stringToUpper,
	substr,
	trimString,
} from "../src/index.js";

test("FindFirstOf / FindFirstNotOf (String.h:30–62)", () => {
	assert.equal(findFirstOf("hello", "aeiou"), 1);
	assert.equal(findFirstOf("hello", "xyz"), -1);
	assert.equal(findFirstNotOf("  hi", " "), 2);
	assert.equal(findFirstNotOf("   ", " "), -1);
});

test("FindLastNotOf (String.h:73–88)", () => {
	assert.equal(findLastNotOf("hi  ", " "), 1);
	assert.equal(findLastNotOf("  hi  ", " ", 2, true), 3, "reverse from pos");
	assert.equal(findLastNotOf("   ", " "), -1);
});

test("trim family (String.h:81–111)", () => {
	assert.equal(rtrim("hi  "), "hi");
	assert.equal(ltrim("  hi"), "hi");
	assert.equal(trimString("  hi  "), "hi");
	assert.equal(trimString("   "), "");
	assert.equal(trimString("xxhixx", "x"), "hi");
});

test("Explode basic + whitespace trim (String.h:113–156)", () => {
	assert.deepEqual(explode("a,b,c"), ["a", "b", "c"]);
	// leading whitespace skipped per element; middle trailing kept (upstream).
	assert.deepEqual(explode(" a , b , c "), ["a ", "b ", "c"]);
	assert.deepEqual(explode("a,,b"), ["a", "", "b"]);
	assert.deepEqual(explode("a,b,c", ",", 1), ["a", "b,c"]);
});

test("Explode trailing element trim (String.h:147–153)", () => {
	assert.deepEqual(explode("a, b  "), ["a", "b"]);
	assert.deepEqual(explode("single"), ["single"]);
});

test("SubStr / case / Count (String.h:158–249)", () => {
	assert.equal(substr("hello", 1, 3), "ell");
	assert.equal(substr("hello", 2), "llo");
	assert.equal(stringToLower("HeLLo"), "hello");
	assert.equal(stringToUpper("HeLLo"), "HELLO");
	assert.equal(count("a,b,c"), 2);
	assert.equal(count("a.b.c", "."), 2);
});

test("AsRanges consecutive ranges (String.h:209–236)", () => {
	assert.equal(asRanges([1, 2, 3, 5, 7, 8, 9]), "1-3, 5, 7-9");
	assert.equal(asRanges([4]), "4");
	assert.equal(asRanges([]), "");
});
