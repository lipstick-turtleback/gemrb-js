// IDS parser tests. Covers both the original decimal style and the
// 0x-prefixed hex style GemRB ships (the demo's TRIGGER.ids).
// SPDX-License-Identifier: GPL-2.0-or-later

import { strict as assert } from "node:assert";
import test from "node:test";

import { BinaryFormatError } from "@grb/core";

import { IdsTable, parseIds } from "../src/formats/ids.js";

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
	assert.equal(ids.symbolOf(82), "OPENED");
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
	assert.equal(ids.symbolOf(16412), "SEE(O:OBJECT*)");
	assert.equal(ids.size, 5);
});

test("wildcard suffixes match by prefix like IDSImporter", () => {
	const ids = parseIds("20 SPELL_ANY*", "SPELL.ids");
	assert.equal(ids.valueOf("SPELL_ANYWORD"), 20);
	assert.equal(ids.valueOf("EQUIP_ANY"), undefined);
});

test("rejects malformed value tokens", () => {
	assert.throws(() => parseIds("notanumber SYMBOL", "bad.ids"), BinaryFormatError);
});
