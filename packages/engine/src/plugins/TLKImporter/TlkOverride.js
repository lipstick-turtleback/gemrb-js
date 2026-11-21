// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TLKImporter/TlkOverride.cpp plugins/TLKImporter/TlkOverride.h
// Purpose: TlkOverride implementation for resource or engine plugin behavior.
// Readiness: 95% (partial) / 100% (verified)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BinaryFormatError } from "../../core/errors.js";
import { ieStrRef } from "../../core/ie_types.js";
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
	constructor(toh, tot, { encoding = "windows-1252", combined = false } = {}) {
		this.version = combined ? 2 : 0;
		this.language = 0;
		this.encoding = encoding;
		this.entries = new Map();
		this.dirty = false;
		this.nextStrRef = null;
		if (!toh) return;
		const header = new MemoryStream("default.toh", toh);
		if (header.size < HEADER_SIZE || header.readDword() !== SIGNATURE)
			throw new BinaryFormatError("Invalid TOH header", { file: "default.toh" });

		// GemRB reads the original TOH/TOT pair. EE's V2 combines the table
		// and string data in one file (NearInfinity: src/org/infinity/resource/to/TohResource.java:60–104,168–186).
		this.version = header.readDword();
		this.language = header.readDword();
		const count = header.readDword();
		const storedOffset = header.readDword();
		const start = this.combined && count ? storedOffset : HEADER_SIZE;
		const entrySize = this.combined ? COMBINED_ENTRY_SIZE : ENTRY_SIZE;
		this.stringsStart = start + count * entrySize;
		if (start < HEADER_SIZE || this.stringsStart > header.size)
			throw new BinaryFormatError("TOH entries are outside the file", { file: "default.toh" });
		if (!this.combined && count && !tot)
			throw new BinaryFormatError("TOH entries require a TOT file", { file: "default.tot" });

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
	}

	get combined() {
		return this.version === 2;
	}

	/** A missing or damaged entry returns null, independently of other strings. */
	resolveAuxString(ref) {
		const entry = this.entries.get(ref);
		const bytes = entry && this.#readBytes(entry);
		return bytes ? new TextDecoder(this.combined ? "utf-8" : this.encoding).decode(bytes) : null;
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

	/** UpdateString and GetNewStrRef (TlkOverride.cpp:111–151,196–248). */
	updateString(requestedRef, text) {
		let ref = requestedRef;
		const existing = this.entries.get(ref);
		if (
			(!existing || existing.offset === INVALID_OFFSET) &&
			!(ref >= ieStrRef.BIO_START && ref <= ieStrRef.BIO_END)
		) {
			if (this.nextStrRef === null) {
				const last = [...this.entries.keys()].findLast((key) => key >= ieStrRef.OVERRIDE_START);
				this.nextStrRef = last === undefined ? ieStrRef.OVERRIDE_START : last + 1;
			}
			while (this.entries.has(this.nextStrRef)) this.nextStrRef++;
			if (this.nextStrRef >= ieStrRef.INVALID) return ieStrRef.INVALID;
			ref = this.nextStrRef++;
		}
		const encoding = this.combined ? "utf-8" : this.encoding;
		const encoded = tlkStringFromString(text, { encoding });
		const bytes = this.combined ? encoded : encoded.subarray(0, 0xffff);
		this.entries.set(ref, { bytes, metadata: this.entries.get(ref)?.metadata });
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
