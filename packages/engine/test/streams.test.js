// Wave-0 faithful port pins: Streams/DataStream + MemoryStream + SlicedStream
// + Bitmap.h (round 312). The no-partial-read law, encryption marker/XOR,
// ReadLine CRLF/tab quirks, geometry reads, seek END subtraction, the 16384
// slice threshold, and 1-bit bitmap packing.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Bitmap,
	DataStream,
	GEM_CURRENT_POS,
	GEM_STREAM_END,
	GEM_STREAM_START,
	HCStrings,
	isBigEndian,
	MemoryStream,
	OpcodeParams,
	PI,
	Point,
	Size,
	SlicedStream,
	sliceStream,
} from "../src/index.js";

const bytes = (...a) => new Uint8Array(a);
const mem = (...a) => new MemoryStream("test.bin", bytes(...a));

test("MemoryStream read: no partial reads, Pos advance (MemoryStream.cpp:32–46)", () => {
	const s = mem(1, 2, 3, 4);
	assert.deepEqual([...s.read(2)], [1, 2]);
	assert.equal(s.getPos(), 2);
	assert.equal(s.read(3), -1, "Pos+length > size → Error, no partial");
	assert.equal(s.getPos(), 2, "failed read does not advance");
	assert.deepEqual([...s.read(2)], [3, 4]);
	assert.equal(s.remains(), 0);
});

test("MemoryStream seek: END subtracts, past-buffer invalid (MemoryStream.cpp:59–82)", () => {
	const s = mem(1, 2, 3, 4, 5);
	assert.equal(s.seek(2, GEM_STREAM_START), 0);
	assert.equal(s.getPos(), 2);
	assert.equal(s.seek(1, GEM_CURRENT_POS), 0);
	assert.equal(s.getPos(), 3);
	assert.equal(s.seek(2, GEM_STREAM_END), 0);
	assert.equal(s.getPos(), 3, "size − newpos = 5 − 2");
	assert.equal(s.seek(99, GEM_STREAM_START), -1, "past buffer");
	assert.equal(s.seek(-1, GEM_STREAM_START), -1, "negative wraps → invalid");
	assert.equal(s.seek(0, 99), -1, "unknown type");
	assert.equal(s.seek(5, GEM_STREAM_START), 0, "Pos == size is legal");
});

test("scalar reads: LE words/dwords, sign extension at source width", () => {
	const s = mem(0xff, 0xff, 0x34, 0x12, 0x78, 0x56, 0x34, 0x12, 0x80);
	assert.equal(s.readWord(), 0xffff);
	// signed word of 0xFFFF is -1 (a value, not the error sentinel)
	const t = mem(0xff, 0xff);
	assert.equal(t.readWordSigned(), -1);
	const u = mem(0x34, 0x12, 0x78, 0x56, 0x34, 0x12);
	assert.equal(u.readWord(), 0x1234);
	assert.equal(u.readDword(), 0x12345678);
	const v = mem(0xff, 0xff, 0xff, 0xff);
	assert.equal(v.readDwordSigned(), -1);
	const v2 = mem(0xff, 0xff, 0xff, 0xff);
	assert.equal(v2.readDword(), 0xffffffff);
	const w = mem(0x80);
	assert.equal(w.readByte(), 0x80);
	assert.equal(mem().readByte(), null, "EOF → null");
	// ReadScalar<int8> (ieByteSigned): sign extension at byte width — the CRE
	// HP/ToHit/saves/resists reads (CREImporter.cpp:1299–1321). 0xCE → −50.
	assert.equal(mem(0x80).readByteSigned(), -128);
	assert.equal(mem(0xce).readByteSigned(), -50);
	assert.equal(mem(0x7f).readByteSigned(), 127);
	assert.equal(mem(0xff).readByteSigned(), -1, "a value, not the error sentinel");
	assert.equal(mem().readByteSigned(), null, "EOF → null");
});

test("ReadResRef/ReadVariable: NUL terminate + RTrim whitespace (DataStream.h:142)", () => {
	// "AR0601" + 2 NULs
	const s = new MemoryStream("t", bytes(65, 82, 48, 54, 48, 49, 0, 0));
	assert.equal(s.readResRef(), "AR0601");
	// trailing spaces trimmed, NUL stops the string
	const t = new MemoryStream("t", bytes(65, 66, 32, 32, 0, 67, 68, 69));
	assert.equal(t.readResRef(), "AB");
	// all-whitespace → empty (RTrim clears delimiter-only strings)
	const u = new MemoryStream("t", bytes(32, 9, 13, 10, 0, 0, 0, 0));
	assert.equal(u.readResRef(), "");
});

test("ReadPoint/ReadSize/ReadRegion geometry laws (DataStream.cpp:78–105)", () => {
	// point (-2, 3) as int16 LE, size (10, 20) as uint16
	const s = mem(0xfe, 0xff, 3, 0, 10, 0, 20, 0);
	const r = s.readRegion();
	assert.equal(r.x, -2);
	assert.equal(r.y, 3);
	assert.equal(r.w, 10);
	assert.equal(r.h, 20);
	// asPoints: size is the max coord → w -= x, h -= y
	const t = mem(0xfe, 0xff, 3, 0, 10, 0, 20, 0);
	const rp = t.readRegion(true);
	assert.equal(rp.w, 12, "10 − (−2)");
	assert.equal(rp.h, 17, "20 − 3");
});

test("ReadLine: CRLF, lone CR, tab→space, maxlen underflow (DataStream.cpp:107–145)", () => {
	const enc = (str) => new MemoryStream("t", new TextEncoder().encode(str));
	assert.equal(enc("hello\r\nworld").readLine(), "hello");
	assert.equal(enc("hello\nworld").readLine(), "hello");
	assert.equal(enc("hello\rworld").readLine(), "hello", "lone CR ends the line");
	assert.equal(enc("a\tb").readLine(), "a b", "tab becomes space");
	assert.equal(enc("abc").readLine(0), "abc", "maxlen 0 → unlimited (size_t underflow)");
	assert.equal(enc("abcdef").readLine(4), "abc", "maxlen-1 chars");
	assert.equal(enc("").readLine(), null, "EOF → Error");
	const s = enc("one\r\ntwo");
	assert.equal(s.readLine(), "one");
	assert.equal(s.readLine(), "two", "CRLF consumed both bytes");
});

test("encryption: 0xFFFF marker, size -= 2, XOR key at Pos (DataStream.cpp:19–39)", () => {
	// marker + 4 payload bytes; key[0..3] = 0x88,0xa8,0x8f,0xba
	const payload = bytes(0x88 ^ 0x11, 0xa8 ^ 0x22, 0x8f ^ 0x33, 0xba ^ 0x44);
	const s = new MemoryStream("t", bytes(0xff, 0xff, ...payload));
	assert.equal(s.checkEncrypted(), true);
	assert.equal(s.getSize(), 4, "size -= 2");
	assert.equal(s.getPos(), 0);
	assert.deepEqual([...s.read(4)], [0x11, 0x22, 0x33, 0x44]);
	// unencrypted stream
	const u = mem(1, 2, 3);
	assert.equal(u.checkEncrypted(), false);
	assert.equal(u.getSize(), 3);
	assert.deepEqual([...u.read(3)], [1, 2, 3]);
	// rewind skips the marker
	s.rewind();
	assert.equal(s.getPos(), 0);
	assert.deepEqual([...s.read(2)], [0x11, 0x22]);
});

test("SlicedStream: window reads, CURRENT/START seek only (SlicedStream.cpp:33–79)", () => {
	const parent = mem(0, 1, 2, 3, 4, 5, 6, 7, 8, 9);
	const sl = new SlicedStream(parent, 3, 4);
	assert.deepEqual([...sl.read(2)], [3, 4]);
	assert.equal(sl.read(3), -1, "window boundary: 2+3 > 4");
	assert.deepEqual([...sl.read(2)], [5, 6]);
	assert.equal(sl.seek(0, GEM_STREAM_START), 0);
	assert.deepEqual([...sl.read(1)], [3]);
	assert.equal(sl.seek(0, GEM_STREAM_END), -1, "END unsupported in slices");
	assert.throws(() => sl.write(bytes(1)), /unimplemented/);
});

test("SliceStream factory: ≤16384 → MemoryStream, larger → SlicedStream", () => {
	const big = new MemoryStream("t", new Uint8Array(20000).fill(7));
	const small = sliceStream(big, 100, 50);
	assert.ok(small instanceof MemoryStream);
	assert.deepEqual([...small.read(2)], [7, 7]);
	const large = sliceStream(big, 0, 16385);
	assert.ok(large instanceof SlicedStream);
	// preservepos restores the parent position
	big.seek(500, GEM_STREAM_START);
	sliceStream(big, 10, 20, true);
	assert.equal(big.getPos(), 500);
});

test("SliceStream logs a short parent read and keeps the full-size zero body (r1738, S1-03)", () => {
	// upstream malloc's `size` and reads what it can: the stream still claims `size`
	// bytes; the port only adds the rule-12 log instead of silently returning less.
	const short = new MemoryStream("short", new Uint8Array(8).fill(7));
	const slice = sliceStream(short, 4, 20); // 16 bytes past the stream end
	assert.ok(slice instanceof MemoryStream);
	assert.equal(slice.size, 20, "the claimed size matches the request");
	// the whole request failed, so the body is the zeroed buffer upstream would hand over
	assert.deepEqual([...slice.read(4)], [0, 0, 0, 0]);
	slice.seek(0, GEM_STREAM_START);
	assert.equal(slice.read(20).length, 20, "still a full-size stream");
	assert.equal(short.getPos(), 4, "the failed read leaves the source at the slice start");
});

test("Clone deep-copies (MemoryStream.cpp:25–30)", () => {
	const s = mem(1, 2, 3);
	const c = s.clone();
	c.write(bytes(9));
	assert.deepEqual([...s.read(1)], [1], "original untouched");
	c.seek(0, GEM_STREAM_START);
	assert.deepEqual([...c.read(1)], [9]);
	// upstream's Clone constructs a NEW MemoryStream: the encryption/big-endian flags
	// are the ctor defaults, not the source's (r1738, S1-10)
	s.Encrypted = true;
	s.IsDataBigEndian = true;
	const plain = s.clone();
	assert.equal(plain.Encrypted, false);
	assert.equal(plain.IsDataBigEndian, false);
});

test("WriteFilling chunks zero bytes and always performs the final write (DataStream.cpp:62–74)", () => {
	for (const len of [0, 255, 256, 257, 513]) {
		const s = new MemoryStream("t", new Uint8Array(len).fill(0xaa));
		const writes = [];
		const write = s.write.bind(s);
		s.write = (chunk) => {
			writes.push(chunk.length);
			return write(chunk);
		};
		assert.equal(s.writeFilling(len), len);
		assert.equal(s.getPos(), len);
		assert.ok(s.data.every((value) => value === 0));
		assert.deepEqual(writes, [...Array(Math.floor(len / 256)).fill(256), len % 256]);
	}

	const stream = new DataStream();
	const results = [2, 3, 4];
	const writes = [];
	stream.write = (chunk) => {
		writes.push(chunk.length);
		return results.shift();
	};
	assert.equal(stream.writeFilling(513), 9, "return values are summed");
	assert.deepEqual(writes, [256, 256, 1]);
});

test("NeedEndianSwap compares host and declared byte order (DataStream.cpp:13–16)", () => {
	const stream = new DataStream();
	stream.setBigEndianness(false);
	assert.equal(stream.needEndianSwap(), isBigEndian());
	stream.setBigEndianness(true);
	assert.equal(stream.needEndianSwap(), !isBigEndian());
});

test("Bitmap: LSB-first packing, point indexing, oob GetAt (Bitmap.h)", () => {
	const bm = new Bitmap(new Size(16, 16));
	assert.equal(bm.getBytes(), 32, "ceil(256/8)");
	bm.set(0, true);
	bm.set(7, true);
	bm.set(8, true);
	assert.equal(bm.data()[0], 0x81, "bits 0 and 7");
	assert.equal(bm.data()[1], 0x01, "bit 8 → byte 1 bit 0");
	assert.ok(bm.get(0));
	assert.ok(!bm.get(1));
	bm.setPoint(new Point(3, 2), true); // index 2*16+3 = 35
	assert.ok(bm.get(35));
	assert.ok(bm.getPoint(new Point(3, 2)));
	assert.equal(bm.getAt(new Point(-1, 0), true), true, "oob → oobval");
	assert.equal(bm.getAt(new Point(16, 0), false), false);
	assert.equal(bm.getAt(new Point(3, 2), false), true);
	const filled = new Bitmap(new Size(8, 2), 0xff);
	assert.ok(filled.get(15));
	assert.equal(filled.getBytes(), 2);
	// non-byte-aligned size: ceil(10/8) = 2
	assert.equal(new Bitmap(new Size(5, 2)).getBytes(), 2);
});

test("strrefs + opcode_params spot checks", () => {
	assert.equal(HCStrings.Scattered, 0);
	assert.equal(HCStrings.DoorLocked, 2);
	assert.equal(HCStrings.SpellDisrupted, 6);
	assert.equal(OpcodeParams.RPD_PERCENT, 1);
	assert.equal(OpcodeParams.RPD_SECONDS, 3);
	assert.equal(OpcodeParams.RPD_ENVENOM, 8);
	assert.equal(OpcodeParams.COND_GOTHIT, 0);
	assert.equal(OpcodeParams.COND_SPELLSTATE, 21);
	assert.equal(OpcodeParams.SS_STONESKIN, 18);
	assert.equal(OpcodeParams.SS_FREEACTION, 29);
	assert.equal(PI.STUN, 55);
	assert.equal(PI.TENSER, PI.STUN, "iwd alias");
	assert.equal(PI.HASTED, 38);
});

test("ByteWriter.writeFixed re-encodes windows-1252 (round-trips non-ASCII resref bytes)", async () => {
	const { ByteWriter, writeFixed } = await import("@gemrb-js/formats/core/Streams/ByteWriter.js");
	const raw = Uint8Array.from([0x96, 0x27, 0x41, 0xe9, 0x80, 0, 0, 0]);
	const text = new TextDecoder("windows-1252").decode(raw.subarray(0, 5));
	const w = new ByteWriter();
	writeFixed(w, text, 8);
	assert.deepEqual([...w.build()], [...raw]);
});
