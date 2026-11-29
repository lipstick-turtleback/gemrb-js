// IDS parser tests. Covers both the original decimal style and the
// 0x-prefixed hex style GemRB ships (the demo's TRIGGER.ids).
// SPDX-License-Identifier: GPL-2.0-or-later

import { strict as assert } from "node:assert";
import test from "node:test";

import { BinaryFormatError } from "../src/core/errors.js";

import { IdsTable, parseIds } from "../src/plugins/IDSImporter/IDSImporter.js";

test("parses decimal symbol tables and tolerates headers", () => {
	const text = [
		"217", // count header: value-only line, ignored
		"0 NONE",
		"-1 NEGATIVE_ONE",
		"82 OPENED",
		"",
		"# comment line",
		"63 WAIT",
	].join("\n");
	const ids = parseIds(text, "ACTION.ids");
	assert.ok(ids instanceof IdsTable);
	assert.equal(ids.name, "ACTION.ids");
	assert.equal(ids.valueOf("OPENED"), 82);
	assert.equal(ids.valueOf("opened"), 82); // case-insensitive lookup
	assert.equal(ids.valueOf("NEGATIVE_ONE"), -1);
	assert.equal(ids.valueOf("MISSING"), undefined);
	assert.equal(ids.symbolOf(82), "opened"); // stored lower-case (IDSImporter.cpp:32)
	assert.equal(ids.size, 4);
});

test("parses 0x-prefixed hex ids from GemRB-style tables", () => {
	const text = [
		"428",
		"0x0 TRUE()",
		"0x401c SEE(O:OBJECT*)",
		"0X4089 OR(I:ORCOUNT*)", // upper-case 0X and lower-case digits both work
		"0x4051 DEAD(S:NAME*)",
		"0x52 CLOSED(O:OBJECT*)",
	].join("\n");
	const ids = parseIds(text, "TRIGGER.ids");
	assert.equal(ids.valueOf("SEE(O:OBJECT*)"), 16412);
	assert.equal(ids.valueOf("OR(I:ORCOUNT*)"), 16521);
	assert.equal(ids.valueOf("TRUE()"), 0);
	assert.equal(ids.symbolOf(16412), "see(o:object*)"); // StringToLower on Open
	assert.equal(ids.size, 5);
});

test("wildcard suffixes match by prefix like IDSImporter", () => {
	const ids = parseIds("20 SPELL_ANY*", "SPELL.ids");
	assert.equal(ids.valueOf("SPELL_ANYWORD"), 20);
	assert.equal(ids.valueOf("EQUIP_ANY"), undefined);
});

test("valueOf finds the bare name of a stored prototype-suffixed symbol", () => {
	// TRIGGER.ids stores keys WITH the prototype suffix; the text compiler
	// looks them up by bare name ("NumTimesTalkedTo"). Before the scan loop,
	// every prototype-bearing symbol resolved as undefined → script-text
	// silently compiled to id 0 (0xffffffff & 0x3fff style collision).
	const ids = parseIds(
		"0x4039 NUMTIMESTALKEDTO(I:NUM*)\r\n0x400F GLOBAL(S:NAME*,S:AREA*,I:VALUE*)",
		"TRIGGER.ids",
	);
	assert.equal(ids.valueOf("NUMTIMESTALKEDTO"), 0x4039);
	assert.equal(ids.valueOf("NumTimesTalkedTo"), 0x4039);
	assert.equal(ids.valueOf("GLOBAL"), 0x400f);
	assert.equal(ids.valueOf("Global(S:Name*,S:Area*,I:Value*)"), 0x400f); // full key too
	assert.equal(ids.valueOf("NOSUCHTRIGGER"), undefined);
});

test("rejects malformed value tokens", () => {
	assert.throws(() => parseIds("notanumber SYMBOL", "bad.ids"), BinaryFormatError);
});
