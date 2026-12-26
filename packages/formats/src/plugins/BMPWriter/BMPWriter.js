// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BMPWriter/BMPWriter.cpp plugins/BMPWriter/BMPWriter.h
// Purpose: BMPWriter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 8, wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ImageWriter } from "../../core/ImageWriter.js";
import { Direction } from "../../core/Video/RLE.js";

const BMP_HEADER_SIZE = 54; // BMPWriter.cpp:11

/** GET_SCANLINE_LENGTH (BMPWriter.cpp:13). */
const scanlineLength = (width, bitsPerPixel) => Math.trunc((width * bitsPerPixel + 7) / 8);

/** BMPWriter (BMPWriter.cpp:16–51): always 24-bit truecolor, bottom-up rows, no palette. */
export class BMPWriter extends ImageWriter {
	/**
	 * PutImage — the save previews and portraits.
	 * @param {import("../../core/Streams/DataStream.js").DataStream} output
	 * @param {import("../../core/Sprite2D.js").Sprite2D} spr
	 */
	putImage(output, spr) {
		if (!spr) return;
		const width = spr.Frame.w;
		const height = spr.Frame.h;
		let paddedRowLength = scanlineLength(width, 24);
		const stuff = (4 - (paddedRowLength & 3)) & 3; // rounding it up to 4 bytes boundary
		paddedRowLength += stuff;
		const fullsize = paddedRowLength * height;

		output.write(Uint8Array.from([0x42, 0x4d])); // "BM"
		output.writeDword(fullsize + BMP_HEADER_SIZE); // FileSize
		output.writeDword(0);
		output.writeDword(BMP_HEADER_SIZE); // DataOffset
		output.writeDword(40); // Size
		output.writeDword(width);
		output.writeDword(height);
		output.writeWord(1); // Planes
		output.writeWord(24); // BitCount
		output.writeFilling(24); // Compression

		const it = spr.getIterator(Direction.Forward, Direction.Reverse);
		const row = new Uint8Array(width * 3);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; ++x, it?.advance(1)) {
				const c = it?.readRGBA() ?? { r: 0, g: 0, b: 0 };
				row[x * 3] = c.b;
				row[x * 3 + 1] = c.g;
				row[x * 3 + 2] = c.r;
			}
			output.write(row);
			output.writeFilling(stuff);
		}
	}
}
