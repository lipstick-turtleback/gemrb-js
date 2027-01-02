// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Browser CompressionService adapter. `DecompressionStream("deflate")` is
 * zlib RFC 1950 — the wrapper GemRB's compression plugin uses for BIF/MOSCV1
 * payloads; the Node adapter documents the same contract.
 *
 * `inflateSync`/`deflateSync` are the synchronous zlib codec the engine's ZLibManager uses
 * (GemRB links zlib and inflates in-line); browsers have no sync zlib, so fflate supplies it.
 * What a host has had unpacked ahead (`unpackAhead`) is handed over instead, without work.
 *
 * @module compression
 */

import { unzlibSync, zlibSync } from "fflate";

/** Adler-32 of `bytes` (RFC 1950 §8.2), the zlib stream trailer. */
export function adler32(bytes) {
	let a = 1;
	let b = 0;
	// 5552 is zlib's NMAX: the largest run before the sums must be reduced mod 65521.
	for (let i = 0; i < bytes.length; ) {
		const end = Math.min(i + 5552, bytes.length);
		for (; i < end; i++) {
			a += bytes[i];
			b += a;
		}
		a %= 65521;
		b %= 65521;
	}
	return ((b << 16) | a) >>> 0;
}

/** True when the big-endian Adler-32 `sum` sits at `at` in `bytes`. */
function trailerAt(bytes, at, sum) {
	return (
		bytes[at] === sum >>> 24 &&
		bytes[at + 1] === ((sum >>> 16) & 0xff) &&
		bytes[at + 2] === ((sum >>> 8) & 0xff) &&
		bytes[at + 3] === (sum & 0xff)
	);
}

/** The most that waits unpacked to be taken; the longest unasked goes first. */
const MOST_AHEAD = 32 * 1024 * 1024;

/**
 * Streams unpacked ahead of their use (UNPACKAHEAD-1), each given away once: its taker may change the bytes.
 * @param {(bytes: Uint8Array) => Promise<Uint8Array>} inflate
 */
export function createUnpackedStreams(inflate, budget = MOST_AHEAD) {
	/** @type {Map<string, {packed: Uint8Array, out: Uint8Array}>} by length and checksum of the packed stream */
	const ready = new Map();
	let held = 0;
	const nameOf = (packed) => `${packed.length}:${packed.subarray(-4).join()}`;
	const sizeOf = ({ packed, out }) => packed.length + out.length;
	const drop = (name) => {
		const entry = ready.get(name);
		if (!entry) return;
		held -= sizeOf(entry);
		ready.delete(name);
	};
	return {
		/** @param {Uint8Array} packed a whole zlib stream, which nobody changes afterwards */
		async add(packed) {
			const entry = { packed, out: await inflate(packed) };
			const name = nameOf(packed);
			drop(name);
			ready.set(name, entry);
			held += sizeOf(entry);
			for (const oldest of ready.keys()) {
				if (held <= budget) break;
				drop(oldest);
			}
		},
		/** The unpacked bytes of this very stream, or null. */
		take(packed) {
			const name = nameOf(packed);
			const entry = ready.get(name);
			if (!entry?.packed.every((byte, i) => byte === packed[i])) return null;
			drop(name);
			return entry.out;
		},
		get held() {
			return held;
		},
	};
}

/** `DecompressionStream` works on a thread of the browser's own. */
async function inflate(bytes) {
	const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

const unpacked = createUnpackedStreams(inflate);
const unzlib = (bytes) => unpacked.take(bytes) ?? unzlibSync(bytes);

/**
 * @implements {import("@gemrb-js/formats/core/Resources/contracts.js").CompressionService}
 */
export const webCompression = {
	/** Unpack a stream away from the page's thread, for the `inflateSync` that will ask for it. */
	unpackAhead: unpacked.add,
	inflateSync(bytes) {
		return unzlib(bytes);
	},
	/**
	 * Inflate plus the input bytes the zlib stream used, as the Node adapter reports
	 * (zlib's avail_in at Z_STREAM_END), so ZLibManager can seek a padded chunk's tail back
	 * (ZLibManager.cpp:67–68). fflate stops at the stream end but does not say where it
	 * was, so this finds the end from the stream's own Adler-32 trailer: the input end when
	 * it carries the trailer (the common case, no extra work); otherwise the first trailer
	 * match whose prefix inflates to the same output. The scan visits each input offset at
	 * most once (rule 21). Audit-platform-portability UNI-4.
	 * @param {Uint8Array} bytes
	 * @returns {{ out: Uint8Array, consumed: number }}
	 */
	inflateSyncInfo(bytes) {
		const out = unzlib(bytes);
		const sum = adler32(out);
		const n = bytes.length;
		if (n >= 6 && trailerAt(bytes, n - 4, sum)) return { out, consumed: n };
		// header (2) + at least one deflate byte before a trailer
		for (let at = 3; at + 4 < n; at++) {
			if (!trailerAt(bytes, at, sum)) continue;
			try {
				if (unzlibSync(bytes.subarray(0, at + 4)).length === out.length) {
					return { out, consumed: at + 4 };
				}
			} catch (err) {
				// A trailer-shaped run inside the deflate data (about 2^-32 per offset): the
				// scan goes on to the real trailer. Rare enough to say so (rule 12).
				console.warn(
					`zlib: Adler-32 look-alike at byte ${at} of ${n} is not the stream end (${err?.message ?? err})`,
				);
			}
		}
		// No trailer matched: the stream was cut before its Adler-32 (fflate does not check
		// it), so nothing after it is left to seek back.
		return { out, consumed: n };
	},
	deflateSync(bytes) {
		return zlibSync(bytes);
	},
	inflate,
	async deflate(bytes) {
		const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	},
};
