// SPDX-License-Identifier: GPL-2.0-or-later
// r2323 (audit-platform-portability-2026-12-12): the same engine call answers alike on
// every host — the web zlib codec reports consumed input as Node's does (UNI-4), and the
// HTTP listing failure is logged (UNI-5).
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib"; // fixtures and the Node reference only

import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { adler32, webCompression } from "../src/compression.js";

const enc = (s) => new TextEncoder().encode(s);
const z = (bytes) => new Uint8Array(deflateSync(bytes));
const cat = (...parts) => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
};

test("UNI-4: adler32 matches the zlib trailer", () => {
	for (const text of ["", "a", "Wikipedia", "x".repeat(70000)]) {
		const stream = z(enc(text));
		const tail = stream.subarray(stream.length - 4);
		const want = ((tail[0] << 24) | (tail[1] << 16) | (tail[2] << 8) | tail[3]) >>> 0;
		assert.equal(adler32(enc(text)), want, `adler32 of ${text.length} bytes`);
	}
});

test("UNI-4: web inflateSyncInfo reports the consumed input exactly as Node", () => {
	const a = z(enc("hello hello hello world ".repeat(50)));
	const b = z(enc("second chunk"));
	const cases = {
		exact: a,
		padded: cat(a, new Uint8Array([0, 0, 0, 0, 0, 0, 0])),
		"two streams": cat(a, b),
		"one trailing byte": cat(a, new Uint8Array([9])),
		empty: z(new Uint8Array(0)),
		"empty + pad": cat(z(new Uint8Array(0)), new Uint8Array(3)),
	};
	for (const [name, input] of Object.entries(cases)) {
		const web = webCompression.inflateSyncInfo(input);
		const node = nodeCompression.inflateSyncInfo(input);
		assert.equal(web.consumed, node.consumed, `${name}: consumed`);
		assert.deepEqual([...web.out], [...node.out], `${name}: output`);
	}
});

/**
 * A payload that carries its own Adler-32 at bytes 10..13, so a stored-block zlib stream of it
 * has a trailer look-alike before the real trailer. Adler-32 is a = 1 + Σbytes and
 * b = n + Σ(n−i)·bytes[i] (mod 65521): fix the four trailer bytes, spread the rest so Σ is
 * right, then move single units between free bytes (each move from i to j>i lowers the
 * weighted sum by j−i, Σ unchanged) until b is right. Bounded: at most 4096 moves.
 */
function selfTrailingPayload() {
	const n = 64;
	const [ta, tb] = [0x0a0b, 0x1234];
	const payload = new Uint8Array(n);
	payload.set([tb >> 8, tb & 0xff, ta >> 8, ta & 0xff], 10);
	const free = [...Array(n).keys()].filter((i) => i < 10 || i > 13);
	let rest = ta - 1 - (tb >> 8) - (tb & 0xff) - (ta >> 8) - (ta & 0xff);
	for (const [k, i] of free.entries()) {
		payload[i] = Math.floor(rest / (free.length - k));
		rest -= payload[i];
	}
	const weighted = () => {
		let w = n;
		for (let i = 0; i < n; i++) w += (n - i) * payload[i];
		return w % 65521;
	};
	for (let moves = 0; moves < 4096; moves++) {
		const over = (weighted() - tb + 65521) % 65521;
		if (over === 0) return payload;
		// lower the weighted sum by min(over, 53): move a unit from free[0] up to a later byte
		const step = Math.min(over, free[free.length - 1] - free[0]);
		const from = free.find((i) => payload[i] > 0);
		const to = free.find((i) => i - from === step) ?? free[free.length - 1];
		payload[from]--;
		payload[to]++;
	}
	throw new Error("no self-trailing payload within the move bound");
}

test("UNI-4: a trailer look-alike inside the data is skipped, the scan stays bounded", () => {
	const payload = selfTrailingPayload();
	const sum = adler32(payload);
	assert.deepEqual(
		[...payload.subarray(10, 14)],
		[sum >>> 24, (sum >>> 16) & 0xff, (sum >>> 8) & 0xff, sum & 0xff],
		"the payload holds its own trailer",
	);
	const stream = new Uint8Array(deflateSync(payload, { level: 0 })); // stored: bytes verbatim
	const input = cat(stream, new Uint8Array([1, 2, 3]));
	const warnings = [];
	const warn = console.warn;
	console.warn = (msg) => warnings.push(msg);
	try {
		const web = webCompression.inflateSyncInfo(input);
		assert.equal(web.consumed, stream.length);
		assert.equal(web.consumed, nodeCompression.inflateSyncInfo(input).consumed);
	} finally {
		console.warn = warn;
	}
	assert.equal(warnings.length, 1, "the rejected look-alike is reported");
	assert.match(warnings[0], /look-alike at byte \d+ of \d+/);
});

test("UNI-5: an HTTP error on an async listing is logged, not an empty folder", async (t) => {
	const { HttpFilesystem } = await import("../src/http-filesystem.js");
	const prev = globalThis.fetch;
	t.after(() => {
		globalThis.fetch = prev;
	});
	globalThis.fetch = async () => ({ ok: false, status: 503 });
	const logs = [];
	const fs = new HttpFilesystem("/game", { log: (level, msg) => logs.push([level, msg]) });
	assert.deepEqual(await fs.list("data"), []);
	assert.deepEqual(logs, [["warning", "directory listing data returned HTTP 503"]]);
});
