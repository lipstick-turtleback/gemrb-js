// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SAVImporter/SAVImporter.cpp plugins/SAVImporter/SAVImporter.h
// Purpose: SAVImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): SAV decode/encode moved from @grb/core formats/sav.js
// into the engine SAVImporter plugin (GemRB single-file importer location).
// parseSav/serializeSav; core primitives (BinaryReader/ByteWriter/errors) imported
// transitionally.

import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { EXT_BY_TYPE } from "../../core/Resources/resource-types.js";
import { SaveGameAREExtractor } from "../../core/SaveGameAREExtractor.js";
import { ByteWriter, writeFixed } from "../../core/Streams/ByteWriter.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { cacheCompressedStream } from "../../core/Streams/FileCache.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

// BinaryReader->MemoryStream adapters (faithful semantics): checkSignature reads at
// an absolute offset without moving the cursor; readText decodes windows-1252 with no
// NUL handling; slice is a zero-copy bounded window.
const __checkSig = (ms, offset, sig) => {
	if (offset < 0 || offset + sig.length > ms.size) return false;
	for (let i = 0; i < sig.length; i++) if (ms.data[offset + i] !== sig.charCodeAt(i)) return false;
	return true;
};
const __readText = (ms, n) => {
	const b = ms.read(n);
	return b === StreamError ? "" : new TextDecoder("windows-1252").decode(b);
};

// SPDX-License-Identifier: GPL-2.0-or-later

const SIGNATURE = "SAV V1.0";

function isEntryName(name) {
	// IESDP sav_v1: ASCIIZ. The writer and loader use flat cache filenames
	// (Interface.cpp:3904–3925, SAVImporter.cpp:44–55).
	// Port deviation (marked): upstream only checks fnlen==0 and lowercases the
	// name (SAVImporter.cpp:30–55); the printable/":"/duplicate rejection here is
	// stricter than upstream, which loads such archives.
	return name.length > 0 && !/[^ -~]|[/:\\]/.test(name) && name !== "." && name !== "..";
}

/**
 * Index the compressed records without inflating any of them
 * (SAVImporter.cpp:30–55, SaveGameAREExtractor.cpp:112–118).
 * @param {{ name: string, bytes: Uint8Array }} source
 */
export function parseSav({ name, bytes }) {
	const reader = new MemoryStream(name, bytes);
	const signature = __readText(reader, 8);
	if (signature !== SIGNATURE) {
		throw new UnsupportedFormatError(`Unsupported SAV signature ${JSON.stringify(signature)}`, {
			file: name,
		});
	}
	if (!(reader.size - reader.Pos))
		throw new BinaryFormatError("SAV archive has no entries", { file: name });
	const entries = new Map();
	while (reader.size - reader.Pos) {
		const offset = reader.Pos;
		const nameLength = reader.readDword();
		const filename = __readText(reader, nameLength).slice(0, -1);
		if (!nameLength || bytes[reader.Pos - 1] !== 0 || !isEntryName(filename)) {
			// SAVImporter.cpp:32 — rule 12 log at the corrupt-save refusal
			Log(LogLevel.ERROR, "SAVImporter", "Corrupt Save Detected");
			throw new BinaryFormatError("Invalid SAV entry filename", { file: name, offset });
		}
		const key = filename.toLowerCase();
		if (entries.has(key)) {
			// Port deviation (marked): upstream never verifies duplicate names
			throw new BinaryFormatError(`Duplicate SAV entry ${filename}`, { file: name, offset });
		}
		const position = reader.Pos;
		const size = reader.readDword();
		const compressedSize = reader.readDword();
		if (!compressedSize) {
			// Port deviation (marked): upstream never checks complen==0
			throw new BinaryFormatError(`Missing zlib stream for ${filename}`, { file: name, offset });
		}
		const compressed = reader.read(compressedSize);
		entries.set(key, { position, size, compressed });
	}
	const checkedBytes = (filename, entry, data) => {
		// Port deviation (marked): upstream never verifies declen against the
		// inflated size (SAVImporter.cpp:66–74)
		if (data.length !== entry.size) {
			throw new BinaryFormatError(
				`SAV entry ${filename} inflated to ${data.length} bytes, expected ${entry.size}`,
				{ file: name },
			);
		}
		return data;
	};
	return {
		names: [...entries.keys()],
		has: (filename) => entries.has(filename.toLowerCase()),
		/** SAVImporter.cpp:42–49. Retain compressed AREs until Game::LoadMap. */
		createAREExtractor() {
			const extractor = new SaveGameAREExtractor(
				{ getSave: () => new MemoryStream(name, bytes) },
				{ cacheCompressedStream },
			);
			for (const [filename, { position }] of entries) {
				const dot = filename.indexOf(".are");
				if (dot > 0 && dot === filename.length - 4)
					extractor.registerLocation(filename.slice(0, dot), position);
			}
			return extractor;
		},
		getBytesSync(filename, compression) {
			const entry = entries.get(filename.toLowerCase());
			return entry
				? checkedBytes(filename, entry, compression.inflateSync(entry.compressed))
				: null;
		},
		/**
		 * @param {string} filename
		 * @param {import("@gemrb-js/engine/plugins/resources/contracts.js").CompressionService} compression
		 * @returns {Promise<Uint8Array | null>}
		 */
		async getBytes(filename, compression) {
			const entry = entries.get(filename.toLowerCase());
			if (!entry) return null;
			return checkedBytes(filename, entry, await compression.inflate(entry.compressed));
		},
	};
}

/** SAVImporter.cpp:44–55 and SaveGameAREExtractor.cpp:98–127. The resource
 * search can preview retained AREs before Game::LoadMap extracts them to CachePath.
 * Once extracted, the cache file owns the area and may later be removed by SwapoutArea.
 */
export function createSavedResourceSource(archive, compression, extractor) {
	const filename = (ref, type) => {
		const ext = EXT_BY_TYPE[type];
		if (ext === "are" && extractor && !extractor.areLocations.has(ref.toLowerCase())) return null;
		return ext === "are" || ext === "sto" || ext === "wmp" ? `${ref}.${ext}` : null;
	};
	return {
		getDescription: () => "Saved resources",
		hasResource(ref, type) {
			const name = filename(ref, type);
			return name !== null && archive.has(name);
		},
		getResource(ref, type) {
			const name = filename(ref, type);
			const bytes = name && archive.getBytesSync(name, compression);
			return bytes ? new MemoryStream(name, bytes) : null;
		},
	};
}

/** A growable, seekable in-memory output for whole-archive writes. */
class ArchiveBuffer {
	constructor() {
		this.bytes = new Uint8Array(4096);
		this.size = 0;
		this.Pos = 0;
	}

	write(bytes) {
		const end = this.Pos + bytes.length;
		if (end > this.bytes.length) {
			const grown = new Uint8Array(Math.max(end, this.bytes.length * 2));
			grown.set(this.bytes.subarray(0, this.size));
			this.bytes = grown;
		}
		this.bytes.set(bytes, this.Pos);
		this.Pos = end;
		this.size = Math.max(this.size, end);
		return bytes.length;
	}

	writeDword(value) {
		const v = value >>> 0;
		return this.write(Uint8Array.of(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, v >>> 24));
	}

	seek(pos) {
		this.Pos = pos;
		return 0;
	}
}

/**
 * Write a whole SAV in caller-supplied order through CreateArchive/AddToSaveGame. Every
 * entry is zlib-compressed, even if the compressed and raw lengths match
 * (SAVImporter.cpp:57–112, ZLibManager.cpp:76–89).
 * @param {ReadonlyArray<{ name: string, bytes: Uint8Array }>} files
 * @param {import("@gemrb-js/engine/plugins/resources/contracts.js").CompressionService} compression
 * @returns {Promise<Uint8Array>}
 */
export async function serializeSav(files, compression) {
	if (!files.length) throw new BinaryFormatError("SAV archive has no entries");
	if (!compression?.deflateSync) throw new TypeError("Writing SAV requires a zlib compressor");
	const names = new Set();
	const out = new ArchiveBuffer();
	createArchive(out);
	for (const file of files) {
		const key = file.name.toLowerCase();
		if (names.has(key)) throw new BinaryFormatError(`Duplicate SAV entry ${file.name}`);
		names.add(key);
		addToSaveGame(out, file.name, file.bytes, compression);
	}
	return out.bytes.slice(0, out.size);
}

/** CreateArchive (SAVImporter.cpp:72–81). */
export function createArchive(stream) {
	return stream.write(Uint8Array.from(SIGNATURE, (c) => c.charCodeAt(0))) === SIGNATURE.length;
}

/**
 * AddToSaveGame (SAVImporter.cpp:83–112): name, inflated size, a compressed-size
 * placeholder, the zlib stream, then the real compressed size patched in.
 * @param {import("../../core/Streams/DataStream.js").DataStream} stream
 * @param {string} filename
 * @param {Uint8Array} bytes
 * @param {{ deflateSync: (bytes: Uint8Array) => Uint8Array }} compression
 */
export function addToSaveGame(stream, filename, bytes, compression) {
	if (!isEntryName(filename)) throw new BinaryFormatError("Invalid SAV entry filename");
	const name = new ByteWriter();
	writeFixed(name, filename, filename.length + 1);
	stream.writeDword(filename.length + 1);
	stream.write(name.build());
	stream.writeDword(bytes.length);
	const pos = stream.Pos;
	stream.writeDword(0xcdcdcdcd); // placeholder
	const compressed = compression.deflateSync(bytes);
	stream.write(compressed);
	const end = stream.Pos;
	stream.seek(pos, GEM_STREAM_START);
	stream.writeDword(compressed.length);
	stream.seek(end, GEM_STREAM_START);
	return true;
}
