// SPDX-License-Identifier: GPL-2.0-or-later
// The two-size law of packages/engine-docs/mechanics/magic/effects.md §1: a standalone ".eff"
// file is its own 8-byte signature in front of the *same* 264-byte V2 body that ITM,
// SPL, CRE and ARE embed, while a V1 record has no signature at all — its first two
// bytes are already the opcode. All offsets are literals from the importer's read
// order (`EFFImporter.cpp:77–115` V1, `:117–195` V2); no real game data.
import assert from "node:assert/strict";
import test from "node:test";
import {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
	EFF_V2_FILE_SIZE,
	importEffect,
	parseEff,
} from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";

const enc = new TextEncoder();

/** V2 body offsets, from GetEffectV20's read order (`EFFImporter.cpp:117–195`). */
const V2 = {
	opcode: 0x08,
	target: 0x0c,
	power: 0x10,
	parameter1: 0x14,
	parameter2: 0x18,
	timingMode: 0x1c,
	duration: 0x20,
	resource: 0x28,
	casterLevel: 0xc0,
	firstApply: 0xc4,
	secondaryType: 0xc8,
};

/** V1 offsets, from GetEffectV1's read order (`EFFImporter.cpp:77–115`). */
const V1 = {
	opcode: 0x00,
	target: 0x02,
	power: 0x03,
	parameter1: 0x04,
	timingMode: 0x0c,
	duration: 0x0e,
	resource: 0x14,
};

const writeResRef = (bytes, at, text) => {
	bytes.fill(0, at, at + 8);
	bytes.set(enc.encode(text).subarray(0, 8), at);
};

/** A 264-byte V2 body with `0xff` in the eight bytes the reader skips. */
const v2Body = () => {
	const body = new Uint8Array(CRE_EFFECT_V2_SIZE);
	const view = new DataView(body.buffer);
	body.fill(0xff, 0, 8); // record signature — blank in real non-3E records
	view.setUint32(V2.opcode, 0x2a, true);
	view.setUint32(V2.target, 9, true);
	view.setUint32(V2.power, 7, true);
	view.setUint32(V2.parameter1, 0x11223344, true);
	view.setUint32(V2.parameter2, 0x55667788, true);
	view.setUint16(V2.timingMode, 3, true);
	view.setUint32(V2.duration, 60, true);
	writeResRef(body, V2.resource, "SPWI304");
	view.setUint32(V2.casterLevel, 12, true);
	view.setUint32(V2.firstApply, 1000, true);
	view.setUint32(V2.secondaryType, 5, true);
	return body;
};

test("a standalone .eff is the 8-byte file signature over the 264-byte body", () => {
	// The record sizes are fixed constants, not derived from the buffer under test.
	assert.equal(CRE_EFFECT_V1_SIZE, 48);
	assert.equal(CRE_EFFECT_V2_SIZE, 264);
	assert.equal(EFF_V2_FILE_SIZE, 272);
	// 8-byte "EFF V2.0" header + the body that every container embeds verbatim.
	assert.equal(EFF_V2_FILE_SIZE, 8 + CRE_EFFECT_V2_SIZE);
});

test("parseEff decodes the body at file offset 8, not at offset 0", () => {
	const body = v2Body();
	const file = new Uint8Array(EFF_V2_FILE_SIZE);
	file.set(enc.encode("EFF V2.0"), 0);
	file.set(body, 8);

	const out = parseEff(file, "vector");
	// The parser keeps the four-character magic and the four-character version apart.
	assert.equal(out.signature + out.fileVersion, "EFF V2.0");
	assert.equal(out.fileVersion, "V2.0");
	assert.equal(out.version, 2);
	// If the reader took the file's first eight bytes as the record's signature field
	// instead of its own, every one of these would be 0xffffffff (or a shifted value).
	assert.equal(out.opcode, 0x2a);
	assert.equal(out.target, 9);
	assert.equal(out.power, 7);
	assert.equal(out.parameter1, 0x11223344);
	assert.equal(out.parameter2, 0x55667788);
	assert.equal(out.timingMode, 3);
	assert.equal(out.duration, 60);
	assert.equal(out.resource, "SPWI304");
	assert.equal(out.casterLevel, 12);
	assert.equal(out.firstApply, 1000);
	assert.equal(out.secondaryType, 5);

	// And the file's body is the same body: every field the embedder would see agrees.
	const embedded = decodeCreEffect(body);
	for (const key of Object.keys(embedded)) {
		assert.deepEqual(out[key], embedded[key], `field ${key}`);
	}
});

test("a V1 record has no signature, and a body-only V2 file is read as upstream reads it", () => {
	const v1 = new Uint8Array(CRE_EFFECT_V1_SIZE);
	const view = new DataView(v1.buffer);
	view.setUint16(V1.opcode, 0x1f, true);
	view.setUint8(V1.target, 2);
	view.setUint8(V1.power, 3);
	view.setUint32(V1.parameter1, 0xdeadbeef, true);
	view.setUint8(V1.timingMode, 1);
	view.setUint32(V1.duration, 600, true);
	writeResRef(v1, V1.resource, "SPWI112");

	// The first eight bytes are the record itself, so they also spell the "header".
	const out = parseEff(v1, "v1-vector");
	assert.equal(out.fileVersion, "V1.0");
	assert.equal(out.version, 1);
	assert.equal(out.opcode, 0x1f);
	assert.equal(out.target, 2);
	assert.equal(out.power, 3);
	assert.equal(out.parameter1, 0xdeadbeef);
	assert.equal(out.timingMode, 1);
	assert.equal(out.duration, 600);
	assert.equal(out.resource, "SPWI112");

	// A V2 file that carries the body but not the file signature is 8 bytes short. Upstream has
	// no size check: GetEffectV20 reads its fields through SecondaryType (file offset 212) and
	// seeks over the padding (EFFImporter.cpp:182–183), so it decodes, its padding zero-filled
	// and logged (EE-RES-2). Only a file short of a real field is refused.
	const short = new Uint8Array(CRE_EFFECT_V2_SIZE);
	short.set(enc.encode("EFF V2.0"), 0);
	assert.equal(parseEff(short, "short").version, 2);
	assert.throws(() => parseEff(short.subarray(0, 211), "cut"), /truncated body/u);
});

test("the five pre-0.9.5 opcode numbers are rewritten on the V2 record only", () => {
	// GetEffectV20's legacy fix, gated on Opcode >= 396 (EFFImporter.cpp:186–192).
	// The seam is record -> Effect (importEffect), not the raw record decode: the
	// literals below are the oracle's, so a renumbered table in the port cannot
	// make the test agree with itself.
	const cases = [
		[458, 0x24],
		[459, 0x25],
		[511, 0xc0],
		[396, 0x76],
		[398, 0x79],
		// controls: >= 396 but not in the table, below the gate, and already-fixed
		[400, 400],
		[395, 395],
		[0x24, 0x24],
		[520, 520],
	];
	for (const [stored, expected] of cases) {
		const body = v2Body();
		new DataView(body.buffer).setUint32(V2.opcode, stored, true);
		assert.equal(importEffect(decodeCreEffect(body)).Opcode, expected, `stored ${stored}`);
	}

	// The raw record keeps what the file said; only the imported Effect is fixed.
	const raw = v2Body();
	new DataView(raw.buffer).setUint32(V2.opcode, 458, true);
	assert.equal(decodeCreEffect(raw).opcode, 458);
	assert.equal(importEffect(decodeCreEffect(raw)).Opcode, 0x24);

	// A V1 record is imported by GetEffectV1, which has no such block (:77–115), so
	// even a value the V2 path would rewrite survives verbatim.
	const v1 = new Uint8Array(CRE_EFFECT_V1_SIZE);
	new DataView(v1.buffer).setUint16(V1.opcode, 458, true);
	writeResRef(v1, V1.resource, "SPWI112");
	assert.equal(importEffect(decodeCreEffect(v1)).Opcode, 458);

	// And the fix renumbers the opcode alone: the neighbour fields of a remapped
	// record are still the bytes that were written.
	const body = v2Body();
	const view = new DataView(body.buffer);
	view.setUint32(V2.opcode, 511, true);
	view.setUint32(V2.parameter1, 0x0badf00d, true);
	const fx = importEffect(decodeCreEffect(body));
	assert.equal(fx.Opcode, 0xc0);
	assert.equal(fx.Parameter1, 0x0badf00d);
	assert.equal(fx.Duration, 60);
});

// The five decoded keys no other fixture in packages/engine-docs/test/magic spells — the page used to call the
// whole key set "pinned transitively", which is true for 39 of the 44 keys and false for these:
//   unknown2        0x1e, the high half of the timing-mode dword (EFFImporter.cpp:128–129)
//   jeremyIsAnIdiot 0x48, the dword GemRB names after its own author (:143) — real IWD1 data
//                   uses it, and Effect::operator== compares it (Effect.h:122, Effect.cpp:106)
//   variableRaw     0xa0, the 32-byte window the reader either parses or seeks over (:169–172)
//   variableName    0xa0, decoded only when isVariable is set or the opcode is 187 (:169–173)
//   trailingRaw     0xcc, the 60 uninterpreted bytes (:183)
// Offsets are the importer's read order, summed independently of the decoder.
const V2_EXTRA = { unknown2: 0x1e, jeremy: 0x48, variable: 0xa0, trailing: 0xcc };

test("the five keys no other fixture reads: 0x1e, 0x48, 0xa0 (view + name), 0xcc", () => {
	const body = v2Body();
	const view = new DataView(body.buffer);
	view.setUint16(V2_EXTRA.unknown2, 0x1234, true);
	view.setUint32(V2_EXTRA.jeremy, 0xcafebabe, true);
	body.fill(0xab, V2_EXTRA.trailing, V2_EXTRA.trailing + 60);
	writeResRef(body, V2_EXTRA.variable, "VARIABLE");

	// isVariable is 0 in the fixture, so the name is gated off ...
	assert.equal(view.getUint16(0x40, true), 0, "the fixture leaves isVariable clear");
	const gated = decodeCreEffect(body);
	assert.equal(gated.unknown2, 0x1234, "the high half of the timing dword survives the word read");
	assert.equal(gated.timingMode, 3, "…without disturbing the low half");
	assert.equal(gated.jeremyIsAnIdiot, 0xcafebabe);
	assert.equal(gated.variableRaw.length, 32, "variableRaw is the raw 32-byte window");
	assert.equal(gated.variableName, "", "no flag, no name");
	assert.equal(gated.trailingRaw.length, 60);
	assert.equal(gated.trailingRaw[0], 0xab);
	assert.equal(gated.trailingRaw[59], 0xab, "all sixty bytes, not the first few");

	// … and comes back when the flag is set (EFFImporter.cpp:169–170)
	view.setUint16(0x40, 1, true);
	assert.equal(decodeCreEffect(body).variableName, "VARIABLE");

	// FAKE_VARIABLE_OPCODE 187 forces it even with the flag clear (:169–172)
	view.setUint16(0x40, 0, true);
	view.setUint32(V2.opcode, 187, true);
	assert.equal(decodeCreEffect(body).variableName, "VARIABLE");
	view.setUint32(V2.opcode, 0x2a, true);
	assert.equal(decodeCreEffect(body).variableName, "");
});
