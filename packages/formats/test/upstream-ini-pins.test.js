// SPDX-License-Identifier: GPL-2.0-or-later
// Replay of GemRB's own tests/INIImporter/Test_INIImporter.cpp (round 1506).
//
// The upstream fixture (tests/resources/INIImporter/sample.ini) is not vendored here, so
// the same *shapes* are written inline: a comment, a duplicate key, a key with an empty
// value, a line with no '=', an empty-named section, a keyless section, and a repeated
// section name. Every expectation below is upstream's, taken from the test cases.
//
// The law that was missing in the port: `KeyValueGroup::kvMap` is a
// `StringMap<std::string>` (core/DataFileMgr.h:33), and StringMap is **case-insensitive**
// (core/Strings/StringMap.h:47–49 — CstrHashCI/CstrEqCI). A plain JS Map is not, so
// `GetKeyAsString("SectionA", "Stringvalue")` returned the default while upstream returns
// "abc", and keys differing only in case were stored twice instead of overriding.
import assert from "node:assert/strict";
import test from "node:test";
import { parseIni } from "../src/plugins/INIImporter/INIImporter.js";

const SAMPLE = `[sectionA]
stringValue=abc
;oldValue=def
intValue=123
intValue=1
floatValue=2.5
noValue=
garbage
trueValue=true
falseValue=FALSE

[sectionB]
anotherStringValue =  xyz

[sectionC]
iAm=Here

[]

[empty]

[sectionC]
iAm=AndThere
2ndKey=is2nd
`;

const ini = () => parseIni(SAMPLE, "sample.ini");

test("Test_INIImporter.cpp:32/39 — tags are counted and iterated in order, keyless sections dropped", () => {
	const unit = ini();
	// `[]` and the keyless `[empty]` are popped when the next section starts
	// (INIImporter.cpp:24–48), so four sections survive and sectionC repeats.
	assert.equal(unit.getTagsCount(), 4);
	assert.deepEqual(
		unit.tags.map((t) => t.getName()),
		["sectionA", "sectionB", "sectionC", "sectionC"],
	);
	// find() is case-insensitive and finds the FIRST sectionC (INIImporter.cpp:60–65)
	assert.equal(unit.find("Sectionc")?.getName(), "sectionC");
	assert.equal(unit.find("nope"), null);
});

test("Test_INIImporter.cpp:49 — key/value iteration yields the five real entries, last duplicate wins", () => {
	const group = ini().tags[0];
	assert.equal(group.size, 5);
	const values = Object.fromEntries(group.kvMap);
	assert.equal(values.stringValue, "abc");
	assert.equal(values.intValue, "1", "a repeated key keeps the LAST value (StringMap::Set)");
	assert.equal(values.floatValue, "2.5");
	assert.equal(values.trueValue, "true");
	assert.equal(values.falseValue, "FALSE", "the value keeps its case");
	assert.equal("noValue" in group.kvMap, false, "an empty value is consumed but stores nothing");
});

test("Test_INIImporter.cpp:69 — GetKeyAsString is case-insensitive on both section and key", () => {
	const unit = ini();
	assert.equal(unit.getKeyAsString("SectionA", "stringValue"), "abc");
	assert.equal(unit.getKeyAsString("SectionA", "Stringvalue"), "abc", "key lookup ignores case");
	assert.equal(unit.getKeyAsString("SectionA", "strongValue", "n/a"), "n/a");
	assert.equal(unit.getKeyAsString("sectionB", "anotherStringValue"), "xyz", "value is trimmed");
	// the repeated section resolves to the first one
	assert.equal(unit.getKeyAsString("sectionC", "iAm"), "Here");
	assert.equal(
		unit.getKeyAsString("sectionC", "2ndKey"),
		"",
		"the second sectionC is not consulted",
	);
});

test("Test_INIImporter.cpp:88 — GetKeyAsInt is atoi semantics", () => {
	const unit = ini();
	assert.equal(unit.getKeyAsInt("SectionA", "intValue", 0), 1);
	assert.equal(unit.getKeyAsInt("SectionA", "Intvalue", 0), 1, "case-insensitive key");
	assert.equal(unit.getKeyAsInt("SectionA", "intValueX", 456), 456);
	assert.equal(unit.getKeyAsInt("SectionA", "stringValue", 2), 0, "'abc' → 0, not the default");
	assert.equal(unit.getKeyAsInt("SectionA", "floatValue", 0), 2, "atoi stops at the '.'");
});

test("Test_INIImporter.cpp:99 — GetKeyAsFloat is atof semantics", () => {
	const unit = ini();
	assert.equal(unit.getKeyAsFloat("SectionA", "floatValue", 1.0), 2.5);
	assert.equal(unit.getKeyAsFloat("SectionA", "Floatvalue", 1.0), 2.5, "case-insensitive key");
	assert.equal(unit.getKeyAsFloat("SectionA", "floatValueX", 1.5), 1.5);
	assert.equal(unit.getKeyAsFloat("SectionA", "stringValue", 2.0), 0.0);
	assert.equal(unit.getKeyAsFloat("SectionA", "intValue", 0.0), 1.0);
});

test("PRST-3: a float has the precision of C++'s float", () => {
	const unit = parseIni("[a]\nwalkscale = 0.3333333333333333\nbig = 16777217\n", "a.ini");
	assert.equal(unit.getKeyAsFloat("a", "big", 0), 16777216);
	// CharAnimations.cpp:101–104: (int) (1000.0f / walkscale)
	assert.equal(Math.trunc(1000 / unit.getKeyAsFloat("a", "walkscale", 1)), 2999);
});

test("Test_INIImporter.cpp:109 — GetKeyAsBool: true/false literals, else atoi != 0", () => {
	const unit = ini();
	assert.equal(unit.getKeyAsBool("SectionA", "trueValue", false), true);
	assert.equal(
		unit.getKeyAsBool("SectionA", "TRUEvalue", false),
		true,
		"literal compare is case-insensitive",
	);
	assert.equal(unit.getKeyAsBool("SectionA", "falseValue", true), false);
	assert.equal(unit.getKeyAsBool("SectionA", "ghost", true), true, "missing key → default");
	assert.equal(unit.getKeyAsBool("SectionA", "intValue", false), true, "'1' → atoi 1 → true");
	assert.equal(unit.getKeyAsBool("SectionA", "floatValue", false), true, "'2.5' → atoi 2 → true");
	assert.equal(unit.getKeyAsBool("SectionA", "stringValue", true), false, "'abc' → atoi 0 → false");
});

test("Test_INIImporter.cpp:123 — the group's own GetAs matches the file-level accessors", () => {
	const unit = ini();
	const section = unit.find("SectionA");
	assert.equal(
		section.getAsString("stringValue", "no"),
		unit.getKeyAsString("SectionA", "stringValue"),
	);
	assert.equal(section.getAsInt("intValue", 0), unit.getKeyAsInt("SectionA", "intValue", 4));
	assert.equal(
		section.getAsFloat("floatValue", 0.0),
		unit.getKeyAsFloat("SectionA", "floatValue", 17.0),
	);
	assert.equal(
		section.getAsBool("trueValue", false),
		unit.getKeyAsBool("SectionA", "trueValue", false),
	);
});

test("a case-only-different key overrides in place and keeps its first spelling (SaveConfig)", () => {
	// StringMap::Set updates an existing (case-insensitive) key without replacing the
	// stored spelling, so Interface's SaveConfig writes back what the file used.
	const unit = parseIni("[main]\nFullScreen = 1\nfullscreen = 0\n", "baldur.ini");
	const group = unit.find("main");
	assert.equal(group.size, 1, "one entry, not two");
	assert.deepEqual([...group.kvMap.keys()], ["FullScreen"], "the original spelling is kept");
	assert.equal(unit.getKeyAsInt("main", "FULLSCREEN", 9), 0, "the later value won");
});
