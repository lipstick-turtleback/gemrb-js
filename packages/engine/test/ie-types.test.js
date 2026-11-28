// Wave-0 faithful port pins: includes/ie_types.h + versions.h (round 309).
// ieStrRef constants, the insertion-ordered case-insensitive ieVarsMap (with
// the Create duplicate-order quirk), MakeVariable's source-budget whitespace
// law, DiffMode values, and the save-format version enums.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AREVersion,
	CREVersion,
	DiffMode,
	GAMVersion,
	IE_VARIABLE_SIZE,
	ieStrRef,
	ieVarsMap,
	isStar,
	makeVariable,
	RESREF_SIZE,
} from "../src/index.js";

test("ieStrRef constants (ie_types.h:35–100)", () => {
	assert.equal(ieStrRef.INVALID, 0xffffffff);
	assert.equal(ieStrRef.BIO_START, 62016);
	assert.equal(ieStrRef.BIO_END, 62021);
	assert.equal(ieStrRef.OVERRIDE_START, 450000);
	assert.equal(ieStrRef.ALTREF, 0x0100000);
	assert.equal(ieStrRef.HEAL, 28895);
	assert.equal(ieStrRef.DAMAGE, 22036);
	assert.equal(ieStrRef.ROLL0, 112);
	assert.equal(ieStrRef.ROLL23, 40975);
	assert.equal(IE_VARIABLE_SIZE, 32);
	assert.equal(RESREF_SIZE, 8);
});

test("ieVarsMap case-insensitive lookup, insertion order (ie_types.h:106–185)", () => {
	const m = new ieVarsMap();
	m.create("Chapter", 1);
	m.create("Gold", 50);
	assert.equal(m.get("CHAPTER"), 1, "strnicmp folding");
	assert.equal(m.get("gold"), 50);
	assert.deepEqual(m.keys(), ["Chapter", "Gold"]);
	assert.equal(m.size, 2);
	m.set("chapter", 2);
	assert.equal(m.get("Chapter"), 2);
	assert.deepEqual(m.keys(), ["Chapter", "Gold"], "set does not reorder");
});

test("ieVarsMap operator[] creates zero; Create duplicates order (quirk)", () => {
	const m = new ieVarsMap();
	assert.equal(m.get("NewVar"), 0, "operator[] CreateIfNew(key, 0)");
	assert.deepEqual(m.keys(), ["NewVar"]);
	m.create("NewVar", 9); // unconditional Create re-pushes the order entry
	assert.deepEqual(m.keys(), ["NewVar", "NewVar"], "upstream quirk kept");
	assert.equal(m.size, 1);
	assert.equal(m.get("newvar"), 9);
});

test("ieVarsMap UpdateOrCreate/IncrementOrCreate noCreate gates", () => {
	const m = new ieVarsMap();
	m.updateOrCreate("A", 5);
	m.incrementOrCreate("A", 3);
	assert.equal(m.get("A"), 8);
	m.updateOrCreate("B", 1, true); // noCreate → absent stays absent
	assert.equal(m.find("B"), undefined);
	m.incrementOrCreate("C", 2, true);
	assert.equal(m.find("C"), undefined);
	m.incrementOrCreate("A", -8);
	assert.equal(m.get("A"), 0);
	m.set("A", -1);
	assert.equal(m.get("A"), 0xffffffff);
	m.incrementOrCreate("A", 1);
	assert.equal(m.get("A"), 0, "ieDword increments wrap at 32 bits");
	m.updateOrCreate("B", -2);
	assert.equal(m.get("B"), 0xfffffffe);
});

test("MakeVariable strips whitespace within a 32-SOURCE-char budget (ie_types.h:194–207)", () => {
	assert.equal(makeVariable("Hello World"), "HelloWorld");
	assert.equal(makeVariable("  a\tb\nc "), "abc");
	assert.equal(makeVariable("*"), "*");
	// 40 chars, no whitespace → first 32 kept
	assert.equal(makeVariable("x".repeat(40)), "x".repeat(32));
	// whitespace consumes budget: 30 spaces + 5 letters → only 2 letters fit
	assert.equal(makeVariable(`${" ".repeat(30)}abcde`), "ab");
});

test("IsStar + DiffMode values (ie_types.h:188–225)", () => {
	assert.equal(isStar("*dead"), true);
	assert.equal(isStar("dead"), false);
	assert.equal(DiffMode.NO_OPERATION, -1);
	assert.equal(DiffMode.LESS_OR_EQUALS, 0);
	assert.equal(DiffMode.EQUALS, 1);
	assert.equal(DiffMode.NOT_EQUALS, 5);
	assert.equal(DiffMode.BINARY_INTERSECT, 8);
	assert.equal(DiffMode.BINARY_LESS, 11);
});

test("version enums (versions.h)", () => {
	assert.equal(GAMVersion.BG2, 20);
	assert.equal(GAMVersion.TOB, 21);
	assert.equal(GAMVersion.GemRB, 0);
	assert.equal(CREVersion.V1_1, 11, "bg2 (still V1.0)");
	assert.equal(CREVersion.V9_0, 90);
	assert.equal(AREVersion.V1_0, 0);
	assert.equal(AREVersion.V9_1, 16);
});
