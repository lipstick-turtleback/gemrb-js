// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BMPImporter/BMPImporter.cpp plugins/BMPImporter/BMPImporter.h
// Purpose: BMPImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): BMP decode folded into this engine plugin ---
// Moved from @grb/core formats/bmp.js. Uses the canonical engine Palette
// (core/Palette.js, Color-array per Palette.h). BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { applyPalette, Palette } from "../../core/Palette.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

// BMP decoder for game bitmaps (BI_RGB, 4/8/24/32 bpp).
// Ported from GemRB plugins/BMPImporter/BMPImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Parse a classic Windows BMP (BITMAPINFOHEADER or newer, BI_RGB only).
 * Area support bitmaps (AR0100HT/SR/LM/TMP) and menu art use this format;
 * negative heights (top-down rows) are handled too.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {{width: number, height: number, rgba: Uint8Array, indices?: Uint8Array}}
 *   `indices` (top-left origin) is included for palettized files — the
 *   area search/height/light maps need raw palette indices.
 */
export function decodeBmp(resource) {
	const { name, bytes } = resource;
	const reader = new MemoryStream(name, bytes);
	reader.seek(0, GEM_STREAM_START);
	const sig = reader.read(2);
	if (sig === StreamError || sig[0] !== 0x42 || sig[1] !== 0x4d) {
		throw new BinaryFormatError(
			`Not a BMP file (signature ${JSON.stringify(sig === StreamError ? "" : String.fromCharCode(...sig))})`,
			{ file: name },
		);
	}
	reader.seek(10, GEM_STREAM_START);
	const dataOffset = reader.readDword();
	const headerSize = reader.readDword();
	if (headerSize < 24) {
		throw new UnsupportedFormatError("OS/2 BITMAPCOREHEADER BMPs are not supported");
	}
	const width = reader.readDwordSigned();
	const rawHeight = reader.readDwordSigned();
	reader.readWord(); // planes
	const bitCount = reader.readWord();
	const compression = reader.readDword();
	const isV3or5 = headerSize === 56 || headerSize === 124;
	let alpha = false;
	let rShift = 16;
	let gShift = 8;
	let bShift = 0;
	let aShift = 24;
	if (isV3or5) {
		alpha = true;
		if (compression === 3) {
			reader.seek(54, GEM_STREAM_START); // BITMAPV* mask fields
			rShift = normShift(reader.readDword());
			gShift = normShift(reader.readDword());
			bShift = normShift(reader.readDword());
			aShift = normShift(reader.readDword());
		}
	} else if (compression !== 0) {
		throw new UnsupportedFormatError(`Compressed BMP (BI_${compression}) is not supported`);
	}

	// Top-down when height is negative (height is always given positive here).
	const topDown = rawHeight < 0;
	const height = Math.abs(rawHeight);

	let palette = null;
	let colorCount = 0;
	if (bitCount <= 8) {
		colorCount = bitCount === 8 ? 256 : 16;
		reader.seek(14 + headerSize, GEM_STREAM_START);
		palette = Palette.fromBGRA(reader.read(colorCount * 4));
	}

	let rowBytes;
	switch (bitCount) {
		case 32:
		case 24:
		case 8:
			rowBytes = width * (bitCount / 8);
			break;
		case 4:
			rowBytes = width >> 1;
			break;
		default:
			throw new UnsupportedFormatError(`BMP bit depth ${bitCount} is not supported`);
	}
	const pitch = rowBytes & 3 ? rowBytes + 4 - (rowBytes & 3) : rowBytes;
	const need = dataOffset + pitch * height;
	if (need > bytes.length) {
		throw new BinaryFormatError(
			`BMP pixel data (need ${need} bytes) exceeds file size ${bytes.length}`,
			{
				file: name,
				offset: dataOffset,
			},
		);
	}

	const out = new Uint8Array(width * height * 4);
	const indices = bitCount <= 8 ? new Uint8Array(width * height) : null;
	for (let y = 0; y < height; y++) {
		// Positive BMP height means the raster is stored bottom-up.
		const srcRow = dataOffset + (topDown ? y : height - 1 - y) * pitch;
		reader.seek(srcRow, GEM_STREAM_START);
		const destRow = y * width;
		if (indices) {
			if (bitCount === 8) {
				const line = reader.read(width);
				indices.set(line, destRow);
			} else {
				const line = reader.read(rowBytes);
				for (let x = 0; x < width; x++) {
					const byte = line[x >> 1];
					indices[destRow + x] = x & 1 ? byte & 0x0f : byte >> 4;
				}
			}
		} else {
			const line = reader.read(rowBytes);
			for (let x = 0; x < width; x++) {
				const d = (destRow + x) * 4;
				if (bitCount === 24) {
					const o = x * 3;
					out[d] = line[o + 2];
					out[d + 1] = line[o + 1];
					out[d + 2] = line[o];
					out[d + 3] = 255;
				} else {
					const o = x * 4;
					const pixel = line[o] | (line[o + 1] << 8) | (line[o + 2] << 16) | (line[o + 3] << 24);
					out[d] = (pixel >>> rShift) & 0xff;
					out[d + 1] = (pixel >>> gShift) & 0xff;
					out[d + 2] = (pixel >>> bShift) & 0xff;
					out[d + 3] = alpha ? (pixel >>> aShift) & 0xff || 255 : 255;
				}
			}
		}
	}

	if (indices) {
		// Color-key alpha in BMP palettes is stored as 0 and treated as opaque
		// (BMPImporter.cpp); everything is opaque after that fix-up.
		return { width, height, indices, palette, rgba: applyPalette(indices, palette, -1) };
	}
	return { width, height, rgba: out };
}

function normShift(mask) {
	if (mask === 0xff << 24) return 24;
	if (mask === 0xff << 16) return 16;
	if (mask === 0xff << 8) return 8;
	return 0;
}
