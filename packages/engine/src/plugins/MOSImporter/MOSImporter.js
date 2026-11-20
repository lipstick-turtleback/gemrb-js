// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MOSImporter/MOSImporter.cpp plugins/MOSImporter/MOSImporter.h
// Purpose: MOSImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): MOS decode folded into this engine plugin ---
// Moved from @grb/core formats/mos.js. Uses the canonical engine Palette
// (core/Palette.js, Color-array per Palette.h). BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { Palette } from "../../core/Palette.js";
import { TYPE_BY_EXT } from "../../core/Resources/resource-types.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { decodePvrzRgba, parsePvrz } from "../PVRZImporter/PVRZImporter.js";

// Check the signature without moving the stream cursor.
const __checkSig = (ms, offset, sig) => {
	if (offset < 0 || offset + sig.length > ms.size) return false;
	for (let i = 0; i < sig.length; i++) if (ms.data[offset + i] !== sig.charCodeAt(i)) return false;
	return true;
};
const __readText = (ms, n) => {
	const b = ms.read(n);
	return b === StreamError ? "" : new TextDecoder("windows-1252").decode(b);
};

const MOS_V1 = "MOS V1  ";
const MOS_V2 = "MOS V2  ";
const MOS_C1 = "MOSCV1  ";
const HEADER_SIZE = 24;
const V2_BLOCK_SIZE = 28;

/**
 * @typedef {object} MosOptions
 * @property {Partial<Pick<import("../../core/Resources/contracts.js").CompressionService, "inflate" | "inflateSync">>} [compression]
 * @property {Pick<import("../../core/Resources/game-sources.js").ResourceBytes, "getBytesSync">} [scheduler]
 */

/**
 * A parsed MOS bitmap. V1 assembles a paletted image from 64×64 blocks, each
 * with its own palette; V2 (EE) assembles rectangles from shared PVRZ pages.
 */
export class Mos {
	/**
	 * @param {string} name
	 * @param {"V1" | "V2"} version
	 * @param {number} width
	 * @param {number} height
	 * @param {number} cols Block columns (V1).
	 * @param {number} rows Block rows (V1).
	 * @param {number} palOffset Palette table start (V1).
	 * @param {Uint8Array} data The (possibly decompressed) MOS stream.
	 * @param {({blockCount: number, blockOffset: number} & MosOptions) | null} [v2]
	 */
	constructor(name, version, width, height, cols, rows, palOffset, data, v2 = null) {
		this.name = name;
		this.version = version;
		this.width = width;
		this.height = height;
		this.cols = cols;
		this.rows = rows;
		this.palOffset = palOffset;
		this.data = data;
		this.v2 = v2;
	}

	/**
	 * Assemble the whole image.
	 * @returns {{width: number, height: number, rgba: Uint8Array}}
	 */
	decode() {
		if (this.version === "V2") return this.#decodeV2();
		const { width: w, height: h, cols, rows, palOffset, data } = this;
		const reader = new MemoryStream(this.name, data);
		const rgba = new Uint8Array(w * h * 4);
		const blockDataStart = palOffset + rows * cols * 1024 + rows * cols * 4;

		for (let by = 0; by < rows; by++) {
			const bh = by === rows - 1 ? (h % 64 === 0 ? 64 : h % 64) : 64;
			for (let bx = 0; bx < cols; bx++) {
				const bw = bx === cols - 1 ? (w % 64 === 0 ? 64 : w % 64) : 64;
				const blockIdx = by * cols + bx;

				reader.seek(palOffset + blockIdx * 1024, GEM_STREAM_START);
				const palette = Palette.fromBGRA(reader.read(1024));

				reader.seek(palOffset + rows * cols * 1024 + blockIdx * 4, GEM_STREAM_START);
				const blockOffset = reader.readDword();

				reader.seek(blockDataStart + blockOffset, GEM_STREAM_START);
				const pixels = reader.read(bw * bh);

				const pal = palette.rgbaBytes();
				for (let y = 0; y < bh; y++) {
					const destRow = ((by * 64 + y) * w + bx * 64) * 4;
					const srcRow = y * bw;
					for (let x = 0; x < bw; x++) {
						const p = pixels[srcRow + x] * 4;
						const d = destRow + x * 4;
						rgba[d] = pal[p];
						rgba[d + 1] = pal[p + 1];
						rgba[d + 2] = pal[p + 2];
						// MOSImporter.cpp:164–170 applies a pure-green color key.
						rgba[d + 3] = pal[p] === 0 && pal[p + 1] === 255 && pal[p + 2] === 0 ? 0 : 255;
					}
				}
			}
		}
		return { width: w, height: h, rgba };
	}

	/** MOSImporter.cpp:47–75,86–110 — assemble page rectangles in file order. */
	#decodeV2() {
		const { name, width, height, data, v2 } = this;
		if (!v2 || (v2.blockCount && !v2.scheduler)) {
			throw new UnsupportedFormatError("MOS V2 decoding needs a PVRZ resource source", {
				file: name,
			});
		}
		const { blockCount, blockOffset, scheduler, compression } = v2;
		const rgba = new Uint8Array(width * height * 4);
		const reader = new MemoryStream(name, data);
		reader.seek(blockOffset, GEM_STREAM_START);
		let lastPage = -1;
		let pvrz;
		for (let i = 0; i < blockCount; i++) {
			const offset = reader.Pos;
			const page = reader.readDword();
			const x = reader.readDwordSigned();
			const y = reader.readDwordSigned();
			const w = reader.readDwordSigned();
			const h = reader.readDwordSigned();
			const destX = reader.readDwordSigned();
			const destY = reader.readDwordSigned();
			if (w === 0 || h === 0) continue; // PVRZImporter.cpp:112–114 returns no sprite.
			if (w < 0 || h < 0 || destX < 0 || destX + w > width || destY < 0 || destY + h > height) {
				throw new BinaryFormatError("MOS V2 block exceeds bitmap bounds", { file: name, offset });
			}
			if (page !== lastPage) {
				const ref = `mos${String(page).padStart(4, "0")}`;
				const bytes = scheduler.getBytesSync(ref, TYPE_BY_EXT.pvrz);
				// MOSImporter.cpp:53–57 assumes the page exists. Report a missing page as an import error.
				if (!bytes) throw new BinaryFormatError(`Missing PVRZ page ${ref}`, { file: name, offset });
				pvrz = parsePvrz(bytes, { compression });
				lastPage = page;
			}
			const block = decodePvrzRgba(pvrz, { x, y, w, h });
			const rowBytes = w * 4;
			for (let row = 0; row < h; row++) {
				const dest = ((destY + row) * width + destX) * 4;
				rgba.set(block.subarray(row * rowBytes, (row + 1) * rowBytes), dest);
			}
		}
		return { width, height, rgba };
	}
}

/**
 * Parse a MOS from its bytes, transparently inflating MOSCV1 containers.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {MosOptions} [options]
 * @returns {Promise<Mos>}
 */
export async function parseMos(resource, options = {}) {
	const { name, bytes } = resource;
	let data = bytes;
	const head = new MemoryStream(name, data);
	if (__checkSig(head, 0, MOS_C1)) {
		const { compression } = options;
		if (!compression?.inflate) {
			throw new UnsupportedFormatError("Compressed MOS (MOSCV1) needs a CompressionService");
		}
		// MOSCV1: signature, u32 compressed size, then a zlib stream to EOF.
		data = await compression.inflate(bytes.subarray(8 + 4));
	}

	const reader = new MemoryStream(name, data);
	const isV1 = __checkSig(reader, 0, MOS_V1);
	const isV2 = __checkSig(reader, 0, MOS_V2);
	if ((isV1 || isV2) && data.length < HEADER_SIZE) {
		throw new BinaryFormatError("Truncated MOS header", { file: name });
	}
	if (isV1) {
		reader.seek(8, GEM_STREAM_START);
		const width = reader.readWord();
		const height = reader.readWord();
		const cols = reader.readWord();
		const rows = reader.readWord();
		reader.readDword(); // BlockSize (always 64 in shipped data)
		const palOffset = reader.readDword();
		const need = palOffset + rows * cols * 1024 + rows * cols * 4;
		if (palOffset === 0 || need > data.length) {
			throw new BinaryFormatError(
				`MOS block tables (need ${need} bytes) exceed file size ${data.length}`,
				{ file: name, offset: palOffset },
			);
		}
		return new Mos(name, "V1", width, height, cols, rows, palOffset, data);
	}
	if (isV2) {
		// MOSImporter.cpp:38–41. Validate the table before reading any of its blocks.
		reader.seek(8, GEM_STREAM_START);
		const width = reader.readDwordSigned();
		const height = reader.readDwordSigned();
		const blockCount = reader.readDword();
		const blockOffset = reader.readDword();
		if (width <= 0 || height <= 0 || !Number.isSafeInteger(width * height * 4)) {
			throw new BinaryFormatError("Invalid MOS V2 dimensions", { file: name });
		}
		if (
			(blockCount && blockOffset < HEADER_SIZE) ||
			blockOffset + blockCount * V2_BLOCK_SIZE > data.length
		) {
			throw new BinaryFormatError("MOS V2 block table exceeds file bounds", {
				file: name,
				offset: blockOffset,
			});
		}
		return new Mos(name, "V2", width, height, 0, 0, 0, data, {
			blockCount,
			blockOffset,
			scheduler: options.scheduler,
			compression: options.compression,
		});
	}
	throw new BinaryFormatError(
		`Not a MOS file (signature ${JSON.stringify(__readText(reader, 8))})`,
		{
			file: name,
		},
	);
}
