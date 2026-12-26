// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createGameSources, decodeAcm, TYPE_BY_EXT } from "@gemrb-js/engine";
import { BinaryFormatError } from "@gemrb-js/formats/core/errors.js";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

test("ACM decodes linear bands and carries inverse-transform history across blocks", () => {
	const bits = [];
	const put = (value, count) => {
		for (let i = 0; i < count; i++) bits.push((value >> i) & 1);
	};
	put(3, 4);
	put(4, 16);
	put(3, 5);
	put(5, 3);
	put(3, 3);
	put(3, 5);
	put(3, 3);
	put(4, 3);
	// Second block has two silent bands. Transform history still rings.
	put(0, 30);
	const bytes = new Uint8Array(14 + Math.ceil(bits.length / 8));
	const header = new DataView(bytes.buffer);
	header.setUint32(0, 0x01032897, true);
	header.setUint32(4, 8, true);
	header.setUint16(8, 1, true);
	header.setUint16(10, 22050, true);
	header.setUint16(12, 0x21, true);
	for (const [i, bit] of bits.entries()) bytes[14 + (i >> 3)] |= bit << (i & 7);
	const sound = decodeAcm({ bytes });
	assert.equal(sound.channels, 1);
	assert.equal(sound.sampleRate, 22050);
	assert.deepEqual([...sound.samples], [2, 6, -4, -2, -2, 0, 0, 0]);
	assert.throws(() => decodeAcm({ bytes: bytes.subarray(0, 20) }), BinaryFormatError);
});

test("BG2 WAVC spell sounds match GemRB's complete PCM output", {
	skip: process.env.GRB_TEST_DATA !== "1" && "requires the BG2 demo disc",
}, async () => {
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler } = await createGameSources(new NodeFilesystem(gamePath), { gamePath });
	// SHA-256 of signed 16-bit little-endian PCM from GemRB's original
	// CValueUnpacker and CSubbandDecoder. No game bytes live in the fixture.
	for (const [name, count, digest] of [
		["EFF_M09", 155834, "b06a8ea58cccb93bf9eadc306c84752ae523903cde597010fd705318159b2feb"],
		["EFF_M08", 95834, "389b7b54cd2af636db9132d5d0b76225a82a1ee85db0f3344880b5d35e454580"],
	]) {
		const bytes = await scheduler.getBytes(name, TYPE_BY_EXT.wav);
		const sound = decodeAcm({ name, bytes });
		assert.equal(sound.channels, 2);
		assert.equal(sound.sampleRate, 22050);
		assert.equal(sound.samples.length, count);
		const pcm = Buffer.alloc(count * 2);
		for (const [i, value] of sound.samples.entries()) pcm.writeInt16LE(value, i * 2);
		assert.equal(createHash("sha256").update(pcm).digest("hex"), digest);
	}
});
