// Batch 6 breadth-first string foundation (round 382): CString (the case-
// insensitive primitives + FixedSizeString), StringView, and the FileFilters
// predicates. Pins strnicmp/stricmp null-terminated semantics, the CI hash/eq/
// less functors, FixedSizeString truncation/padding/compare, the StringView
// offset/length/erase behavior, and the extension/suffix filters.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	cstrEqCI,
	cstrHashCI,
	cstrLessCI,
	EndsWithFilter,
	ExtFilter,
	FixedSizeString,
	StringView,
	stricmp,
	strncmp,
	strnicmp,
} from "../src/index.js";

// ── CString primitives ──────────────────────────────────────────────────────

test("strnicmp is case-insensitive and bounded by n (CString.h:28)", () => {
	assert.equal(strnicmp("ABC", "abc", 3), 0);
	assert.ok(strnicmp("abc", "abd", 3) < 0);
	assert.equal(strnicmp("abX", "abY", 2), 0, "n limits the compare");
	assert.ok(strnicmp("abc", "abcd", 10) < 0, "null terminator < next char");
	assert.equal(strnicmp("abc", "abc", 3), 0);
});

test("stricmp full case-insensitive; strncmp case-sensitive (CString.h:27)", () => {
	assert.equal(stricmp("ABC", "abc"), 0);
	assert.ok(stricmp("abc", "abd") < 0);
	assert.ok(strncmp("ABC", "abc", 3) < 0, "case-sensitive differs");
	assert.equal(strncmp("abc", "abc", 3), 0);
});

test("cstrHashCI is case-insensitive and deterministic (CString.h:36)", () => {
	assert.equal(cstrHashCI("ABC"), cstrHashCI("abc"));
	assert.equal(cstrHashCI("hello"), cstrHashCI("hello"));
	assert.notEqual(cstrHashCI("abc"), cstrHashCI("abd"));
});

test("cstrEqCI length + case-insensitive compare (CString.h:64)", () => {
	assert.equal(cstrEqCI("ABC", "abc"), true);
	assert.equal(cstrEqCI("abc", "abd"), false);
	assert.equal(cstrEqCI("abc", "abcd"), false, "length mismatch");
});

test("cstrLessCI compare then length tiebreak (CString.h:52)", () => {
	assert.equal(cstrLessCI("abc", "abd"), true);
	assert.equal(cstrLessCI("abc", "abcd"), true, "prefix is less");
	assert.equal(cstrLessCI("ABC", "abd"), true);
	assert.equal(cstrLessCI("abd", "abc"), false);
});

// ── FixedSizeString ─────────────────────────────────────────────────────────

test("FixedSizeString truncates to size and null-pads (CString.h:71–84)", () => {
	const s = new FixedSizeString("ABCDEF", 4, strnicmp);
	assert.equal(s.length, 4);
	assert.equal(s.cStr(), "ABCD");
	const short = new FixedSizeString("AB", 4, strnicmp);
	assert.equal(short.length, 2);
	assert.equal(short.cStr(), "AB");
});

test("FixedSizeString CI equals / beginsWith / less (CString.h:181–204)", () => {
	const s = new FixedSizeString("ABC", 8, strnicmp);
	assert.equal(s.equals("abc"), true);
	assert.equal(s.equals("abd"), false);
	assert.equal(s.notEquals("abd"), true);
	assert.equal(s.beginsWith("ab"), true);
	assert.equal(s.beginsWith("bc"), false);
	assert.equal(s.less("abd"), true);
});

test("FixedSizeString append / erase / clear / charAt / isASCII (CString.h:142–303)", () => {
	const s = new FixedSizeString("AB", 6, strnicmp);
	s.append("CD");
	assert.equal(s.cStr(), "ABCD");
	assert.equal(s.charAt(0), "A");
	s.erase(1, 2); // null-fill indices 1..2
	assert.equal(s.cStr(), "A");
	assert.equal(s.isASCII(), true);
	s.clear();
	assert.equal(s.empty(), true);
	const wide = new FixedSizeString("é", 4, strnicmp);
	assert.equal(wide.isASCII(), false);
});

// ── StringView ──────────────────────────────────────────────────────────────

test("StringView offset/length/charAt (StringView.h:30–114)", () => {
	const v = new StringView("hello world", 6, 11);
	assert.equal(v.length, 5);
	assert.equal(v.cStr(), "world");
	assert.equal(v.charAt(0), "w");
	assert.equal(v.empty(), false);
	assert.equal(new StringView("").empty(), true);
});

test("StringView equals is case-sensitive; erase truncates the view (StringView.h:96–122)", () => {
	const v = new StringView("Hello");
	assert.equal(v.equals("Hello"), true);
	assert.equal(v.equals("hello"), false);
	v.erase(2);
	assert.equal(v.cStr(), "He");
	assert.equal(v.makeString(), "He");
	v.clear();
	assert.equal(v.length, 0);
});

test("StringView iterates its chars (StringView.h:88–104)", () => {
	assert.deepEqual([...new StringView("abc")], ["a", "b", "c"]);
});

// ── FileFilters ─────────────────────────────────────────────────────────────

test("ExtFilter matches the extension case-insensitively (FileFilters.h:11–24)", () => {
	const f = new ExtFilter("bam");
	assert.equal(f.test("foo.BAM"), true);
	assert.equal(f.test("foo.bam"), true);
	assert.equal(f.test("foo.txt"), false);
	assert.equal(f.test("noext"), false);
});

test("EndsWithFilter matches a suffix ignoring the extension (FileFilters.h:25–52)", () => {
	const f = new EndsWithFilter("foo");
	assert.equal(f.test("foo.bam"), true);
	assert.equal(f.test("foo"), true, "no extension");
	assert.equal(f.test("bar.bam"), false);
	assert.equal(f.test(""), false);
});
