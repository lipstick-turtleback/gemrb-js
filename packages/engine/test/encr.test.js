/**
 * Tests for the IE transparent XOR encryption (DataStream.cpp:11, 19–39,
 * corroborated by IESDP `file_formats/ie_formats/encryption.txt`).
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import { strict as assert } from "node:assert";
import test from "node:test";
import { DirectorySource } from "../src/core/Resources/directory-source.js";
import { MemoryFilesystem } from "../src/core/Resources/memory-fs.js";
import { extToType } from "../src/core/Resources/resource-types.js";
import { ResourceScheduler } from "../src/core/Resources/scheduler.js";
import {
	decryptEncrypted,
	decryptIfEncrypted,
	GEM_ENCRYPTION_KEY,
	isEncrypted,
} from "../src/core/Streams/Encryption.js";

import { oracleBytes } from "./helpers/gemrb-oracle.js";

test("key matches IESDP encryption.txt byte-for-byte", () => {
	assert.equal(GEM_ENCRYPTION_KEY.length, 64);
	// First and last bytes pinned from encryption.txt / DataStream.cpp:11.
	assert.equal(GEM_ENCRYPTION_KEY[0], 0x88);
	assert.equal(GEM_ENCRYPTION_KEY[1], 0xa8);
	assert.equal(GEM_ENCRYPTION_KEY[62], 0x90);
	assert.equal(GEM_ENCRYPTION_KEY[63], 0xca);
});

test("0xFFFF marks encrypted files; everything else passes through", () => {
	assert.ok(isEncrypted(new Uint8Array([0xff, 0xff, 0x00])));
	assert.ok(!isEncrypted(new Uint8Array([0x00, 0x00])));
	assert.ok(!isEncrypted(new Uint8Array([0xff, 0x00])));
	assert.ok(!isEncrypted(new Uint8Array([0xff])), "one byte cannot hold a header");
	assert.ok(!isEncrypted(null), "null passthrough (optional getBytes results)");

	const plain = new TextEncoder().encode("2DA V1.0");
	assert.equal(decryptIfEncrypted(plain), plain, "same reference, untouched");
});

test("XOR keystream wraps the 64-byte key at stream position, not file position", () => {
	// Body byte i=64 must XOR with key[0]: craft an encrypted file and check
	// its plaintext byte 64.
	const body = new Uint8Array(70);
	body[64] = 0x42;
	const file = new Uint8Array(2 + 70);
	file[0] = 0xff;
	file[1] = 0xff;
	for (let i = 0; i < 70; i++) file[2 + i] = body[i] ^ GEM_ENCRYPTION_KEY[i & 63];
	const out = decryptIfEncrypted(file);
	assert.equal(out.length, 70);
	assert.equal(out[64], 0x42);
	assert.deepEqual(
		Buffer.from(out),
		Buffer.from(body),
		"encrypt is its own inverse (XOR), verified over a full key cycle",
	);
});

test("upstream encrypted fixtures decrypt to their plaintext twins", async () => {
	for (const [enc, plain] of [
		["sample_encrypted.2da", "sample.2da"],
		["sample_encrypted.ids", "sample.ids"],
	]) {
		const encrypted = await oracleBytes(enc);
		const expected = await oracleBytes(plain);
		assert.ok(isEncrypted(encrypted));
		assert.deepEqual(Buffer.from(decryptEncrypted(encrypted)), Buffer.from(expected), enc);
	}
});

test("ResourceScheduler transparently decrypts at the byte boundary", async () => {
	const encrypted = await oracleBytes("sample_encrypted.ids");
	// Plain copy to prove non-encrypted resources still stream unchanged.
	const plain = await oracleBytes("sample.ids");
	const fs = new MemoryFilesystem()
		.addFile("override/sample.ids", encrypted)
		.addFile("override/plain.ids", plain);
	const scheduler = new ResourceScheduler();
	scheduler.addSource(new DirectorySource("Override", fs, "override"));

	const got = await scheduler.getBytes("SAMPLE", extToType("ids"));
	assert.deepEqual(Buffer.from(got), Buffer.from(plain), "scheduler hands out decrypted bytes");
	const text = await scheduler.getText("sample", extToType("ids"));
	assert.ok(text.startsWith("IDS V1.0"), "getText sees plaintext too");
	// Cache must hold decrypted bytes: a second read stays decrypted.
	assert.deepEqual(
		Buffer.from(await scheduler.getBytes("SAMPLE", extToType("ids"))),
		Buffer.from(plain),
	);

	const untouched = await scheduler.getBytes("PLAIN", extToType("ids"));
	assert.deepEqual(Buffer.from(untouched), Buffer.from(plain));
});

test("ResourceScheduler decrypts only IDS/2DA (DataStream::CheckEncrypted callers)", async () => {
	// EE headerless PVRZ-ref TIS arrays may legitimately start with FF FF.
	const bin = Uint8Array.from([0xff, 0xff, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
	const fs = new MemoryFilesystem().addFile("override/ar0001.tis", bin);
	const scheduler = new ResourceScheduler();
	scheduler.addSource(new DirectorySource("Override", fs, "override"));
	const got = await scheduler.getBytes("AR0001", extToType("tis"));
	assert.deepEqual(Buffer.from(got), Buffer.from(bin));
});
