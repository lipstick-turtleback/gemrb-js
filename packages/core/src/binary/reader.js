/**
 * Bounds-checked little-endian binary reader over a Uint8Array.
 *
 * Port-level replacement for GemRB's `DataStream` read primitives
 * (`Read`, `ReadWord`, `ReadDword`, `ReadResRef`, …) with the critical
 * difference that every access is bounds-checked (the C++ stream returns
 * errors the callers often ignore).
 *
 * All Infinity Engine data is little-endian.
 */

import { BinaryFormatError } from "./../../../engine/src/core/errors.js";

/** Text decoding for original (non-EE) game data: Windows-1252. */
const WINDOWS_1252 = "windows-1252";

/**
 * @param {string} label
 * @returns {TextDecoder}
 */
let decoderCache;
function textDecoder() {
	decoderCache ??= new TextDecoder(WINDOWS_1252, { fatal: false });
	return decoderCache;
}

export class BinaryReader {
	/**
	 * @param {Uint8Array} data
	 * @param {string} [label] shown in errors (file name or resource id)
	 */
	constructor(data, label = "<memory>") {
		if (!(data instanceof Uint8Array)) {
			throw new TypeError("BinaryReader requires a Uint8Array");
		}
		this.data = data;
		this.label = label;
		this.pos = 0;
	}

	get length() {
		return this.data.length;
	}

	get remaining() {
		return this.data.length - this.pos;
	}

	/** @param {number} value 0-based absolute offset */
	seek(value) {
		this.assertRange(value, 0, "seek");
		this.pos = value;
		return this;
	}

	/** @param {number} n */
	skip(n) {
		return this.seek(this.pos + n);
	}

	/** @private */
	assertRange(offset, size, what) {
		if (size < 0 || offset < 0 || offset + size > this.data.length) {
			throw new BinaryFormatError(
				`${what}: reads ${size} byte(s) beyond end of data (${this.data.length} total)`,
				{ file: this.label, offset },
			);
		}
	}

	/**
	 * Read an unsigned byte.
	 * @returns {number}
	 */
	readU8() {
		this.assertRange(this.pos, 1, "readU8");
		return this.data[this.pos++];
	}

	/**
	 * Read an unsigned 16-bit little-endian integer.
	 * @returns {number}
	 */
	readU16() {
		this.assertRange(this.pos, 2, "readU16");
		const v = this.data[this.pos] | (this.data[this.pos + 1] << 8);
		this.pos += 2;
		return v >>> 0;
	}

	/**
	 * Read an unsigned 32-bit little-endian integer (always >= 0).
	 * @returns {number}
	 */
	readU32() {
		this.assertRange(this.pos, 4, "readU32");
		const d = this.data;
		const i = this.pos;
		const v = d[i] | (d[i + 1] << 8) | (d[i + 2] << 16) | (d[i + 3] << 24);
		this.pos += 4;
		return v >>> 0;
	}

	/**
	 * Read a signed 8-bit integer.
	 * @returns {number}
	 */
	readI8() {
		const v = this.readU8();
		return v > 0x7f ? v - 0x100 : v;
	}

	/**
	 * Read a signed 16-bit little-endian integer.
	 * @returns {number}
	 */
	readI16() {
		const v = this.readU16();
		return v > 0x7fff ? v - 0x10000 : v;
	}

	/**
	 * Read a signed 32-bit little-endian integer.
	 * @returns {number}
	 */
	readI32() {
		const v = this.readU32();
		return v > 0x7fffffff ? v - 0x100000000 : v;
	}

	/**
	 * Read raw bytes without copying when possible.
	 * @param {number} n
	 * @returns {Uint8Array} view into the underlying buffer
	 */
	readBytes(n) {
		this.assertRange(this.pos, n, "readBytes");
		const out = this.data.subarray(this.pos, this.pos + n);
		this.pos += n;
		return out;
	}

	/**
	 * Read `n` bytes and interpret as a fixed char array, truncating at the
	 * first NUL byte — GemRB's `ReadResRef` semantics.
	 * @param {number} n
	 * @returns {string}
	 */
	readFixed(n) {
		const raw = textDecoder().decode(this.readBytes(n));
		const nul = raw.indexOf("\0");
		return nul === -1 ? raw : raw.slice(0, nul);
	}

	/**
	 * Read an 8-character ResRef (case preserved; normalization is the
	 * caller's job so round-tripping names stay lossless).
	 * @returns {string}
	 */
	readResRef() {
		return this.readFixed(8);
	}

	/**
	 * Read exactly `n` bytes as windows-1252 text without NUL handling
	 * (TLK strings, embedded blocks).
	 * @param {number} n
	 * @returns {string}
	 */
	readText(n) {
		return textDecoder().decode(this.readBytes(n));
	}

	/**
	 * Verify an ASCII signature at an absolute offset and return whether it
	 * matches. Leaves the cursor unchanged.
	 * @param {number} offset
	 * @param {string} signature ASCII, exact length compared
	 * @returns {boolean}
	 */
	checkSignature(offset, signature) {
		const bytes = signature.length;
		if (offset < 0 || offset + bytes > this.data.length) return false;
		for (let i = 0; i < bytes; i++) {
			if (this.data[offset + i] !== signature.charCodeAt(i)) return false;
		}
		return true;
	}

	/**
	 * Return a new reader over a bounded window of the same buffer (zero copy).
	 * @param {number} offset
	 * @param {number} size
	 * @param {string} [label]
	 */
	slice(offset, size, label = this.label) {
		this.assertRange(offset, size, "slice");
		return new BinaryReader(this.data.subarray(offset, offset + size), label);
	}
}
