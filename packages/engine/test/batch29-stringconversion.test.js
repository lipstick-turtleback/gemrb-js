// Batch 29 StringConversion (round 405): encoding conversion between game byte
// encodings and JS strings. Pins the decode direction (UTF-8/ASCII/ISO-8859-1/
// TLK widechar), the UTF-8 encode + null truncation, and the latin1 fallback.
// TextDecoder/TextEncoder replace iconv; non-UTF-8 encode is injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EncodingStruct,
	mbStringFromString,
	recodedStringFromString,
	stringFromASCII,
	stringFromEncodedData,
	stringFromTLK,
	stringFromUtf8,
	tlkStringFromString,
} from "../src/index.js";

test("EncodingStruct defaults (StringConversion.h:13–18)", () => {
	const e = new EncodingStruct();
	assert.equal(e.encoding, "ISO-8859-1");
	assert.equal(e.widechar, false);
	assert.equal(e.multibyte, false);
	assert.equal(e.zerospace, false);
});

test("stringFromUtf8 decodes UTF-8 (StringConversion.cpp:83–91)", () => {
	assert.equal(stringFromUtf8(new TextEncoder().encode("héllo")), "héllo");
	assert.equal(stringFromUtf8(new Uint8Array(0)), "");
});

test("stringFromASCII decodes ASCII (StringConversion.cpp:64–68)", () => {
	assert.equal(stringFromASCII(Uint8Array.from([72, 105])), "Hi");
});

test("stringFromEncodedData decodes ISO-8859-1 (StringConversion.cpp:11–47)", () => {
	assert.equal(stringFromEncodedData(Uint8Array.from([0xe9]), "ISO-8859-1"), "é");
	assert.equal(stringFromEncodedData(null, "UTF-8"), "");
});

test("stringFromTLK widechar vs multibyte (StringConversion.cpp:66–81)", () => {
	// UTF-16LE "Hi"
	const wide = Uint8Array.from([0x48, 0x00, 0x69, 0x00]);
	assert.equal(stringFromTLK(wide, new EncodingStruct("UTF-16", true)), "Hi");
	assert.equal(stringFromTLK(Uint8Array.from([72, 105]), new EncodingStruct("ASCII")), "Hi");
});

test("mbStringFromString encodes UTF-8 + truncates at null (StringConversion.cpp:138–148)", () => {
	assert.deepEqual([...mbStringFromString("Hi")], [72, 105]);
	assert.deepEqual([...mbStringFromString("A\0B")], [65]);
});

test("recodedStringFromString UTF-8 + latin1 fallback (StringConversion.cpp:93–123)", () => {
	assert.deepEqual([...recodedStringFromString("Hi", "UTF-8")], [72, 105]);
	assert.deepEqual([...recodedStringFromString("é", "ISO-8859-1")], [0xe9]);
	assert.deepEqual([...recodedStringFromString("", "UTF-8")], []);
});

test("recodedStringFromString uses injected encoder for other charsets", () => {
	const encode = (str) => Uint8Array.from([str.length]);
	assert.deepEqual([...recodedStringFromString("abc", "CUSTOM", encode)], [3]);
});

test("tlkStringFromString encodes + truncates (StringConversion.cpp:150–157)", () => {
	assert.deepEqual([...tlkStringFromString("Hi", new EncodingStruct("UTF-8"))], [72, 105]);
});
