// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/resources/ini-format.md: the reader state (section order, the
// pending bit, blank assignments, bad lines, EOF), the key/value slicing rules, the four typed
// lookups with their C conversions, and the "why tools disagree" example (GemRB's last
// non-empty assignment keeps the inline comment).
import assert from "node:assert/strict";
import test from "node:test";
import { parseIni } from "../../../packages/engine/src/plugins/INIImporter/INIImporter.js";

const shape = (ini) => ini.tags.map((section) => [section.getName(), [...section.kvMap]]);

test("the page's section example: order, pending removal and diagnostics", () => {
	const ini = parseIni(
		"x=0\r[A]\r// bad\r[B]\nx=1\nX\t=2=3\nx= \n[b]\ny=4\n[C]\nz=\n[D",
		"example.ini",
	);
	assert.deepEqual(
		ini.tags.map((section) => section.getName()),
		["B", "b", "C", "D"],
	);
	// A was dropped by the header that followed only a bad line; x=1 then X =2=3 keeps
	// the first spelling and the last value.
	assert.deepEqual(shape(ini), [
		["B", [["x", "2=3"]]],
		["b", [["y", "4"]]],
		["C", []],
		["D", []],
	]);
	assert.equal(ini.getKeyAsString("b", "x"), "2=3");
	assert.equal(ini.getKeyAsString("b", "y", "dflt"), "dflt", "the first matching section only");
	assert.equal(ini.getKeyAsString("missing", "x", "dflt"), "dflt");
});

test("headers: bracket slicing, duplicates in order, and the leading-space rule", () => {
	const ini = parseIni("[A]junk\nk=1\n[]\nz=2\n[A\nw=3\n [B]\nv=4\n");
	assert.deepEqual(shape(ini), [
		["A", [["k", "1"]]],
		["", [["z", "2"]]],
		[
			"A",
			[
				["w", "3"],
				["v", "4"],
			],
		],
	]);
	// " [B]" has a leading space, so it is not a header: it is a bad line and "v=4"
	// lands in the section that is still current.
	assert.equal(ini.find("A")?.getName(), "A");
	assert.equal(ini.find("[B]"), null);
});

test("the pending bit: blank assignments, bad lines and EOF", () => {
	// A blank value clears pending and leaves the map alone, so A survives the next header.
	const blank = parseIni("[A]\nx=1\nx=\n[B]\ny=2");
	assert.deepEqual(shape(blank), [
		["A", [["x", "1"]]],
		["B", [["y", "2"]]],
	]);
	// A line without '=' logs an error and leaves pending set, so A is dropped.
	const bad = parseIni("[A]\n// bad\n[B]\nk=2");
	assert.deepEqual(shape(bad), [["B", [["k", "2"]]]]);
	// EOF does not remove a pending section.
	assert.deepEqual(shape(parseIni("[A]")), [["A", []]]);
	// A semicolon in column one is a comment; one leading space makes it a bad line.
	const semi = parseIni("[S]\n; note\n ; note\nk=1\n");
	assert.deepEqual(shape(semi), [["S", [["k", "1"]]]]);
	// Text before the first section is ignored even when it looks like an assignment.
	assert.deepEqual(shape(parseIni("x=0\n[A]\ny=1")), [["A", [["y", "1"]]]]);
});

test("key and value slicing: empty keys, inner spaces, quotes and comment characters", () => {
	const ini = parseIni('[S]\n=v\nk = a = b // c\nq="hi"\nX=1\nx=2\n');
	const section = ini.find("S");
	assert.deepEqual(
		[...section.kvMap],
		[
			["", "v"],
			["k", "a = b // c"],
			["q", '"hi"'],
			["X", "2"],
		],
	);
	assert.equal(section.actualKey("x"), "X", "the first spelling is retained");
	assert.equal(ini.getKeyAsString("S", ""), "v");
	assert.equal(ini.getKeyAsString("S", "K"), "a = b // c", "lookup is case-insensitive");
	// A blank assignment never clears an earlier value; a trailing space is trimmed.
	assert.equal(parseIni("[S]\nk=one\nk=\n").getKeyAsString("S", "k"), "one");
	assert.equal(parseIni("[S]\nk=  two  \n").getKeyAsString("S", "k"), "two");
});

test("typed lookups follow atoi, atof and the whole-word boolean", () => {
	const ini = parseIni(
		'[S]\ni=010\nh=0x10\nn=-7x\nf=1.25e2\nbad=abc\nt=TRUE\nno=false\nword=yes\nneg=-2\ntc=true //x\nq="hi"\nempty=\n',
	);
	assert.deepEqual(
		[["i"], ["h"], ["n"], ["bad"]].map(([key]) => ini.getKeyAsInt("S", key, -1)),
		[10, 0, -7, 0],
	);
	assert.equal(ini.getKeyAsInt("S", "missing", 42), 42);
	assert.deepEqual([ini.getKeyAsFloat("S", "f", 0), ini.getKeyAsFloat("S", "bad", -1)], [125, 0]);
	assert.deepEqual(
		["t", "no", "word", "neg", "tc"].map((key) => ini.getKeyAsBool("S", key, null)),
		[true, false, false, true, false],
	);
	assert.deepEqual(
		[ini.getKeyAsString("S", "q"), ini.getKeyAsString("S", "empty", "dflt")],
		['"hi"', "dflt"],
	);
	// The port's float getter keeps double precision; C++'s float would round to 16777216.
	assert.equal(ini.getKeyAsFloat("S", "f", 0), 125);
	assert.equal(parseIni("[S]\nf=16777217\n").getKeyAsFloat("S", "f", 0), 16777217);
});

test("why tools disagree: GemRB keeps the inline comment and the last assignment", () => {
	const both = parseIni("[S]\nk=one\nk=two//note\n");
	assert.equal(both.getKeyAsString("S", "k"), "two//note");
	const onlySecond = parseIni("[S]\nk=two//note\n");
	assert.equal(onlySecond.getKeyAsString("S", "k"), "two//note");
	// A "//"-prefixed line is data, not a comment: the key is spelled "//x".
	assert.equal(parseIni("[S]\n//x=1\n").getKeyAsString("S", "//x"), "1");
});
