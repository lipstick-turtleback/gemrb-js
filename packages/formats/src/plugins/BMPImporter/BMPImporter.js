// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BMPImporter/BMPImporter.cpp plugins/BMPImporter/BMPImporter.h
// Purpose: BMPImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): BMP decode folded into this engine plugin ---
// Moved from @grb/core formats/bmp.js. Uses the canonical engine Palette
// (core/Palette.js, Color-array per Palette.h). BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { ImageMgr } from "../../core/ImageMgr.js";
import { applyPalette, Palette } from "../../core/Palette.js";
import { Region, Size } from "../../core/Region.js";
import { Color, ColorGreen } from "../../core/RGBAColor.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { PixelFormat } from "../../core/Video/Pixels.js";
import { VideoDriver } from "../../core/Video/VideoDriver.js";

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
	// BMPImporter.cpp:87–93 — the default masks for plain BI_RGB are rMask=0xFF,
	// gMask=0xFF<<8, bMask=0xFF<<16, aMask=0xFF<<24 (dest packs as (A)BGR, so R is
	// disk byte 0); only V3/V5 with compression 3 overrides them from the header.
	let rShift = 0;
	let gShift = 8;
	let bShift = 16;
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
		// Port deviation (rule 25; SHORTPALETTE-1): a file may state fewer colors, biClrUsed. BMPImporter.cpp:71–85
		// always reads 256, which goes past the end of a picture that is only a palette.
		reader.seek(46, GEM_STREAM_START);
		const used = headerSize >= 40 ? reader.readDword() : 0;
		const stored = used > 0 && used < colorCount ? used : colorCount;
		const table = new Uint8Array(colorCount * 4);
		reader.seek(14 + headerSize, GEM_STREAM_START);
		const colors = reader.read(stored * 4);
		if (colors === StreamError)
			throw new BinaryFormatError(
				`BMP palette of ${stored} colors exceeds file size ${bytes.length}`,
				{
					file: name,
				},
			);
		table.set(colors);
		palette = Palette.fromBGRA(table);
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
		case 16:
			// BMPImporter.cpp:128–131,175–180 — 16-bit headers are accepted
			// (PaddedRowLength = w*2) but leave `pixels` null upstream, i.e. an
			// empty sprite; the port yields a fully transparent buffer.
			rowBytes = width * 2;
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
					// BMPImporter.cpp:148 — V3/V5 without BI_BITFIELDS uses the X
					// byte as alpha verbatim (0 stays transparent); other headers
					// force 0xFF.
					out[d + 3] = alpha ? (pixel >>> aShift) & 0xff : 255;
				}
			}
		}
	}

	if (indices) {
		// Color-key alpha in BMP palettes is stored as 0 and treated as opaque
		// (BMPImporter.cpp); everything is opaque after that fix-up.
		// BMPImporter.cpp:226–236 — the 8-bit sprite gets HasColorKey =
		// (pal[0] == ColorGreen), key index 0; the convenience RGBA output
		// applies the same key.
		const c0 = palette.colors[0];
		const keyed =
			c0.r === ColorGreen.r &&
			c0.g === ColorGreen.g &&
			c0.b === ColorGreen.b &&
			c0.a === ColorGreen.a;
		return {
			width,
			height,
			indices,
			palette,
			colorCount,
			bitCount,
			rgba: applyPalette(indices, palette, keyed ? 0 : -1),
		};
	}
	return { width, height, rgba: out, bitCount, hasAlpha: alpha };
}

/**
 * normShift (BMPImporter.cpp:101–116) — the C++ compares the UNSIGNED `uint32_t mask`
 * against `0xFFu << 24`. A signed `0xff << 24` is negative, so an alpha mask of
 * 0xFF000000 never matched and V3/V5 BI_BITFIELDS bitmaps rendered alpha as red.
 */
function normShift(mask) {
	const unsigned = mask >>> 0;
	if (unsigned === (0xff << 24) >>> 0) return 24;
	if (unsigned === (0xff << 16) >>> 0) return 16;
	if (unsigned === (0xff << 8) >>> 0) return 8;
	return 0;
}

/**
 * BMPImporter (BMPImporter.h / BMPImporter.cpp:16–262) — the ImageMgr plugin for "bmp".
 * Import decodes through decodeBmp; afterwards 4-bit images count as 8-bit and 24-bit as
 * 32-bit, as upstream's Read4To8 / 24→32 conversion leaves BitCount (:173, :198).
 */
export class BMPImporter extends ImageMgr {
	constructor(services = {}) {
		super(services);
		this.BitCount = 0;
		this.NumColors = 0;
		this.PaletteColors = null; // Color[]
		this.hasAlpha = false;
		this.decoded = null;
	}

	/** Import (BMPImporter.cpp:22–181) over {name, bytes}; false on a bad file. */
	import(resource) {
		let d;
		try {
			d = decodeBmp(resource);
		} catch (err) {
			this.services.log?.("ERROR", `BMPImporter: ${err?.message ?? err}`);
			return false;
		}
		this.decoded = d;
		this.size = new Size(d.width, d.height);
		this.hasAlpha = Boolean(d.hasAlpha);
		if (d.indices) {
			this.BitCount = 8; // :198 Read4To8 / :174
			this.NumColors = d.colorCount;
			this.PaletteColors = d.palette.colors.slice(0, d.colorCount);
		} else {
			this.BitCount = 32; // :173 24-bit is widened to 32
		}
		return true;
	}

	/** GetSprite2D (BMPImporter.cpp:216–244). */
	getSprite2D() {
		const d = this.decoded;
		if (!d) return null;
		const video = this.services.videoDriver ?? VideoDriver;
		const r = new Region(0, 0, this.size.w, this.size.h);
		if (this.BitCount === 32) {
			// r,g,b,a bytes: masks 0xff / 0xff00 / 0xff0000, alpha only for V3/V5 headers
			const fmt = PixelFormat.rgba32Bit(this.hasAlpha);
			fmt.HasColorKey = true;
			fmt.ColorKey = (0x0000ff00 | (0xff << 24)) >>> 0;
			return video?.createSprite(r, d.rgba.slice(), fmt) ?? null;
		}
		const pal = new Palette();
		pal.copyColors(0, this.PaletteColors);
		const c0 = pal.getColorAt(0);
		const keyed =
			c0.r === ColorGreen.r &&
			c0.g === ColorGreen.g &&
			c0.b === ColorGreen.b &&
			c0.a === ColorGreen.a;
		const fmt = PixelFormat.paletted8Bit(pal, keyed, 0);
		return video?.createSprite(r, d.indices.slice(), fmt) ?? null;
	}

	/** GetPalette (BMPImporter.cpp:246–262): colors i % NumColors, alpha forced opaque. */
	getPalette(colors, pal) {
		if (this.BitCount > 8) return super.getPalette(colors, pal);
		const buffer = [];
		for (let i = 0; i < colors; i++) {
			const src = this.PaletteColors[i % this.NumColors];
			buffer.push(new Color(src.r, src.g, src.b, 0xff));
		}
		pal.copyColors(0, buffer);
		return -1;
	}
}
