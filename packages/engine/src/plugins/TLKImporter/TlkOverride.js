// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TLKImporter/TlkOverride.cpp plugins/TLKImporter/TlkOverride.h
// Purpose: TlkOverride implementation for resource or engine plugin behavior.
// Readiness: 55% (partial) / 50% (partial)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BinaryFormatError } from "../../core/errors.js";
import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

const HEADER_SIZE = 20; // TlkOverride.h:20
const ENTRY_SIZE = 28; // TlkOverride.h:25–33
const SEGMENT_SIZE = 512; // TlkOverride.h:19
const SEGMENT_RECORD_SIZE = SEGMENT_SIZE + 12;
const INVALID_OFFSET = 0xffffffff;

/** Read a save-local talk table. TlkOverride.cpp:19–47,251–285. */
export class TlkOverride {
	constructor(toh, tot, { encoding = "windows-1252" } = {}) {
		const header = new MemoryStream("default.toh", toh);
		if (header.size < HEADER_SIZE || header.readDword() !== 0x204b4c54 /* TLK */)
			throw new BinaryFormatError("Invalid TOH header", { file: "default.toh" });

		// GemRB reads the original TOH/TOT pair. EE's V2 combines the table
		// and string data in one file (NearInfinity: src/org/infinity/resource/to/TohResource.java:60–104,168–186).
		this.combined = header.readDword() === 2;
		header.readDword(); // language
		const count = header.readDword();
		const storedOffset = header.readDword();
		const start = this.combined && count ? storedOffset : HEADER_SIZE;
		const entrySize = this.combined ? 8 : ENTRY_SIZE;
		this.stringsStart = start + count * entrySize;
		if (start < HEADER_SIZE || this.stringsStart > header.size)
			throw new BinaryFormatError("TOH entries are outside the file", { file: "default.toh" });
		if (!this.combined && count && !tot)
			throw new BinaryFormatError("TOH entries require a TOT file", { file: "default.tot" });

		this.encoding = this.combined ? "utf-8" : encoding;
		this.data = this.combined ? toh : tot;
		this.entries = new Map();
		header.seek(start, GEM_STREAM_START);
		for (let i = 0; i < count; i++) {
			const ref = header.readStrRef();
			header.seek(header.Pos + entrySize - 8, GEM_STREAM_START);
			const offset = header.readDword();
			// LocateString returns the first entry when a ref occurs twice.
			if (!this.entries.has(ref)) this.entries.set(ref, this.combined ? start + offset : offset);
		}
	}

	/** A missing or damaged entry returns null, independently of other strings. */
	resolveAuxString(ref) {
		const offset = this.entries.get(ref);
		if (offset == null) return null;
		if (!this.combined) return this.#readSegments(offset);
		// NearInfinity: src/org/infinity/resource/to/StringEntry2.java:31–42 (NUL-terminated UTF-8).
		if (offset < this.stringsStart || offset >= this.data.length) return null;
		const end = this.data.indexOf(0, offset);
		if (end < 0) return null;
		return new TextDecoder(this.encoding).decode(this.data.subarray(offset, end));
	}

	/** TlkOverride.cpp:56–108,269–284. Follow the next pointers in byte order. */
	#readSegments(first) {
		const data = new MemoryStream("default.tot", this.data);
		const decoder = new TextDecoder(this.encoding);
		const visited = new Set();
		let text = "";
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
			text += decoder.decode(bytes.subarray(0, length), { stream: !final && nul < 0 });
			if (nul >= 0) return text;
		}
		return text;
	}
}
