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

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { Palette } from "../../core/Palette.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";

// MOS bitmap decoder — "MOS V1  " and zlib'd "MOSCV1  " (map/screens).
// Ported from GemRB plugins/MOSImporter/MOSImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

const MOS_V1 = "MOS V1  ";
const MOS_V2 = "MOS V2  ";
const MOS_C1 = "MOSCV1  ";

/**
 * A parsed MOS bitmap. V1 assembles a paletted image from 64×64 blocks, each
 * with its own palette; V2 (EE) references PVRZ pages and is metadata-only.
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
	 */
	constructor(name, version, width, height, cols, rows, palOffset, data) {
		this.name = name;
		this.version = version;
		this.width = width;
		this.height = height;
		this.cols = cols;
		this.rows = rows;
		this.palOffset = palOffset;
		this.data = data;
	}

	/**
	 * Assemble the whole image.
	 * @returns {{width: number, height: number, rgba: Uint8Array}}
	 */
	decode() {
		if (this.version !== "V1") {
			throw new UnsupportedFormatError("MOS V2 pixels (EE PVRZ pages) are not decoded yet");
		}
		const { width: w, height: h, cols, rows, palOffset, data } = this;
		const reader = new BinaryReader(data, this.name);
		const rgba = new Uint8Array(w * h * 4);
		const blockDataStart = palOffset + rows * cols * 1024 + rows * cols * 4;

		for (let by = 0; by < rows; by++) {
			const bh = by === rows - 1 ? (h % 64 === 0 ? 64 : h % 64) : 64;
			for (let bx = 0; bx < cols; bx++) {
				const bw = bx === cols - 1 ? (w % 64 === 0 ? 64 : w % 64) : 64;
				const blockIdx = by * cols + bx;

				reader.seek(palOffset + blockIdx * 1024);
				const palette = Palette.fromBGRA(reader.readBytes(1024));

				reader.seek(palOffset + rows * cols * 1024 + blockIdx * 4);
				const blockOffset = reader.readU32();

				reader.seek(blockDataStart + blockOffset);
				const pixels = reader.readBytes(bw * bh);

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
						rgba[d + 3] = 255; // MOS has no transparency
					}
				}
			}
		}
		return { width: w, height: h, rgba };
	}
}

/**
 * Parse a MOS from its bytes, transparently inflating MOSCV1 containers.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {{ compression?: { inflate(bytes: Uint8Array): Promise<Uint8Array> } }} [options]
 * @returns {Promise<Mos>}
 */
export async function parseMos(resource, options = {}) {
	const { name, bytes } = resource;
	let data = bytes;
	const head = new BinaryReader(data, name);
	if (head.checkSignature(0, MOS_C1)) {
		const { compression } = options;
		if (!compression) {
			throw new UnsupportedFormatError("Compressed MOS (MOSCV1) needs a CompressionService");
		}
		// MOSCV1: signature, u32 compressed size, then a zlib stream to EOF.
		data = await compression.inflate(bytes.subarray(8 + 4));
	}

	const reader = new BinaryReader(data, name);
	if (reader.checkSignature(0, MOS_V1)) {
		reader.seek(8);
		const width = reader.readU16();
		const height = reader.readU16();
		const cols = reader.readU16();
		const rows = reader.readU16();
		reader.readU32(); // BlockSize (always 64 in shipped data)
		const palOffset = reader.readU32();
		const need = palOffset + rows * cols * 1024 + rows * cols * 4;
		if (palOffset === 0 || need > data.length) {
			throw new BinaryFormatError(
				`MOS block tables (need ${need} bytes) exceed file size ${data.length}`,
				{ file: name, offset: palOffset },
			);
		}
		return new Mos(name, "V1", width, height, cols, rows, palOffset, data);
	}
	if (reader.checkSignature(0, MOS_V2)) {
		reader.seek(8);
		const width = reader.readU32();
		const height = reader.readU32();
		reader.readU32(); // NumBlocks
		reader.readU32(); // BlockOffset
		return new Mos(name, "V2", width, height, 0, 0, 0, data);
	}
	throw new BinaryFormatError(`Not a MOS file (signature ${JSON.stringify(reader.readText(8))})`, {
		file: name,
	});
}
