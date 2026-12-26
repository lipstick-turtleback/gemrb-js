// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — a dependency-free Base64 decoder for the
// vendored engine tables (`src/data/`), because hosts may lack `atob`.
/**
 * Minimal Base64 decoding, dependency-free and free of any host API (`atob`
 * is a Web storage-era API the engine must not touch). Only used for the vendored
 * GemRB engine data under `src/data/` — see Resources/game-sources.js.
 * (r1683 W10-SVC-23: the comment still named the deleted `packages/core` package and
 * `resources/unhardcoded-source.js`.)
 *
 * @module core/Resources/base64
 */

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const LOOKUP = new Int8Array(128).fill(-1);
for (let i = 0; i < CHARS.length; i++) LOOKUP[CHARS.charCodeAt(i)] = i;

/**
 * Decode a base64 string (with optional `=` padding) to bytes.
 * Rejects characters outside the alphabet (whitespace tolerated).
 *
 * @param {string} b64
 * @returns {Uint8Array}
 */
export function decodeBase64(b64) {
	const clean = b64.replace(/[\s]/g, "");
	const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
	const body = clean.slice(0, clean.length - pad);
	if (body.length % 4 === 1) throw new Error("base64: truncated input");
	const out = new Uint8Array(
		((body.length / 4) | 0) * 3 +
			(body.length % 4 === 3 ? 2 : body.length % 4 === 2 ? 1 : 0) +
			pad * 0,
	);
	// exact size: 3 bytes per quartet, minus the padding slots
	let o = 0;
	let acc = 0;
	let bits = 0;
	for (let i = 0; i < body.length; i++) {
		const c = LOOKUP[body.charCodeAt(i)];
		if (c < 0 || body.charCodeAt(i) > 127) throw new Error(`base64: invalid character at ${i}`);
		acc = (acc << 6) | c;
		bits += 6;
		if (bits >= 8) {
			bits -= 8;
			out[o++] = (acc >> bits) & 0xff;
		}
	}
	if (o !== out.length) return out.slice(0, o);
	return out;
}

/** Encode bytes to base64 (used by tests/goldens; keeps the pair local). */
export function encodeBase64(bytes) {
	let out = "";
	for (let i = 0; i < bytes.length; i += 3) {
		const b0 = bytes[i];
		const b1 = bytes[i + 1];
		const b2 = bytes[i + 2];
		out += CHARS[b0 >> 2];
		out += CHARS[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
		out += b1 === undefined ? "=" : CHARS[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
		out += b2 === undefined ? "=" : CHARS[b2 & 63];
	}
	return out;
}
