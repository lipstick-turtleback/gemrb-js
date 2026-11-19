// SPDX-License-Identifier: GPL-2.0-or-later

import { BinaryFormatError } from "../errors.js";

// Reverse of the windows-1252 decode used by DataStream::ReadRTrimString: code points that cp1252
// remaps (0x80–0x9F, e.g. U+2013 ← 0x96) must encode back to their original byte, otherwise
// non-ASCII bytes in real data (EE ARE rest-header garbage) do not round-trip.
const CP1252_REVERSE = (() => {
	const dec = new TextDecoder("windows-1252");
	const map = new Map();
	for (let b = 0x80; b <= 0x9f; b++) map.set(dec.decode(Uint8Array.of(b)), b);
	return map;
})();

/** Fixed-width writer helper (ResRefs, char arrays); encodes windows-1252. */
export function writeFixed(w, s, n) {
	const chars = [...s];
	if (chars.length > n) throw new BinaryFormatError(`field too long for ${n}: ${s}`);
	for (const ch of chars) w.u8(CP1252_REVERSE.get(ch) ?? ch.charCodeAt(0) & 0xff);
	w.pad(n - chars.length);
}

/**
 * Little-endian byte sink mirroring the BinaryReader primitives. All Infinity
 * Engine on-disk data is little-endian; signed/unsigned share encoding
 * (two's complement), so i16/u16 and i32/u32 write the same bytes.
 */
export class ByteWriter {
	constructor() {
		/** @type {number[]} */
		this.b = [];
	}
	get size() {
		return this.b.length;
	}
	u8(v) {
		this.b.push(v & 0xff);
		return this;
	}
	/** Signed byte: two's-complement, same single byte as u8 of the wrap. */
	i8(v) {
		return this.u8(v);
	}
	u16(v) {
		return this.u8(v).u8(v >>> 8);
	}
	i16(v) {
		return this.u16(v);
	}
	u32(v) {
		return this.u8(v)
			.u8(v >>> 8)
			.u8(v >>> 16)
			.u8(v >>> 24);
	}
	i32(v) {
		return this.u32(v);
	}
	bytes(data) {
		for (const x of data) this.u8(x);
		return this;
	}
	resRef(s) {
		writeFixed(this, s, 8);
		return this;
	}
	pad(n, fill = 0) {
		for (let i = 0; i < n; i++) this.u8(fill);
		return this;
	}
	build() {
		return Uint8Array.from(this.b);
	}
}
