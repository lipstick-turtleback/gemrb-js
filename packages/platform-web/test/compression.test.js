// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib"; // fixture generation only; adapters stay node-free

import { webCompression } from "../src/compression.js";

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
