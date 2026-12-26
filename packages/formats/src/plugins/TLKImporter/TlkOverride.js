// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TLKImporter/TlkOverride.cpp plugins/TLKImporter/TlkOverride.h
// Purpose: TlkOverride implementation for resource or engine plugin behavior.
// Readiness: 97% (partial)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BinaryFormatError } from "../../core/errors.js";
import { ieStrRef } from "../../core/ie_types.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { ByteWriter } from "../../core/Streams/ByteWriter.js";
import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { tlkStringFromString } from "../../core/Strings/StringConversion.js";

const SIGNATURE = 0x204b4c54; // TLK plus space
const HEADER_SIZE = 20; // TlkOverride.h:20
const ENTRY_SIZE = 28; // TlkOverride.h:25–33
const COMBINED_ENTRY_SIZE = 8;
const SEGMENT_SIZE = 512; // TlkOverride.h:19
const SEGMENT_RECORD_SIZE = SEGMENT_SIZE + 12;
const INVALID_OFFSET = 0xffffffff;

/** Save-local talk table. TlkOverride.cpp:19–285. */
export class TlkOverride {
	/**
	 * DEVIATION (decisions.md r1823, recorded against TlkOverride.cpp:163–203,287–337): the port keeps
	 * the live strings in memory and rewrites the TOT **compact** on save (`serializeAux`), instead of
	 * mutating a cache TOT in place through the segment free list. Why the law is preserved: every
	 * reader here follows a live entry's next-pointers only, exactly like `GetLength`/`GetString`
	 * (`:56–109`), and a released segment never sits on a live chain — so a compact file is legal input
	 * and a GemRB-written file reads identically (free segments are simply never visited). The free-list
	 * head stays in the TOT's first dword (`:186–187`), INVALID_OFFSET when the file is compact, which
	 * is what `ClaimFreeSegment` leaves behind when the list is empty. What differs is storage:
	 * a GemRB cache TOT keeps holes, ours never grows one, and an override lives in memory until the
	 * save archive is written instead of being flushed to the cache directory (`GetAuxHdr`/`GetAuxTlk`,
	 * `:287–337` — boot reads the archive's `default.toh`/`default.tot` bytes and Init validates them).
	 */
	constructor(toh, tot, { encoding = "windows-1252", combined = false } = {}) {
		/** `bool CTlkOverride::Init()` result — false leaves an unusable empty table. */
		this.initialized = this.init(toh, tot, { encoding, combined });
	}

	/** Init (TlkOverride.cpp:19–48) — verified, unit-tested (tlk-override.test.js). */
	init(toh, tot, { encoding = "windows-1252", combined = false } = {}) {
		this.version = combined ? 2 : 0;
		this.language = 0;
		this.encoding = encoding;
		this.entries = new Map();
		this.auxCount = 0;
		this.freeOffset = INVALID_OFFSET;
		this.dirty = false;
		this.nextStrRef = null;
		this.closeResources();
		if (!toh) {
			this.data = null;
			Log(
				LogLevel.DEBUG,
				"TLKImporter",
				"No auxiliary TOH supplied; using an empty override table",
			);
			return false;
		}
		const header = new MemoryStream("default.toh", toh);
		if (header.size < HEADER_SIZE || header.readDword() !== SIGNATURE) {
			// TlkOverride.cpp:37–41 — upstream logs this line and returns false; `Init` is a
			// boolean, and a save with a broken TOH simply gets no override table. r1705: the
			// port threw BinaryFormatError here, which no caller of Init expects.
			Log(LogLevel.ERROR, "TLKImporter", "Not a valid TOH file.");
			this.data = null;
			return false;
		}

		// GemRB reads the original TOH/TOT pair. EE's V2 combines the table
		// and string data in one file (NearInfinity: src/org/infinity/resource/to/TohResource.java:60–104,168–186).
		this.version = header.readDword();
		this.language = header.readDword();
		const count = header.readDword();
		this.auxCount = count;
		const storedOffset = header.readDword();
		const start = this.combined && count ? storedOffset : HEADER_SIZE;
		const entrySize = this.combined ? COMBINED_ENTRY_SIZE : ENTRY_SIZE;
		this.stringsStart = start + count * entrySize;
		// Port additions (rule 12): upstream would read past the stream and fail later, so the
		// port refuses here — but it refuses the way Init is allowed to fail, with a named log
		// and false, leaving the caller's empty table in place (r1705).
		if (start < HEADER_SIZE || this.stringsStart > header.size) {
			Log(
				LogLevel.ERROR,
				"TLKImporter",
				"TOH entries are outside the file ({} entries from {}, strings at {}, header {})",
				count,
				start,
				this.stringsStart,
				header.size,
			);
			this.data = null;
			return false;
		}
		if (!this.combined && count && !tot) {
			Log(LogLevel.ERROR, "TLKImporter", "TOH entries require a TOT file");
			this.data = null;
			return false;
		}

		// GetAuxTlk (TlkOverride.cpp:310–337): a TOT whose size is not a whole number of
		// segment records is defective — upstream logs, forgets the count, rewrites the TOH
		// header with AuxCount 0 and starts a fresh empty file. r1690 W10-PLG-15: the port
		// accepted a truncated .tot (the reader's `visited` set kept it from looping, but the
		// half-read segments were served as strings).
		if (!this.combined && count && tot && tot.length % SEGMENT_RECORD_SIZE !== 0) {
			Log(LogLevel.ERROR, "TLKImporter", "Defective default.tot detected. Discarding.");
			this.auxCount = 0;
			this.entries.clear();
			this.data = null;
			this.stringsStart = start;
			return true;
		}

		this.data = this.combined ? toh : tot;
		header.seek(start, GEM_STREAM_START);
		for (let i = 0; i < count; i++) {
			const ref = header.readStrRef();
			const metadata = this.combined ? null : header.read(ENTRY_SIZE - 8);
			const stored = header.readDword();
			const offset = this.combined ? start + stored : stored;
			// LocateString returns the first entry when a ref occurs twice.
			if (!this.entries.has(ref)) this.entries.set(ref, { offset, metadata });
		}
		return true;
	}

	/** CloseResources (TlkOverride.cpp:50–54) — verified, unit-tested (tlk-override.test.js). */
	closeResources() {
		this.data = null;
		this.entries.clear();
	}

	get combined() {
		return this.version === 2;
	}

	/** LocateString (TlkOverride.cpp:251–266) — verified, unit-tested (tlk-override.test.js). */
	locateString(ref) {
		return this.entries.get(ref)?.offset ?? INVALID_OFFSET;
	}

	/** GetLength (TlkOverride.cpp:57–81) — verified, unit-tested (tlk-override.test.js). */
	getLength(offset) {
		if (!this.data) {
			Log(
				LogLevel.DEBUG,
				"TLKImporter",
				"Cannot get override length at {}: resources are closed",
				offset,
			);
			return 0;
		}
		const entry = this.#entryAtOffset(offset);
		const bytes = entry && this.#readBytes(entry);
		return bytes?.length ?? 0;
	}

	/** GetString (TlkOverride.cpp:84–109) — verified, unit-tested (tlk-override.test.js). */
	getString(offset) {
		if (!this.data) {
			Log(
				LogLevel.DEBUG,
				"TLKImporter",
				"Cannot get override string at {}: resources are closed",
				offset,
			);
			return null;
		}
		const entry = this.#entryAtOffset(offset);
		const bytes = entry && this.#readBytes(entry);
		if (!bytes || bytes.length === 0) return null;
		return new TextDecoder(this.combined ? "utf-8" : this.encoding).decode(bytes);
	}

	#entryAtOffset(offset) {
		for (const entry of this.entries.values()) if (entry.offset === offset) return entry;
		return null;
	}

	/** LocateString (TlkOverride.cpp:251–266) — does the aux table hold this
	 * ref? An entry that exists but reads damaged is still "present": upstream
	 * ResolveAuxString then returns an empty string, never null. */
	hasEntry(ref) {
		return this.entries.has(ref);
	}

	/** ResolveAuxString (TlkOverride.cpp:269–284) — upstream returns an EMPTY
	 * string with Length=0 for a missing or damaged entry, never null: a
	 * combined EE override that lacks the ref blanks the string instead of
	 * falling back to the base talk table. */
	resolveAuxString(ref) {
		const entry = this.entries.get(ref);
		const bytes = entry && this.#readBytes(entry);
		return bytes ? new TextDecoder(this.combined ? "utf-8" : this.encoding).decode(bytes) : "";
	}

	#readBytes({ bytes, offset }) {
		if (bytes) return bytes;
		if (!this.combined) return this.#readSegments(offset);
		// NearInfinity: src/org/infinity/resource/to/StringEntry2.java:31–42 (NUL-terminated UTF-8).
		if (offset < this.stringsStart || offset >= this.data.length) return null;
		const end = this.data.indexOf(0, offset);
		if (end < 0) return null;
		return this.data.subarray(offset, end);
	}

	/** TlkOverride.cpp:56–108,269–284. Follow the next pointers in byte order. */
	#readSegments(first) {
		const data = new MemoryStream("default.tot", this.data);
		const visited = new Set();
		const result = new ByteWriter();
		let offset = first;
		while (offset !== INVALID_OFFSET) {
			if (offset + SEGMENT_RECORD_SIZE > data.size || visited.has(offset)) return null;
			visited.add(offset);
			data.seek(offset + 8, GEM_STREAM_START);
			const bytes = data.read(SEGMENT_SIZE);
			offset = data.readDword();
			const final = offset === INVALID_OFFSET;
			// GetLength forces the final segment's last byte to NUL before measuring it.
			const limit = final ? SEGMENT_SIZE - 1 : SEGMENT_SIZE;
			const nul = bytes.indexOf(0);
			const length = nul < 0 ? limit : Math.min(limit, nul);
			result.bytes(bytes.subarray(0, length));
			if (nul >= 0) break;
		}
		return result.build();
	}

	/** GetNextStrRef (TlkOverride.cpp:205–225) — verified, unit-tested (tlk-override.test.js). */
	getNextStrRef() {
		if (this.nextStrRef === null) {
			let last = 0;
			for (const ref of this.entries.keys()) if (ref > last) last = ref;
			this.nextStrRef = Math.max(ieStrRef.OVERRIDE_START, (last + 1) >>> 0);
		}
		while (this.entries.has(this.nextStrRef)) this.nextStrRef++;
		if (this.nextStrRef >= ieStrRef.INVALID) return ieStrRef.INVALID;
		return this.nextStrRef++;
	}

	/** GetNewStrRef (TlkOverride.cpp:227–249) — verified, unit-tested (tlk-override.test.js). */
	getNewStrRef(strref) {
		const ref =
			strref >= ieStrRef.BIO_START && strref <= ieStrRef.BIO_END ? strref : this.getNextStrRef();
		if (ref === ieStrRef.INVALID) return ref;
		if (!this.entries.has(ref)) this.entries.set(ref, { bytes: new Uint8Array(0), metadata: null });
		this.auxCount++;
		return ref;
	}

	/** UpdateString and GetNewStrRef (TlkOverride.cpp:111–151,196–248). */
	updateString(requestedRef, text) {
		let ref = requestedRef;
		let existing = this.entries.get(ref);
		if (
			(!existing || (existing.offset === INVALID_OFFSET && existing.bytes === undefined)) &&
			!(ref >= ieStrRef.BIO_START && ref <= ieStrRef.BIO_END)
		) {
			ref = this.getNewStrRef(ref);
			if (ref === ieStrRef.INVALID) return ref;
			existing = this.entries.get(ref);
		}
		const encoding = this.combined ? "utf-8" : this.encoding;
		const encoded = tlkStringFromString(text, { encoding });
		const bytes = this.combined ? encoded : encoded.subarray(0, 0xffff);
		this.entries.set(ref, { bytes, offset: existing?.offset, metadata: existing?.metadata });
		this.dirty = true;
		return ref;
	}

	/** Write a compact snapshot of the live strings for CompressSave (Interface.cpp:3895–3950). */
	serializeAux() {
		if (!this.dirty) return [];
		const entries = [];
		for (const [ref, entry] of this.entries) {
			const bytes = this.#readBytes(entry);
			if (bytes) entries.push({ ref, bytes, metadata: entry.metadata });
		}
		const toh = new ByteWriter()
			.u32(SIGNATURE)
			.u32(this.version)
			.u32(this.language)
			.u32(entries.length)
			.u32(this.combined ? HEADER_SIZE : 0);
		if (this.combined) {
			let offset = entries.length * COMBINED_ENTRY_SIZE;
			for (const { ref, bytes } of entries) {
				toh.u32(ref).u32(offset);
				offset += bytes.length + 1;
			}
			for (const { bytes } of entries) toh.bytes(bytes).u8(0);
			return [{ name: "default.toh", bytes: toh.build() }];
		}
		const tot = new ByteWriter();
		for (const { ref, bytes, metadata } of entries) {
			toh.u32(ref);
			if (metadata) toh.bytes(metadata);
			else toh.pad(ENTRY_SIZE - 8);
			toh.u32(tot.size);
			// TlkOverride.cpp:111–191. The snapshot contains no free segments.
			// Keep a final NUL even when the text fills an exact multiple of 512.
			let back = INVALID_OFFSET;
			for (let i = 0; i <= bytes.length; i += SEGMENT_SIZE) {
				const offset = tot.size;
				const segment = bytes.subarray(i, i + SEGMENT_SIZE);
				const next =
					i + SEGMENT_SIZE <= bytes.length ? offset + SEGMENT_RECORD_SIZE : INVALID_OFFSET;
				tot.u32(offset === 0 ? INVALID_OFFSET : 0).u32(back);
				tot
					.bytes(segment)
					.pad(SEGMENT_SIZE - segment.length)
					.u32(next);
				back = offset;
			}
		}
		return [
			{ name: "default.tot", bytes: tot.build() },
			{ name: "default.toh", bytes: toh.build() },
		];
	}
}
