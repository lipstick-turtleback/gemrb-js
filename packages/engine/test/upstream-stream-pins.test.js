/**
 * DataStream oracle suite — a 1:1 replay of GemRB's upstream C++ unit test
 * `tests/core/Streams/Test_DataStream.cpp` (GPL-2.0-or-later, GemRB project)
 * over the vendored upstream fixtures
 * (`tests/resources/streams/{file_le,file_encrypted,write_check_le}.bin`).
 *
 * Upstream instantiates the reading/decryption cases twice — over a
 * `FileStream` and a `MappedFileMemoryStream`
 * (`INSTANTIATE_TEST_SUITE_P(..., Values(createFileStream, createMMapStream))`).
 * In this port both transports are the host's, so the laws they share live on
 * `DataStream` and are exercised once through `MemoryStream`, the engine's own
 * transport (`core/Streams/MemoryStream.js`).
 *
 * Deviations (all return-shape only, see `core/Streams/DataStream.js`):
 *  - the C++ out-param + byte-count return becomes a value return with the
 *    `StreamError`/null error sentinel, so the byte counts upstream asserts are
 *    checked through `getPos()` deltas;
 *  - `ReadScalar<uint32_t, uint16_t>` (a wider destination than the source) is
 *    `readWord()` + widening in JS, the same 2 bytes and value;
 *  - `ReadEnum<DummyEnum>` is `readWord()` (the enum's underlying type).
 *
 * SPDX-License-Identifier: GPL-2.0-or-later (ported GemRB test)
 */

import { strict as assert } from "node:assert";
import test from "node:test";

import { ByteWriter, writeFixed } from "../src/core/Streams/ByteWriter.js";
import {
	GEM_CURRENT_POS,
	GEM_STREAM_END,
	GEM_STREAM_START,
} from "../src/core/Streams/DataStream.js";
import { MemoryStream } from "../src/core/Streams/MemoryStream.js";

import { oracleBytes } from "./helpers/gemrb-oracle.js";

const fileLe = await oracleBytes("file_le.bin");
const fileEncrypted = await oracleBytes("file_encrypted.bin");
const writeCheck = await oracleBytes("write_check_le.bin");

const readStream = () => new MemoryStream("file_le.bin", fileLe);

/** `DummyEnum : uint16_t { VALUE_1 = 1, VALUE_11 = 11 }` (Test_DataStream.cpp:21–24) */
const DummyEnum = { VALUE_1: 1, VALUE_11: 11 };

test("DataStream MetaData: CheckEncrypted, Seek START/CURRENT/END (Test_DataStream.cpp:47–59)", () => {
	const stream = readStream();
	assert.equal(stream.checkEncrypted(), false);
	assert.equal(stream.getPos(), 0);

	stream.seek(1, GEM_STREAM_START);
	assert.equal(stream.getPos(), 1);
	stream.seek(1, GEM_CURRENT_POS);
	assert.equal(stream.getPos(), 2);

	stream.seek(0, GEM_STREAM_END);
	assert.equal(stream.getPos(), stream.getSize());
});

test("DataStream ReadScalar widths (Test_DataStream.cpp:61–73)", () => {
	const stream = readStream();
	assert.equal(stream.readByte(), 0x01);
	assert.equal(stream.getPos(), 1, "ReadScalar(uint8_t) consumed 1 byte");

	assert.equal(stream.readWord(), 0x0201);
	assert.equal(stream.getPos(), 3, "ReadScalar(uint16_t) consumed 2 bytes");

	// ReadScalar<uint32_t, uint16_t>: the wider destination still reads 2 bytes
	assert.equal(stream.readWord(), 0x0201);
	assert.equal(stream.getPos(), 5, "ReadScalar<uint32_t, uint16_t> consumed 2 bytes");
});

test("DataStream ReadEnum (Test_DataStream.cpp:75–81)", () => {
	const stream = readStream();
	stream.seek(5, GEM_STREAM_START);
	assert.equal(stream.readWord(), DummyEnum.VALUE_11);
	assert.equal(stream.getPos(), 7);
});

test("DataStream ReadRTrimString (Test_DataStream.cpp:83–90)", () => {
	const stream = readStream();
	stream.seek(7, GEM_STREAM_START);
	assert.equal(stream.readRTrimString(10), "Text text");
	assert.equal(stream.getPos(), 17);
});

test("DataStream ReadPoint / ReadSize (Test_DataStream.cpp:92–112)", () => {
	let stream = readStream();
	stream.seek(18, GEM_STREAM_START);
	const p = stream.readPoint();
	assert.deepEqual({ x: p.x, y: p.y }, { x: 0x8, y: 0x9 });
	assert.equal(stream.getPos(), 22, "ReadPoint consumed 4 bytes");

	stream = readStream();
	stream.seek(18, GEM_STREAM_START);
	const s = stream.readSize();
	assert.deepEqual({ w: s.w, h: s.h }, { w: 0x8, h: 0x9 });
	assert.equal(stream.getPos(), 22, "ReadSize consumed 4 bytes");
});

test("DataStream ReadRegion, with and without asPoints (Test_DataStream.cpp:114–134)", () => {
	let stream = readStream();
	stream.seek(18, GEM_STREAM_START);
	const r = stream.readRegion();
	assert.deepEqual({ x: r.x, y: r.y, w: r.w, h: r.h }, { x: 0x8, y: 0x9, w: 0xa, h: 0xb });
	assert.equal(stream.getPos(), 26, "ReadRegion consumed 8 bytes");

	stream = readStream();
	stream.seek(18, GEM_STREAM_START);
	const rp = stream.readRegion(true);
	assert.deepEqual(
		{ x: rp.x, y: rp.y, w: rp.w, h: rp.h },
		{ x: 0x8, y: 0x9, w: 0x2, h: 0x2 },
		"asPoints rewrites the size as max − origin (DataStream.cpp:96–105)",
	);
	assert.equal(stream.getPos(), 26);
});

test("DataStream ReadLine: the CRLF law (Test_DataStream.cpp:136–153)", () => {
	const stream = readStream();
	stream.seek(26, GEM_STREAM_START);
	// "Line1\n", "Line\t2\r\n", "Line3\r", then an unterminated "Line4"
	const expected = [
		["Line1", 6],
		["Line 2", 8], // the tab becomes a space, \r\n consumes both bytes
		["Line3", 6], // a lone \r breaks and does not eat the next line's first byte
		["Line4", 5], // EOF without a terminator still yields the line
	];
	for (const [text, consumed] of expected) {
		const before = stream.getPos();
		assert.equal(stream.readLine(10), text);
		assert.equal(stream.getPos() - before, consumed, `consumed bytes for ${text}`);
	}
});

test("DataStream decryption: an 0xFFFF stream XOR-decrypts to its plain bytes (Test_DataStream.cpp:155–168)", () => {
	const stream = new MemoryStream("file_encrypted.bin", fileEncrypted);
	assert.equal(stream.checkEncrypted(), true);
	assert.equal(stream.getSize(), fileEncrypted.length - 2, "the marker is not part of the size");
	// the fixture is the sequence 0…63 XOR-encrypted with the IE key
	for (let i = 0; i < 64; i++) {
		assert.equal(stream.readByte(), i, `encrypted byte ${i}`);
	}
	assert.equal(stream.getPos(), 64);
});

test("ByteWriter emits upstream's write_check_le.bin bytes (Test_DataStream.cpp:170–207)", () => {
	// WriteScalar<uint8_t>(0x1), WriteScalar<uint16_t>(0x203), WriteScalar<uint16_t, uint8_t>(0x0),
	// WriteEnum(DummyEnum::VALUE_11), WriteFilling(7), WritePoint({8, 9}),
	// then WriteString / WriteStringLC / WriteStringUC of a 6-byte field each.
	const w = new ByteWriter();
	w.u8(0x1);
	w.u16(0x203);
	w.u8(0x0); // WriteScalar<uint16_t, uint8_t>: a narrow destination writes 1 byte
	w.u16(DummyEnum.VALUE_11);
	w.pad(7); // WriteFilling
	w.u16(0x8).u16(0x9); // WritePoint
	writeFixed(w, "String", 6);
	writeFixed(w, "StRING".toLowerCase(), 6); // WriteStringLC (DataStream.h:163–168)
	writeFixed(w, "sTring".toUpperCase(), 6); // WriteStringUC (DataStream.h:170–175)
	const built = w.build();
	assert.equal(built.length, writeCheck.length, "the record is exactly 35 bytes");
	assert.deepEqual(Array.from(built), Array.from(writeCheck), "byte-for-byte upstream's fixture");
});
