// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PNGImporter/PNGImporter.cpp plugins/PNGImporter/PNGImporter.h
// Purpose: PNGImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into this engine plugin from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError } from "./../../core/errors.js";

// Minimal PNG encoder (RGBA8, non-interlaced). Core stays dependency-free:
// compression is injected so the Node host can use zlib while a browser could
// use CompressionStream. Uncompressed (stored) deflate blocks keep the
// encoder trivially correct; hosts can swap in a real compressor later.
// SPDX-License-Identifier: GPL-2.0-or-later

/** @type {Int32Array | null} */
let crcTable = null;

/** @param {Uint8Array} bytes */
function crc32(bytes) {
	if (!crcTable) {
		crcTable = new Int32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
			crcTable[n] = c;
		}
	}
	let crc = -1;
	for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
	return (crc ^ -1) >>> 0;
}

/** @param {number} a @param {number} b */
function adler32Range(a, b) {
	return (a + b) % 65521;
}

/** zlib wrapper (RFC 1950) around raw deflate data; adler32 covers the *uncompressed* source. */
function zlibWrap(compressed, source) {
	// CMF/FLG: 32K window, deflate, FCHECK makes the pair a multiple of 31.
	const out = new Uint8Array(2 + compressed.length + 4);
	out[0] = 0x78;
	out[1] = 0x01;
	let a = 1;
	let b = 0;
	for (let i = 0; i < source.length; i++) {
		a = adler32Range(a, source[i]);
		b = adler32Range(b, a);
	}
	const adler = ((b << 16) | a) >>> 0;
	out.set(compressed, 2);
	out[compressed.length + 2] = adler >>> 24;
	out[compressed.length + 3] = (adler >>> 16) & 0xff;
	out[compressed.length + 4] = (adler >>> 8) & 0xff;
	out[compressed.length + 5] = adler & 0xff;
	return out;
}

/** Uncompressed DEFLATE blocks (type 0, stored), max 65535 bytes each. */
function storedDeflate(data) {
	const blocks = Math.ceil(data.length / 65535) || 1;
	const out = new Uint8Array(data.length + blocks * 5);
	let p = 0;
	let remaining = data.length;
	while (remaining > 0) {
		const len = Math.min(remaining, 65535);
		const last = remaining - len === 0;
		out[p++] = last ? 1 : 0; // BFINAL, BTYPE=00
		out[p++] = len & 0xff;
		out[p++] = len >>> 8;
		out[p++] = ~len & 0xff;
		out[p++] = (~len >>> 8) & 0xff;
		const src = data.length - remaining;
		out.set(data.subarray(src, src + len), p);
		p += len;
		remaining -= len;
	}
	return out;
}

/**
 * Encode an RGBA8 image as PNG bytes.
 * @param {{width: number, height: number, rgba: Uint8Array}} image
 * @param {{ deflate?(bytes: Uint8Array): Promise<Uint8Array> }} [compression] Optional
 *   zlib-compressed (deflate) service; without it, stored blocks are used.
 * @returns {Promise<Uint8Array>}
 */
export async function encodePng(image, compression) {
	const { width, height, rgba } = image;
	if (width <= 0 || height <= 0 || rgba.length !== width * height * 4) {
		throw new BinaryFormatError(`PNG: ${rgba.length} bytes for ${width}×${height} image`);
	}
	// Scanlines with a filter byte 0 (None) per the PNG spec.
	const raw = new Uint8Array(height * (1 + width * 4));
	for (let y = 0; y < height; y++) {
		const row = y * (1 + width * 4);
		raw[row] = 0;
		raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), row + 1);
	}

	let idat;
	if (compression) {
		idat = await compression.deflate(raw);
	} else {
		idat = zlibWrap(storedDeflate(raw), raw);
	}

	const chunks = [
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", ihdr(width, height)),
		chunk("IDAT", idat),
		chunk("IEND", new Uint8Array(0)),
	];
	const total = chunks.reduce((n, c) => n + c.length, 0);
	const out = new Uint8Array(total);
	let p = 0;
	for (const c of chunks) {
		out.set(c, p);
		p += c.length;
	}
	return out;
}

function ihdr(width, height) {
	const d = new DataView(new ArrayBuffer(13));
	d.setUint32(0, width);
	d.setUint32(4, height);
	d.setUint8(8, 8); // bit depth
	d.setUint8(9, 6); // color type: truecolor + alpha
	d.setUint8(10, 0); // compression
	d.setUint8(11, 0); // filter
	d.setUint8(12, 0); // interlace
	return new Uint8Array(d.buffer);
}

function chunk(type, data) {
	const out = new Uint8Array(12 + data.length);
	const d = new DataView(out.buffer);
	d.setUint32(0, data.length);
	for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
	out.set(data, 8);
	d.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
	return out;
}
