// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIFImporter/BIFImporter.cpp plugins/BIFImporter/BIFImporter.h
// Purpose: BIFImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError, GEM_ERROR, GEM_OK } from "./../../core/errors.js";
import { GEM_CURRENT_POS, GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import {
	CacheFileStream,
	CachePath,
	cacheCompressedStream,
	openCacheFile,
} from "../../core/Streams/FileCache.js";
import { FileStream } from "../../core/Streams/FileStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { sliceStream } from "../../core/Streams/SlicedStream.js";
import { extractFileFromPath, pathJoin } from "../../core/System/VFS.js";
import { SClassID } from "../../includes/SClassID.js";
import { ZLibManager } from "../ZLibManager/ZLibManager.js";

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
		this.filename = label;
		/** @type {BifFileEntry[]} */
		this.fileEntries = [];
		/** @type {BifTileEntry[]} */
		this.tileEntries = [];
		/** @type {Map<number, BifFileEntry>} keyed by `locator & 0x3fff` */
		this.fileIndex = new Map();
		/** @type {Map<number, BifTileEntry>} keyed by `locator & 0xfc000` (BIFImporter.cpp:137–147 tile match mask) */
		this.tileIndex = new Map();
		this.#readTables(reader);
		/** Underlying byte source for lazy slices: uncompressed readers wrap the whole file. */
		this.reader = reader;
		/**
		 * Lazy mode (`openBifArchive(..., {lazy:true})`): `reader` holds only the header +
		 * entry tables and entry bytes are read from this open file on demand — GemRB seeks
		 * into the BIF per entry (BIFImporter.cpp GetStream) instead of holding the whole
		 * archive (BG2 CHAAnim/CREAnim BIFs are 100+ MB each).
		 * @type {import("../../core/Resources/contracts.js").RandomAccessFile|null}
		 */
		this.file = null;
		/** True once a lazy archive's handle was released (entries unreadable; reopen it). */
		this.closed = false;
	}

	/** Release the lazily-held file handle (no-op for in-memory archives). */
	async close() {
		const f = this.file;
		this.file = null;
		this.closed = Boolean(f);
		await f?.close();
	}

	/** @private */
	#readTables(reader) {
		if (!__checkSig(reader, 0, BIF_SIGNATURE)) {
			throw new BinaryFormatError("Not a BIFFV1 archive", { file: reader.filename, offset: 0 });
		}
		reader.seek(8, GEM_STREAM_START);
		const fileEntryCount = reader.readDword();
		const tileEntryCount = reader.readDword();
		const dataOffset = reader.readDword();

		// Ported from ReadBIF(): an archive with neither table is an error.
		if (fileEntryCount === 0 && tileEntryCount === 0) {
			throw new BinaryFormatError("Archive contains no file or tile entries", {
				file: reader.filename,
			});
		}
		if (
			fileEntryCount > reader.length / BIF_FILE_ENTRY_SIZE ||
			tileEntryCount > reader.length / BIF_TILE_ENTRY_SIZE
		) {
			throw new BinaryFormatError("Entry counts exceed file size", { file: reader.filename });
		}
		// Ported from ReadBIF(): the entry tables are located at the header's
		// foffset field (in real archives usually 20, right after the header);
		// entries' own dataOffset fields are absolute positions in the file.
		reader.seek(dataOffset, GEM_STREAM_START);
		for (let i = 0; i < fileEntryCount; i++) {
			const entry = {
				locator: reader.readDword(),
				dataOffset: reader.readDword(),
				fileSize: reader.readDword(),
				type: reader.readWord(),
				flags: reader.readWord(),
			};
			this.fileEntries.push(entry);
			this.fileIndex.set(entry.locator & BIF_ENTRY_INDEX_MASK, entry);
		}
		for (let i = 0; i < tileEntryCount; i++) {
			const entry = {
				locator: reader.readDword(),
				dataOffset: reader.readDword(),
				tilesCount: reader.readDword(),
				tileSize: reader.readDword(),
				type: reader.readWord(),
				flags: reader.readWord(),
			};
			this.tileEntries.push(entry);
			this.tileIndex.set(entry.locator & 0xfc000, entry);
		}
	}

	/**
	 * Port of BIFImporter::GetStream — file lookup matches the low 14 bits of
	 * the locator; tiles are matched by a masked 18-bit prefix.
	 * @param {number} locator full resource locator from the KEY
	 * @param {number} [type] SClassID (only IE_TIS_CLASS_ID changes lookup)
	 * @returns {Uint8Array|null|Promise<Uint8Array>} raw entry bytes, null when missing
	 *   (a Promise in lazy mode — callers `await` it either way)
	 */
	getEntry(locator, type = 0) {
		const TIS = 0x03eb;
		if (type === TIS) {
			const tile = this.#findTile(locator);
			if (!tile) return null;
			return this.#slice(tile.dataOffset, tile.tilesCount * tile.tileSize);
		}
		const entry = this.fileIndex.get(locator & BIF_ENTRY_INDEX_MASK);
		if (!entry) return null;
		return this.#slice(entry.dataOffset, entry.fileSize);
	}

	/** Zero-copy window (in-memory) or a ranged read of the open file (lazy mode → Promise). */
	#slice(offset, length) {
		if (this.closed) return null;
		if (this.file) return this.file.read(offset, length);
		return this.reader.data.subarray(offset, offset + length);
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
	const fnlen = body.readDword();
	body.seek(body.Pos + fnlen, GEM_STREAM_START);
	const declen = body.readDword();
	const complen = body.readDword();
	const compressed = body.read(complen);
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
	const totalSize = body.readDword();
	const chunks = [];
	let done = 0;
	while (done < totalSize) {
		const declen = body.readDword();
		const complen = body.readDword();
		const data = body.read(complen);
		const chunk = await compression.inflate(data);
		if (chunk.length !== declen) {
			throw new BinaryFormatError(
				`Inflated chunk size ${chunk.length} does not match declared ${declen}`,
				{ file: body.filename },
			);
		}
		chunks.push(chunk);
		done += chunk.length;
	}
	if (done !== totalSize) {
		throw new BinaryFormatError(`Inflated ${done} bytes, BIFC header declared ${totalSize}`, {
			file: body.filename,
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
	const magic = new MemoryStream(file.name, head);
	if (__checkSig(magic, 0, BIF_SIGNATURE)) {
		if (services.lazy) {
			// header (20 B) → entry table location/size → read only [0, tablesEnd)
			const hdr = new MemoryStream(file.name, await file.read(0, 20));
			hdr.seek(8, GEM_STREAM_START);
			const files = hdr.readDword();
			const tiles = hdr.readDword();
			const tablesAt = hdr.readDword();
			const end = Math.min(
				file.size,
				tablesAt + files * BIF_FILE_ENTRY_SIZE + tiles * BIF_TILE_ENTRY_SIZE,
			);
			const archive = new BifArchive(
				new MemoryStream(file.name, await file.read(0, end)),
				file.name,
			);
			archive.file = file;
			return archive;
		}
		const all = await file.read(0, file.size);
		return new BifArchive(new MemoryStream(file.name, all), file.name);
	}
	const isBif = __checkSig(magic, 0, BIF_COMPRESSED_SIGNATURE);
	const isBifc = __checkSig(magic, 0, BIFC_COMPRESSED_SIGNATURE);
	if (!isBif && !isBifc) {
		throw new BinaryFormatError("Unknown BIF signature", { file: file.name, offset: 0 });
	}
	if (!services.compression) {
		throw new BinaryFormatError("Compressed BIF requires a compression service", {
			file: file.name,
		});
	}
	const body = new MemoryStream(file.name, await file.read(8, file.size - 8));
	const inflated = isBifc
		? await inflateMultiChunk(body, services.compression)
		: await inflateSingleChunk(body, services.compression);
	return new BifArchive(new MemoryStream(file.name, inflated), file.name);
}

// --- BIFImporter (BIFImporter.cpp/.h) — the synchronous IndexedArchive plugin -----------------
// Upstream shape: OpenArchive(path) opens the file through the cache (decompressing BIF V1.0 /
// BIFC V1.0 once via CacheCompressedStream), ReadBIF reads both entry tables, GetStream slices one
// entry by locator. KEYImporter creates one per GetStream exactly as upstream; the platform file
// layer (and the in-memory CachePath) keep repeated opens cheap.

function signatureOf(bytes) {
	return bytes === StreamError ? "" : String.fromCharCode(...bytes);
}

export class BIFImporter {
	constructor() {
		/** @type {{resLocator:number,dataOffset:number,fileSize:number,type:number,u1:number}[]} */
		this.fentries = [];
		/** @type {{resLocator:number,dataOffset:number,tilesCount:number,tileSize:number,type:number,u1:number}[]} */
		this.tentries = [];
		this.fentcount = 0;
		this.tentcount = 0;
		this.stream = null;
	}

	/** DecompressBIFC (BIFImporter.cpp:23–61). */
	static decompressBIFC(compressed, path) {
		const comp = new ZLibManager();
		const unCompBifSize = compressed.readDword();
		const out = new CacheFileStream(path);
		out.reserve(unCompBifSize); // port addition: in-memory CachePath sizing (FileCache.js)
		let finalsize = 0;
		while (finalsize < unCompBifSize) {
			compressed.readDword(); // declen
			const complen = compressed.readDword();
			if (comp.decompress(out, compressed, complen) !== GEM_OK) return null;
			finalsize = out.getPos();
		}
		out.close();
		return openCacheFile(path);
	}

	/** DecompressBIF (BIFImporter.cpp:63–74). */
	static decompressBIF(compressed, _path) {
		const fnlen = compressed.readDword();
		compressed.seek(fnlen, GEM_CURRENT_POS);
		compressed.readDword(); // declen
		const complen = compressed.readDword();
		return cacheCompressedStream(compressed, compressed.filename, complen);
	}

	/** OpenArchive (BIFImporter.cpp:76–135). */
	openArchive(path) {
		this.stream = null;
		const cachePath = pathJoin(CachePath, extractFileFromPath(path));
		this.stream = openCacheFile(cachePath);
		if (!this.stream) {
			const file = FileStream.openFile(path);
			if (!file) return GEM_ERROR;
			const sig = signatureOf(file.read(8));
			if (sig === BIF_COMPRESSED_SIGNATURE) {
				this.stream = BIFImporter.decompressBIF(file, cachePath);
			} else if (sig === BIFC_COMPRESSED_SIGNATURE) {
				this.stream = BIFImporter.decompressBIFC(file, cachePath);
			} else if (sig === BIF_SIGNATURE) {
				file.seek(0, GEM_STREAM_START);
				this.stream = file;
			} else {
				return GEM_ERROR;
			}
		}
		if (!this.stream) return GEM_ERROR;
		if (signatureOf(this.stream.read(8)) !== BIF_SIGNATURE) return GEM_ERROR;
		return this.readBIF();
	}

	/** GetStream (BIFImporter.cpp:137–157). */
	getStream(resource, type) {
		if (type === SClassID.IE_TIS_CLASS_ID) {
			const srcResLoc = resource & 0xfc000;
			for (const t of this.tentries) {
				if ((t.resLocator & 0xfc000) === srcResLoc) {
					return sliceStream(this.stream, t.dataOffset, t.tileSize * t.tilesCount);
				}
			}
		} else {
			const srcResLoc = resource & 0x3fff;
			for (const f of this.fentries) {
				if ((f.resLocator & 0x3fff) === srcResLoc) {
					return sliceStream(this.stream, f.dataOffset, f.fileSize);
				}
			}
		}
		return null;
	}

	/** ReadBIF (BIFImporter.cpp:159–188). */
	readBIF() {
		const s = this.stream;
		this.fentcount = s.readDword();
		this.tentcount = s.readDword();
		const foffset = s.readDword();
		s.seek(foffset, GEM_STREAM_START);
		if (this.fentcount === 0 && this.tentcount === 0) return GEM_ERROR;
		const table = s.read(this.fentcount * 16 + this.tentcount * 20);
		if (table === StreamError) return GEM_ERROR;
		const dv = new DataView(table.buffer, table.byteOffset, table.byteLength);
		let o = 0;
		this.fentries = [];
		for (let i = 0; i < this.fentcount; i++, o += 16) {
			this.fentries.push({
				resLocator: dv.getUint32(o, true),
				dataOffset: dv.getUint32(o + 4, true),
				fileSize: dv.getUint32(o + 8, true),
				type: dv.getUint16(o + 12, true),
				u1: dv.getUint16(o + 14, true),
			});
		}
		this.tentries = [];
		for (let i = 0; i < this.tentcount; i++, o += 20) {
			this.tentries.push({
				resLocator: dv.getUint32(o, true),
				dataOffset: dv.getUint32(o + 4, true),
				tilesCount: dv.getUint32(o + 8, true),
				tileSize: dv.getUint32(o + 12, true),
				type: dv.getUint16(o + 16, true),
				u1: dv.getUint16(o + 18, true),
			});
		}
		return GEM_OK;
	}
}
