// IDS parser tests. Covers both the original decimal style and the
// 0x-prefixed hex style GemRB ships (the demo's TRIGGER.ids).
// SPDX-License-Identifier: GPL-2.0-or-later

import { strict as assert } from "node:assert";
import test from "node:test";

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

test("valueOf is an exact case-insensitive scan — no wildcard or bare-name fallbacks", () => {
	// IDSImporter::GetValue (IDSImporter.cpp:39–46): plain stricmp forward scan,
	// first match wins, -1 on miss. Stored keys carry their prototype suffix,
	// so a bare name misses (the text compiler resolves via symbolToValue
	// directly), and trailing-'*' symbols are literal, not prefix wildcards.
	const ids = parseIds(
		"20 SPELL_ANY*\r\n0x4039 NUMTIMESTALKEDTO(I:NUM*)\r\n0x400F GLOBAL(S:NAME*,S:AREA*,I:VALUE*)",
		"TRIGGER.ids",
	);
	assert.equal(ids.valueOf("SPELL_ANY*"), 20);
	assert.equal(ids.valueOf("SPELL_ANYWORD"), undefined, "no prefix-wildcard fallback upstream");
	assert.equal(ids.valueOf("NUMTIMESTALKEDTO"), undefined, "no bare-name fallback upstream");
	assert.equal(ids.valueOf("NumTimesTalkedTo(I:Num*)"), 0x4039);
	assert.equal(ids.valueOf("Global(S:Name*,S:Area*,I:Value*)"), 0x400f);
	assert.equal(ids.valueOf("NOSUCHTRIGGER"), undefined);
});

test("value tokens parse as base-0 strtol and garbage yields 0, never throws", () => {
	// IDSImporter.cpp:41 — strtosigned<int>(parts[0], nullptr, 0): "010" is
	// octal 8, "-0x10" is -16, non-numeric is 0 without failing.
	const ids = parseIds("010 OCTAL\n-0x10 NEGHEX\nnotanumber GARBAGE\n42 DEC", "mixed.ids");
	assert.equal(ids.valueOf("OCTAL"), 8);
	assert.equal(ids.valueOf("NEGHEX"), -16);
	assert.equal(ids.valueOf("GARBAGE"), 0);
	assert.equal(ids.valueOf("DEC"), 42);
});

test("a tab-separated row binds, because ReadLine turns the tab into a space", () => {
	// `core/Streams/DataStream.cpp:140–142` rewrites every TAB to a SPACE as it fills the
	// line buffer, so `IDSImporter.cpp:26–29`'s `Explode(line, ' ', 1)` never sees a tab.
	// The vendored `unhardcoded/{iwd2,pst}/effects.ids` are tab-separated and upstream binds
	// 370 of iwd2's 375 and 215 of pst's 215 rows (measured 2026-12-14). Wave-17 S4-03
	// asserted the opposite and pinned a wrong law; this case is its inversion.
	const ids = parseIds("4\n5\tFIVE\n6 SIX", "effects.ids");
	assert.equal(ids.valueOf("FIVE"), 5, "the tab row binds");
	assert.equal(ids.size, 2, "both rows bind");
	assert.equal(ids.valueOf("SIX"), 6);
	// A row whose separator is a tab still needs its value before it: `5\tFIVE` → 5 / five.
	assert.equal(ids.valueToSymbol.get(5), "five");
});
