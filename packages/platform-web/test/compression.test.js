// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib"; // fixture generation only; adapters stay node-free

import { createUnpackedStreams, webCompression } from "../src/compression.js";

test("inflate reads node zlib (RFC 1950) payloads", async () => {
	const text = "The quick brown fox jumps over the lazy pal".repeat(20);
	const zipped = new Uint8Array(deflateSync(new TextEncoder().encode(text)));
	const out = await webCompression.inflate(zipped);
	assert.equal(new TextDecoder().decode(out), text);
});

test("deflate/inflate round-trip", async () => {
	const bytes = new Uint8Array(Array.from({ length: 1024 }, (_, i) => i % 251));
	const out = await webCompression.inflate(await webCompression.deflate(bytes));
	assert.deepEqual(Array.from(out), Array.from(bytes));
});

test("UNPACKAHEAD-1: a stream unpacked ahead is handed over once, and only for the same bytes", async () => {
	const words = (text) => new TextEncoder().encode(text.repeat(50));
	const packed = new Uint8Array(deflateSync(words("harpy ")));
	let asked = 0;
	const streams = createUnpackedStreams(async (bytes) => {
		asked++;
		return webCompression.inflate(bytes);
	});
	assert.equal(streams.take(packed), null);
	await streams.add(packed);
	const other = packed.slice();
	other[3] ^= 1; // the same length and checksum
	assert.equal(streams.take(other), null);
	assert.deepEqual(streams.take(packed.slice()), words("harpy "));
	assert.equal(streams.take(packed), null, "its taker may change it");
	assert.deepEqual([streams.held, asked], [0, 1]);

	await webCompression.unpackAhead(packed);
	assert.deepEqual(webCompression.inflateSyncInfo(packed), {
		out: words("harpy "),
		consumed: packed.length,
	});
	assert.deepEqual(webCompression.inflateSync(packed), words("harpy "), "and without it as before");
});

test("UNPACKAHEAD-1: what nobody takes stays within its budget, and a broken stream is refused", async () => {
	const streams = createUnpackedStreams(async (bytes) => {
		if (!bytes.length) throw new Error("no stream");
		return new Uint8Array(90);
	}, 250);
	const stream = (n) => new Uint8Array(10).fill(n);
	for (let n = 1; n <= 5; n++) await streams.add(stream(n));
	assert.equal(streams.held, 200);
	assert.deepEqual(
		[1, 2, 3, 4, 5].map((n) => Boolean(streams.take(stream(n)))),
		[false, false, false, true, true],
	);
	await assert.rejects(streams.add(new Uint8Array(0)), /no stream/);
	assert.equal(streams.held, 0);
});
