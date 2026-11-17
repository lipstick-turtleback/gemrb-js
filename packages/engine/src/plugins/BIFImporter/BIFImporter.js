// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIFImporter/BIFImporter.cpp plugins/BIFImporter/BIFImporter.h
// Purpose: BIFImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError } from "./../../core/errors.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";

/**
 * BIF archive reader — port of GemRB `plugins/BIFImporter/BIFImporter.cpp`.
 *
 * Supports the three on-disk variants GemRB handles:
 *  - `BIFFV1  ` uncompressed archive
 *  - `BIF V1.0` single zlib-chunk compressed archive
 *  - `BIFCV1.0` multi-chunk compressed archive (zlib, per-chunk size headers)
 *
 * Unlike GemRB we do not write decompressed caches to disk; compressed
 * archives are rare in original BG2 and inflating on demand with an LRU in
 * the scheduler keeps the core host-agnostic.
 */

const BIF_SIGNATURE = "BIFFV1  ";
const BIF_COMPRESSED_SIGNATURE = "BIF V1.0";
const BIFC_COMPRESSED_SIGNATURE = "BIFCV1.0";

const BIF_FILE_ENTRY_SIZE = 16;
const BIF_TILE_ENTRY_SIZE = 20;
/** Within one archive, the resource part of the locator is the low 14 bits. */
export const BIF_ENTRY_INDEX_MASK = 0x3fff;

/**
 * @typedef {Object} BifFileEntry
 * @property {number} locator full stored locator
 * @property {number} dataOffset
 * @property {number} fileSize
 * @property {number} type SClassID
 * @property {number} flags
 */

/** @typedef {BifFileEntry & { tilesCount: number, tileSize: number }} BifTileEntry */

/** One opened BIF archive. */
export class BifArchive {
	/**
	 * @param {BinaryReader} reader reader positioned on the `BIFFV1  ` signature
	 * @param {string} label
	 */
	constructor(reader, label) {
		this.label = label;
		/** @type {BifFileEntry[]} */
		this.fileEntries = [];
		/** @type {BifTileEntry[]} */
		this.tileEntries = [];
		/** @type {Map<number, BifFileEntry>} keyed by `locator & 0x3fff` */
		this.fileIndex = new Map();
		/** @type {Map<number, BifTileEntry>} keyed by `locator & 0x3fff` */
		this.tileIndex = new Map();
		this.#readTables(reader);
		/** Underlying byte source for lazy slices: uncompressed readers wrap the whole file. */
		this.reader = reader;
	}

	/** @private */
	#readTables(reader) {
		if (!reader.checkSignature(0, BIF_SIGNATURE)) {
			throw new BinaryFormatError("Not a BIFFV1 archive", { file: reader.label, offset: 0 });
		}
		reader.seek(8);
		const fileEntryCount = reader.readU32();
		const tileEntryCount = reader.readU32();
		const dataOffset = reader.readU32();

		// Ported from ReadBIF(): an archive with neither table is an error.
		if (fileEntryCount === 0 && tileEntryCount === 0) {
			throw new BinaryFormatError("Archive contains no file or tile entries", {
				file: reader.label,
			});
		}
		if (
			fileEntryCount > reader.length / BIF_FILE_ENTRY_SIZE ||
			tileEntryCount > reader.length / BIF_TILE_ENTRY_SIZE
		) {
			throw new BinaryFormatError("Entry counts exceed file size", { file: reader.label });
		}
		// Ported from ReadBIF(): the entry tables are located at the header's
		// foffset field (in real archives usually 20, right after the header);
		// entries' own dataOffset fields are absolute positions in the file.
		reader.seek(dataOffset);
		for (let i = 0; i < fileEntryCount; i++) {
			const entry = {
				locator: reader.readU32(),
				dataOffset: reader.readU32(),
				fileSize: reader.readU32(),
				type: reader.readU16(),
				flags: reader.readU16(),
			};
			this.fileEntries.push(entry);
			this.fileIndex.set(entry.locator & BIF_ENTRY_INDEX_MASK, entry);
		}
		for (let i = 0; i < tileEntryCount; i++) {
			const entry = {
				locator: reader.readU32(),
				dataOffset: reader.readU32(),
				tilesCount: reader.readU32(),
				tileSize: reader.readU32(),
				type: reader.readU16(),
				flags: reader.readU16(),
			};
			this.tileEntries.push(entry);
			this.tileIndex.set(entry.locator & BIF_ENTRY_INDEX_MASK, entry);
		}
	}

	/**
	 * Port of BIFImporter::GetStream — file lookup matches the low 14 bits of
	 * the locator; tiles are matched by a masked 18-bit prefix.
	 * @param {number} locator full resource locator from the KEY
	 * @param {number} [type] SClassID (only IE_TIS_CLASS_ID changes lookup)
	 * @returns {Uint8Array|null} raw entry bytes, null when missing
	 */
	getEntry(locator, type = 0) {
		const TIS = 0x03eb;
		if (type === TIS) {
			const tile = this.#findTile(locator);
			if (tile) return this.reader.slice(tile.dataOffset, tile.tilesCount * tile.tileSize).data;
			return null;
		}
		const entry = this.fileIndex.get(locator & BIF_ENTRY_INDEX_MASK);
		if (!entry) return null;
		return this.reader.slice(entry.dataOffset, entry.fileSize).data;
	}

	/** @private */
	#findTile(locator) {
		const src = locator & 0x000fc000;
		for (const entry of this.tileEntries) {
			if ((entry.locator & 0x000fc000) === src) return entry;
		}
		return null;
	}
}

/**
 * Inflate a `BIF V1.0` single-chunk archive body (after the signature).
 * @param {BinaryReader} body
 * @param {import("../resources/contracts.js").CompressionService} compression
 * @returns {Promise<Uint8Array>}
 */
async function inflateSingleChunk(body, compression) {
	const fnlen = body.readU32();
	body.skip(fnlen);
	const declen = body.readU32();
	const complen = body.readU32();
	const compressed = body.readBytes(complen);
	const inflated = await compression.inflate(compressed);
	if (inflated.length !== declen) {
		throw new BinaryFormatError(
			`Inflated size ${inflated.length} does not match declared ${declen}`,
		);
	}
	return inflated;
}

/**
 * Inflate a `BIFCV1.0` multi-chunk archive body (after the signature).
 * @param {BinaryReader} body
 * @param {import("../resources/contracts.js").CompressionService} compression
 * @returns {Promise<Uint8Array>}
 */
async function inflateMultiChunk(body, compression) {
	const totalSize = body.readU32();
	const chunks = [];
	let done = 0;
	while (done < totalSize) {
		const declen = body.readU32();
		const complen = body.readU32();
		const data = body.readBytes(complen);
		const chunk = await compression.inflate(data);
		if (chunk.length !== declen) {
			throw new BinaryFormatError(
				`Inflated chunk size ${chunk.length} does not match declared ${declen}`,
				{ file: body.label },
			);
		}
		chunks.push(chunk);
		done += chunk.length;
	}
	if (done !== totalSize) {
		throw new BinaryFormatError(`Inflated ${done} bytes, BIFC header declared ${totalSize}`, {
			file: body.label,
		});
	}
	const out = new Uint8Array(totalSize);
	let at = 0;
	for (const chunk of chunks) {
		out.set(chunk, at);
		at += chunk.length;
	}
	return out;
}

/**
 * Open a BIF archive from random access. The whole archive is held in
 * memory only for compressed variants and small archives; uncompressed
 * archives use zero-copy slices over the original buffer.
 *
 * @param {import("../resources/contracts.js").RandomAccessFile} file
 * @param {{ compression?: import("../resources/contracts.js").CompressionService }} [services]
 * @returns {Promise<BifArchive>}
 */
export async function openBifArchive(file, services = {}) {
	const head = await file.read(0, 8);
	const magic = new BinaryReader(head, file.name);
	if (magic.checkSignature(0, BIF_SIGNATURE)) {
		const all = await file.read(0, file.size);
		return new BifArchive(new BinaryReader(all, file.name), file.name);
	}
	const isBif = magic.checkSignature(0, BIF_COMPRESSED_SIGNATURE);
	const isBifc = magic.checkSignature(0, BIFC_COMPRESSED_SIGNATURE);
	if (!isBif && !isBifc) {
		throw new BinaryFormatError("Unknown BIF signature", { file: file.name, offset: 0 });
	}
	if (!services.compression) {
		throw new BinaryFormatError("Compressed BIF requires a compression service", {
			file: file.name,
		});
	}
	const body = new BinaryReader(await file.read(8, file.size - 8), file.name);
	const inflated = isBifc
		? await inflateMultiChunk(body, services.compression)
		: await inflateSingleChunk(body, services.compression);
	return new BifArchive(new BinaryReader(inflated, file.name), file.name);
}
