// GemRB port metadata (generated)
// Upstream: core/Streams/DataStream.cpp core/Streams/DataStream.h
// Purpose: DataStream implementation for binary resource stream I/O.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Streams/DataStream.h + DataStream.cpp
// (round 312, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The abstract stream base: Pos/size tracking, the scalar/string/geometry
// read laws, and the IE encryption (0xFFFF marker + 64-byte XOR key). The
// concrete byte transport (Read/Write/Seek) is the subclass's job —
// MemoryStream here; file I/O is the platform adapter's (FileStream seam).
//
// Conventions: strret_t = bytes read, -1 (Error) on failure; NO partial reads
// ("partial reads are evil", MemoryStream.cpp:31). ReadScalar is little-endian
// with sign extension at the source width (ReadScalar<DST,SRC>). The encryption
// key is reused from @grb/core (verified byte-for-byte vs IESDP, encr.js).

import { Point, Region, Size } from "../Region.js";
import { isBigEndian } from "../System/swab.js";
import { GEM_ENCRYPTION_KEY } from "./Encryption.js";

export const GEM_CURRENT_POS = 0;
export const GEM_STREAM_START = 1;
export const GEM_STREAM_END = 2;

export const InvalidPos = -1; // strpos_t(-1) — used as the seek-error sentinel
export const StreamError = -1; // strret_t error sentinel (renamed: Error shadows the global ctor)

/** RTrim whitespace set (String.h:22) — "\n\t\r ", NOT nulls. */
const RTRIM_CHARS = new Set(["\n", "\t", "\r", " "]);

/**
 * DataStream (DataStream.h:57–212). Subclasses implement read/write/seek over
 * their transport; this base carries the shared law.
 */
export class DataStream {
	constructor() {
		this.Pos = 0;
		this.size = 0;
		this.Encrypted = false;
		this.IsDataBigEndian = false;
		this.filename = "";
		this.originalfile = "";
	}

	// --- abstract transport (subclass) ---
	read(_len) {
		throw new Error("DataStream.read is abstract");
	}
	write(_bytes) {
		throw new Error("DataStream.write is abstract");
	}
	seek(_pos, _startpos) {
		throw new Error("DataStream.seek is abstract");
	}
	clone() {
		return null; // DataStream.cpp:148–151 — base returns NULL
	}

	// --- scalars (DataStream.h:82–118) ---

	/** ReadScalar<uint16> — ReadWord. */
	readWord() {
		const b = this.read(2);
		if (b === StreamError || b.length < 2) return StreamError;
		return b[0] | (b[1] << 8);
	}

	/**
	 * ReadScalar<int16> — signed word (sign extension at source width).
	 * Deviation: C++ returns the byte count and writes an out-param; JS returns
	 * the value with null as the error sentinel (a legitimate −1 must not
	 * collide with Error).
	 */
	readWordSigned() {
		const v = this.readWord();
		return v === StreamError ? null : (v << 16) >> 16;
	}

	/** ReadScalar<uint32> — ReadDword. */
	readDword() {
		const b = this.read(4);
		if (b === StreamError || b.length < 4) return StreamError;
		return (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
	}

	/** ReadScalar<int32> — null on error (see readWordSigned). */
	readDwordSigned() {
		const v = this.readDword();
		return v === StreamError ? null : v | 0;
	}

	/** ReadScalar<uint8> — null on error. */
	readByte() {
		const b = this.read(1);
		return b === StreamError || b.length < 1 ? null : b[0];
	}

	/**
	 * ReadScalar<int8> — signed byte (sign extension at source width), the
	 * ieByteSigned reads CREImporter uses for HP/ToHit/APR/saves/resists
	 * (CREImporter.cpp:1299–1321). Null on error (see readWordSigned).
	 */
	readByteSigned() {
		const v = this.readByte();
		return v === null ? null : (v << 24) >> 24;
	}

	/** ReadStrRef — ReadEnum<ieStrRef> (uint32). */
	readStrRef() {
		return this.readDword();
	}

	/** WriteScalar<uint16> — WriteWord (little-endian). */
	writeWord(value) {
		const v = value & 0xffff;
		return this.write(Uint8Array.from([v & 0xff, v >>> 8]));
	}

	/** WriteScalar<uint32> — WriteDword (little-endian). */
	writeDword(value) {
		const v = value >>> 0;
		return this.write(
			Uint8Array.from([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]),
		);
	}

	/** WriteString (DataStream.h:157–161) — the string bytes, no terminator
	 * (the upstream writes end-begin; a ResRef's end is its strlen). */
	writeString(str) {
		const bytes = new Uint8Array(str.length);
		for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
		return this.write(bytes);
	}

	/** WriteFilling (DataStream.cpp:62–74) — write len zero bytes in 256-byte
	 * chunks (save-file padding). verified, unit-tested (streams.test.js). */
	writeFilling(len) {
		const zerobuf = new Uint8Array(256);
		let ret = 0;
		let remaining = len; // C++ decrements its by-value len param; a local keeps that law
		while (remaining >= zerobuf.length) {
			ret += this.write(zerobuf);
			remaining -= zerobuf.length;
		}
		ret += this.write(zerobuf.subarray(0, remaining));
		return ret;
	}

	// --- strings (DataStream.h:140–147) ---

	/**
	 * ReadRTrimString (DataStream.h:142–147) — read len bytes, C-string
	 * terminate at the first NUL (FixedSizeString semantics), then RTrim the
	 * "\n\t\r " set (String.h:89–98). Returns the string or null on Error.
	 */
	readRTrimString(len) {
		const b = this.read(len);
		if (b === StreamError) return null;
		// IE strings are windows-1252 (StringFromCString); NUL-terminate then rtrim.
		const decoded = new TextDecoder("windows-1252").decode(b);
		const nul = decoded.indexOf("\0");
		const s = nul === -1 ? decoded : decoded.slice(0, nul);
		let end = s.length;
		while (end > 0 && RTRIM_CHARS.has(s[end - 1])) end--;
		return s.slice(0, end);
	}

	/** ReadResRef — ReadRTrimString(str, 8). */
	readResRef() {
		return this.readRTrimString(8);
	}

	/** ReadVariable — ReadRTrimString(str, 32). */
	readVariable() {
		return this.readRTrimString(32);
	}

	// --- geometry (DataStream.cpp:78–105) ---

	/** ReadPoint — two ieWordSigned (16-bit coords in the data files). */
	readPoint() {
		const x = this.readWordSigned();
		const y = this.readWordSigned();
		if (x === null || y === null) return null;
		return new Point(x, y);
	}

	/** WritePoint (DataStream.cpp:84–90) — the symmetric writer: two ieWordSigned coords
	 * (wave-16 W16-S1-08; the law had no home, callers wrote two words by hand). Returns the
	 * byte count like upstream's summed strret_t. */
	writePoint(p) {
		return this.writeWord(p.x) + this.writeWord(p.y);
	}

	/** ReadSize — two ieWord (unsigned). */
	readSize() {
		const w = this.readWord();
		const h = this.readWord();
		if (w === StreamError || h === StreamError) return null;
		return new Size(w, h);
	}

	/** ReadRegion (DataStream.cpp:99–108) — asPoints: size is the max coord. */
	readRegion(asPoints = false) {
		const origin = this.readPoint();
		const size = this.readSize();
		if (!origin || !size) return null;
		const r = new Region(origin, size);
		if (asPoints) {
			r.w -= r.x;
			r.h -= r.y;
		}
		return r;
	}

	// --- line reading (DataStream.cpp:107–145) ---

	/**
	 * ReadLine — CRLF law: \r peeks the next char (\n consumes both, else
	 * seeks back 1); lone \n ends; \t becomes space. maxlen 0 → unlimited
	 * (the C++ `i < maxlen - 1` size_t underflow quirk, :120). Returns the
	 * line string, or null at EOF (Error).
	 */
	readLine(maxlen = 0) {
		if (this.Pos >= this.size) return null;
		let buf = "";
		let i = 0;
		const limit = maxlen === 0 ? Infinity : maxlen - 1;
		while (this.Pos < this.size && i < limit) {
			const c = this.read(1);
			if (c === StreamError || c.length < 1) break;
			i += 1;
			let ch = c[0];
			if (ch === 13) {
				// \r
				const n = this.read(1);
				if (n !== StreamError && n.length === 1) {
					i += 1;
					if (n[0] === 10) break; // \r\n
					this.seek(-1, GEM_CURRENT_POS);
					i -= 1;
					break; // lone \r
				}
				break;
			}
			if (ch === 10) break; // \n
			if (ch === 9) ch = 32; // \t → space
			buf += String.fromCharCode(ch);
		}
		return buf;
	}

	// --- position / encryption (DataStream.cpp:13–56) ---

	getPos() {
		return this.Pos;
	}

	getSize() {
		return this.size;
	}

	remains() {
		return this.size - this.Pos;
	}

	rewind() {
		this.seek(this.Encrypted ? 2 : 0, GEM_STREAM_START);
		this.Pos = 0;
	}

	/** CheckEncrypted (DataStream.cpp:19–33) — 0xFFFF marker, size -= 2. */
	checkEncrypted() {
		this.seek(0, GEM_STREAM_START);
		const b = this.read(2);
		const two = b !== StreamError && b.length === 2 ? b[0] | (b[1] << 8) : 0;
		if (two === 0xffff) {
			this.Pos = 0;
			this.Encrypted = true;
			this.size -= 2;
			return true;
		}
		this.seek(0, GEM_STREAM_START);
		this.Encrypted = false;
		return false;
	}

	/** ReadDecrypted (DataStream.cpp:35–39) — XOR key[(Pos+i) & 63]. */
	readDecrypted(buf) {
		for (let i = 0; i < buf.length; i++) {
			buf[i] ^= GEM_ENCRYPTION_KEY[(this.Pos + i) & 63];
		}
		return buf;
	}

	setBigEndianness(isBE) {
		this.IsDataBigEndian = isBE;
	}

	/** NeedEndianSwap (DataStream.cpp:13–16) — host byte order differs from the
	 * data's declared order. verified, unit-tested (streams.test.js). */
	needEndianSwap() {
		return isBigEndian() !== this.IsDataBigEndian;
	}
}
