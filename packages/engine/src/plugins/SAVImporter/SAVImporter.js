// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SAVImporter/SAVImporter.cpp plugins/SAVImporter/SAVImporter.h
// Purpose: SAVImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): SAV decode/encode moved from @grb/core formats/sav.js
// into the engine SAVImporter plugin (GemRB single-file importer location).
// parseSav/serializeSav; core primitives (BinaryReader/ByteWriter/errors) imported
// transitionally. Zero active engine consumers (SaveGame wiring later).

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";
import { ByteWriter, writeFixed } from "./../../core/Streams/ByteWriter.js";

// SPDX-License-Identifier: GPL-2.0-or-later

const SIGNATURE = "SAV V1.0";

function isEntryName(name) {
	// IESDP sav_v1: ASCIIZ. The writer and loader use flat cache filenames
	// (Interface.cpp:3904–3925, SAVImporter.cpp:44–55).
	return name.length > 0 && !/[^ -~]|[/:\\]/.test(name) && name !== "." && name !== "..";
}

/**
 * Index the compressed records without inflating any of them
 * (SAVImporter.cpp:30–55, SaveGameAREExtractor.cpp:112–118).
 * @param {{ name: string, bytes: Uint8Array }} source
 */
export function parseSav({ name, bytes }) {
	const reader = new BinaryReader(bytes, name);
	const signature = reader.readText(8);
	if (signature !== SIGNATURE) {
		throw new UnsupportedFormatError(`Unsupported SAV signature ${JSON.stringify(signature)}`, {
			file: name,
		});
	}
	if (!reader.remaining) throw new BinaryFormatError("SAV archive has no entries", { file: name });
	const entries = new Map();
	while (reader.remaining) {
		const offset = reader.pos;
		const nameLength = reader.readU32();
		const filename = reader.readText(nameLength).slice(0, -1);
		if (!nameLength || bytes[reader.pos - 1] !== 0 || !isEntryName(filename)) {
			throw new BinaryFormatError("Invalid SAV entry filename", { file: name, offset });
		}
		const key = filename.toLowerCase();
		if (entries.has(key)) {
			throw new BinaryFormatError(`Duplicate SAV entry ${filename}`, { file: name, offset });
		}
		const size = reader.readU32();
		const compressedSize = reader.readU32();
		if (!compressedSize) {
			throw new BinaryFormatError(`Missing zlib stream for ${filename}`, { file: name, offset });
		}
		const compressed = reader.readBytes(compressedSize);
		entries.set(key, { size, compressed });
	}
	return {
		names: [...entries.keys()],
		/**
		 * @param {string} filename
		 * @param {import("../resources/contracts.js").CompressionService} compression
		 * @returns {Promise<Uint8Array | null>}
		 */
		async getBytes(filename, compression) {
			const entry = entries.get(filename.toLowerCase());
			if (!entry) return null;
			const data = await compression.inflate(entry.compressed);
			if (data.length !== entry.size) {
				throw new BinaryFormatError(
					`SAV entry ${filename} inflated to ${data.length} bytes, expected ${entry.size}`,
					{ file: name },
				);
			}
			return data;
		},
	};
}

/**
 * Write the SAV record stream in caller-supplied order. Every fresh entry
 * is zlib-compressed, even if the compressed and raw lengths match
 * (SAVImporter.cpp:83–112, ZLibManager.cpp:76–89).
 * @param {ReadonlyArray<{ name: string, bytes: Uint8Array }>} files
 * @param {import("../resources/contracts.js").CompressionService} compression
 * @returns {Promise<Uint8Array>}
 */
export async function serializeSav(files, compression) {
	if (!files.length) throw new BinaryFormatError("SAV archive has no entries");
	if (!compression?.deflate) throw new TypeError("Writing SAV requires a zlib compressor");
	const names = new Set();
	const records = [];
	let size = SIGNATURE.length;
	for (const file of files) {
		if (!isEntryName(file.name)) throw new BinaryFormatError("Invalid SAV entry filename");
		const key = file.name.toLowerCase();
		if (names.has(key)) throw new BinaryFormatError(`Duplicate SAV entry ${file.name}`);
		names.add(key);
		const compressed = await compression.deflate(file.bytes);
		const header = new ByteWriter();
		header.u32(file.name.length + 1);
		writeFixed(header, file.name, file.name.length + 1);
		header.u32(file.bytes.length).u32(compressed.length);
		records.push(header.build(), compressed);
		size += header.size + compressed.length;
	}
	const archive = new Uint8Array(size);
	const header = new ByteWriter();
	writeFixed(header, SIGNATURE, SIGNATURE.length);
	archive.set(header.build());
	let offset = SIGNATURE.length;
	for (const record of records) {
		archive.set(record, offset);
		offset += record.length;
	}
	return archive;
}
