// INI config parser tests — port of GemRB plugins/INIImporter/INIImporter.cpp
// and the KeyValueGroup helper (core/DataFileMgr.h:31–146).
// SPDX-License-Identifier: GPL-2.0-or-later

import { strict as assert } from "node:assert";
import test from "node:test";

import { parseIni } from "../src/plugins/INIImporter/INIImporter.js";

test("parses sections and key/value pairs (INIImporter.cpp:6–52)", () => {
	const ini = parseIni(
		["[spawn]", "name = Guard", "count=3", "; comment", "", "[other]", "x = 1"].join("\n"),
	);
	assert.equal(ini.getTagsCount(), 2);
	assert.equal(ini.getKeyAsString("spawn", "name"), "Guard");
	assert.equal(ini.getKeyAsInt("spawn", "count"), 3);
	assert.equal(ini.getKeyAsInt("other", "x"), 1);
});

test("section lookup is case-insensitive (INIImporter.cpp:60–65)", () => {
	const ini = parseIni("[Spawn]\nname = Guard\n");
	assert.equal(ini.getKeyAsString("SPAWN", "name"), "Guard");
	assert.equal(ini.find("spawn").getName(), "Spawn");
	assert.equal(ini.find("missing"), null);
});

test("empty sections are dropped (INIImporter.cpp:24–40)", () => {
	// [guard4] empty, then [guard5] contentful — guard4 is popped.
	const ini = parseIni(["[guard4]", "[guard5]", "name = Real", "[guard6]"].join("\n"));
	assert.equal(ini.getTagsCount(), 2, "guard4 and trailing empty guard6 dropped");
	assert.equal(ini.getKeyAsString("guard5", "name"), "Real");
	assert.equal(ini.find("guard4"), null);
});

test("key/value whitespace trimming (DataFileMgr.h:66–95)", () => {
	const ini = parseIni("[s]\n  key   =   value with spaces  \n");
	assert.equal(ini.getKeyAsString("s", "key"), "value with spaces");
});

test("lines without = are rejected, key-only lines ignored", () => {
	const ini = parseIni("[s]\nnoequals\n= onlyvalue\nkeyonly =\nreal = 1\n");
	assert.equal(ini.getKeyAsInt("s", "real"), 1);
	assert.equal(ini.getKeyAsString("s", "noequals", "def"), "def");
});

test("GetAs int/float/bool semantics (DataFileMgr.h:109–146)", () => {
	const ini = parseIni(
		"[s]\ni = 42\nf = 3.5\nbtrue = true\nbfalse = FALSE\nbone = 1\nbzero = 0\nbad = xyz\n",
	);
	assert.equal(ini.getKeyAsInt("s", "i"), 42);
	assert.equal(ini.getKeyAsFloat("s", "f"), 3.5);
	assert.equal(ini.getKeyAsBool("s", "btrue"), true);
	assert.equal(ini.getKeyAsBool("s", "bfalse"), false);
	assert.equal(ini.getKeyAsBool("s", "bone"), true);
	assert.equal(ini.getKeyAsBool("s", "bzero"), false);
	assert.equal(
		ini.getKeyAsBool("s", "bad", true),
		false,
		"key exists: atoi(xyz)=0 → false, not default",
	);
});

test("missing keys return defaults", () => {
	const ini = parseIni("[s]\na = 1\n");
	assert.equal(ini.getKeyAsInt("s", "missing", 99), 99);
	assert.equal(ini.getKeyAsString("s", "missing", "d"), "d");
	assert.equal(ini.getKeyAsFloat("nope", "x", 1.5), 1.5);
	assert.equal(ini.getKeyAsBool("s", "missing", false), false);
});

test("atoi-style int parsing of non-numeric is 0", () => {
	const ini = parseIni("[s]\nv = abc\n");
	assert.equal(ini.getKeyAsInt("s", "v", 5), 0, "atoi(abc)=0, not the default");
});
