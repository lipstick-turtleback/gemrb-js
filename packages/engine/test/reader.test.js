import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "../src/core/errors.js";
import { BinaryReader } from "../src/core/Streams/BinaryReader.js";

function reader(...bytes) {
	return new BinaryReader(Uint8Array.from(bytes), "test.bin");
}

test("reads little-endian integers and advances the cursor", () => {
	const r = reader(0x12, 0x34, 0x56, 0x78, 0xff, 0xff);
	assert.equal(r.readU8(), 0x12);
	assert.equal(r.readU16(), 0x5634);
	assert.equal(r.pos, 3);
	r.seek(0);
	assert.equal(r.readU32(), 0x78563412);
	assert.equal(r.readU16(), 0xffff);
	assert.equal(r.remaining, 0);
});

test("reads signed integers", () => {
	const r = reader(0xff, 0xff, 0xff, 0xff);
	assert.equal(r.readI16(), -1);
	assert.equal(r.readI16(), -1);
	const r2 = reader(0x00, 0x80, 0x00, 0x00);
	assert.equal(r2.readI16(), -32768);
	const r3 = reader(0x00, 0x00, 0x00, 0x80);
	assert.equal(r3.readI32(), -2147483648);
});

test("readU32 never returns negative values", () => {
	const r = reader(0xff, 0xff, 0xff, 0xff);
	assert.equal(r.readU32(), 0xffffffff);
});

test("bounds violations throw BinaryFormatError with offset context", () => {
	const r = reader(0x01);
	r.skip(1);
	assert.throws(
		() => r.readU8(),
		(err) => err instanceof BinaryFormatError && /out of bounds|beyond/.test(err.message),
	);
	assert.equal(r.pos, 1, "failed read must not move the cursor past valid state");
});

test("readFixed stops at the first NUL", () => {
	const r = new BinaryReader(
		new Uint8Array([...new TextEncoder().encode("AR0100\0\0"), 0x2e]),
		"t",
	);
	assert.equal(r.readFixed(8), "AR0100");
});

test("readResRef returns unpadded 8-char names", () => {
	const r = new BinaryReader(new TextEncoder().encode("CHITIN\0\0"), "t");
	assert.equal(r.readResRef(), "CHITIN");
});

test("checkSignature compares exact bytes", () => {
	const r = new BinaryReader(new TextEncoder().encode("KEY V1  x"), "t");
	assert.equal(r.checkSignature(0, "KEY V1  "), true);
	assert.equal(r.checkSignature(0, "KEY V1.1"), false);
	assert.equal(r.checkSignature(9, "KEY V1  "), false, "out of range must be false, not throw");
	assert.equal(r.pos, 0, "checkSignature leaves the cursor");
});

test("slice produces an independently bounds-checked reader", () => {
	const r = new BinaryReader(Uint8Array.from([1, 2, 3, 4, 5, 6]), "outer");
	const s = r.slice(2, 3, "inner");
	assert.equal(s.length, 3);
	assert.equal(s.readU8(), 3);
	assert.throws(() => s.skip(5).readU8(), BinaryFormatError);
});
