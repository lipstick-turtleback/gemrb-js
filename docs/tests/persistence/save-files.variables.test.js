// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/persistence/save-files.md §"GAM format" — the 84-byte global record
// (`name(32), skip 8, value d, 40 reserved`, GAMImporter.cpp:742–768 for the writer and
// :198–230 for the reader). save-files.gam.test.js writes its globals table empty, so nothing
// there pins a single record; this sibling pins the record and its offset arithmetic only.
// The two known deviations are deliberately *not* encoded here: the writer preserves inner
// whitespace (SVAR-2) and applies the PST dictionary exception to KAPUTZ (SVAR-3).
import assert from "node:assert/strict";
import test from "node:test";
import {
	parseGam,
	serializeGam,
} from "../../../packages/engine/src/plugins/GAMImporter/GAMImporter.js";

const HEADER = 0xb4;
const RECORD = 84;
const FAMILIAR_BLOCK = 9 * 8 + 4 + 324;
const ascii = (text) => new TextEncoder().encode(text);
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const text = (bytes, at, length) => new TextDecoder().decode(bytes.subarray(at, at + length));

/** A GAMEV2.1 header whose only table is the globals table at `at`, `count` records long. */
function file({ at = HEADER, count = 0, body = 0 }) {
	const bytes = new Uint8Array(HEADER + body + FAMILIAR_BLOCK);
	bytes.set(ascii("GAMEV2.1"), 0);
	const out = view(bytes);
	out.setUint32(0x38, at, true); // GlobalOffset
	out.setUint32(0x3c, count, true); // GlobalCount
	out.setUint32(0x4c, 0, true); // JournalCount
	out.setUint32(0x50, at + count * RECORD, true); // JournalOffset
	out.setUint32(0x54, 55, true); // Reputation
	out.setUint32(0x68, at + count * RECORD, true); // FamiliarsOffset follows the globals
	out.setUint32(0x6c, 0, true); // SavedLocOffset
	out.setUint32(0x70, 0, true);
	return bytes;
}

test("a written global is 84 bytes with an uppercased name, 8 skipped and a little-endian value", () => {
	const out = serializeGam({
		version: "GAMEV2.1",
		globals: new Map([
			["gold", 0x80000000],
			["A_b", 7],
		]),
	});
	assert.equal(
		out.length,
		HEADER + 2 * RECORD + FAMILIAR_BLOCK,
		"header + two records + familiar block",
	);
	const head = view(out);
	assert.equal(head.getUint32(0x38, true), HEADER, "0x38 GlobalOffset follows the header");
	assert.equal(head.getUint32(0x3c, true), 2, "0x3c GlobalCount");
	assert.equal(text(out, HEADER, 32).replace(/\0+$/u, ""), "GOLD", "the name is uppercased");
	assert.deepEqual(
		[...out.subarray(HEADER + 4, HEADER + 32)],
		new Array(28).fill(0),
		"and NUL-padded",
	);
	assert.deepEqual(
		[...out.subarray(HEADER + 0x20, HEADER + 0x28)],
		[0, 0, 0, 0, 0, 0, 0, 0],
		"+0x20 is 8 zero bytes (the type/resreftype pair)",
	);
	assert.equal(head.getUint32(HEADER + 0x28, true), 0x80000000);
	assert.deepEqual(
		[...out.subarray(HEADER + 0x28, HEADER + 0x2c)],
		[0x00, 0x00, 0x00, 0x80],
		"the value is little-endian in place",
	);
	assert.deepEqual(
		[...out.subarray(HEADER + 0x2c, HEADER + RECORD)],
		new Array(40).fill(0),
		"the 40-byte tail is reserved zeroes",
	);
	assert.equal(text(out, HEADER + RECORD, 32).replace(/\0+$/u, ""), "A_B");
	assert.equal(head.getUint32(HEADER + RECORD + 0x28, true), 7);
});

test("the reader takes the value from +0x28 and the next record at +84, whatever the filler holds", () => {
	const bytes = file({ count: 2, body: 2 * RECORD });
	// Record 0: a name that fills all 32 bytes with no terminator, non-zero type bytes and a
	// non-zero tail. Any stride or skip error lands record 1 somewhere else.
	bytes.set(ascii("ABCDEFGHIJKLMNOPQRSTUVWXYZ012345"), HEADER);
	bytes.fill(0x7f, HEADER + 0x20, HEADER + 0x28);
	view(bytes).setUint32(HEADER + 0x28, 0xffffffff, true);
	bytes.fill(0xaa, HEADER + 0x2c, HEADER + RECORD);
	bytes.set(ascii("CHAPTER"), HEADER + RECORD);
	view(bytes).setUint32(HEADER + RECORD + 0x28, 0x11223344, true);
	const gam = parseGam({ name: "BALDUR.GAM", bytes });
	assert.equal(gam.globals.get("ABCDEFGHIJKLMNOPQRSTUVWXYZ012345"), 0xffffffff);
	assert.equal(gam.globals.get("CHAPTER"), 0x11223344);
	assert.equal(gam.globals.size, 2);
	assert.deepEqual(
		[...gam.globals.keys()],
		["ABCDEFGHIJKLMNOPQRSTUVWXYZ012345", "CHAPTER"],
		"records keep file order",
	);
	const back = parseGam({
		name: "BALDUR.GAM",
		bytes: serializeGam({ version: "GAMEV2.1", globals: gam.globals }),
	});
	assert.deepEqual([...back.globals], [...gam.globals], "the written table reads back unchanged");
});

test("the PST dictionary key carries its injected space in the globals table", () => {
	// GAMImporter.cpp:748–756 — the anomaly is applied after MakeVariable, before WriteVariableUC,
	// so the name on disk is upper case with a space before HJACKNIR. It is a *globals* rule; the
	// port also applies it to KAPUTZ, which the oracle does not (SVAR-3).
	const out = serializeGam({
		version: "GAMEV2.1",
		globals: new Map([["dictionary_githzerai_hjacknir", 1]]),
	});
	assert.equal(text(out, HEADER, 32).replace(/\0+$/u, ""), "DICTIONARY_GITHZERAI_ HJACKNIR");
	assert.equal(text(out, HEADER, 30), "DICTIONARY_GITHZERAI_ HJACKNIR");
	assert.deepEqual([...out.subarray(HEADER + 30, HEADER + 32)], [0, 0]);
	const back = parseGam({ name: "BALDUR.GAM", bytes: out });
	assert.deepEqual([...back.globals], [["DICTIONARY_GITHZERAI_ HJACKNIR", 1]]);
});
