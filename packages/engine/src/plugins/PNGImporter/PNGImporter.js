// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PNGImporter/PNGImporter.cpp plugins/PNGImporter/PNGImporter.h
// Purpose: PNGImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported) — ImageMgr decoder (Import/GetSprite2D/
// GetPalette) + the host-side encoder
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into this engine plugin from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { ImageMgr } from "../../core/ImageMgr.js";
import { LogLevel } from "./../../core/Logging/Logger.js";
import { log as Log } from "./../../core/Logging/Logging.js";
import { Palette } from "../../core/Palette.js";
import { PluginMgr } from "./../../core/PluginMgr.js";
import { Region, Size } from "../../core/Region.js";
import { Sprite2D } from "../../core/Sprite2D.js";
import { PixelFormat } from "../../core/Video/Pixels.js";
import { SClassID } from "./../../includes/SClassID.js";

// Minimal PNG encoder (RGBA8, non-interlaced). Core stays dependency-free:
// compression is injected so one host can use zlib while another could
// use CompressionStream. Uncompressed (stored) deflate blocks keep the
// encoder trivially correct; hosts can swap in a real compressor later.
// SPDX-License-Identifier: GPL-2.0-or-later

/** @type {Int32Array | null} */
let crcTable = null;

/** @param {Uint8Array} bytes */
function crc32(bytes) {
	if (!crcTable) {
		crcTable = new Int32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
			crcTable[n] = c;
		}
	}
	let crc = -1;
	for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
	return (crc ^ -1) >>> 0;
}

/** @param {number} a @param {number} b */
function adler32Range(a, b) {
	return (a + b) % 65521;
}

/** zlib wrapper (RFC 1950) around raw deflate data; adler32 covers the *uncompressed* source. */
function zlibWrap(compressed, source) {
	// CMF/FLG: 32K window, deflate, FCHECK makes the pair a multiple of 31.
	const out = new Uint8Array(2 + compressed.length + 4);
	out[0] = 0x78;
	out[1] = 0x01;
	let a = 1;
	let b = 0;
	for (let i = 0; i < source.length; i++) {
		a = adler32Range(a, source[i]);
		b = adler32Range(b, a);
	}
	const adler = ((b << 16) | a) >>> 0;
	out.set(compressed, 2);
	out[compressed.length + 2] = adler >>> 24;
	out[compressed.length + 3] = (adler >>> 16) & 0xff;
	out[compressed.length + 4] = (adler >>> 8) & 0xff;
	out[compressed.length + 5] = adler & 0xff;
	return out;
}

/** Uncompressed DEFLATE blocks (type 0, stored), max 65535 bytes each. */
function storedDeflate(data) {
	const blocks = Math.ceil(data.length / 65535) || 1;
	const out = new Uint8Array(data.length + blocks * 5);
	let p = 0;
	let remaining = data.length;
	while (remaining > 0) {
		const len = Math.min(remaining, 65535);
		const last = remaining - len === 0;
		out[p++] = last ? 1 : 0; // BFINAL, BTYPE=00
		out[p++] = len & 0xff;
		out[p++] = len >>> 8;
		out[p++] = ~len & 0xff;
		out[p++] = (~len >>> 8) & 0xff;
		const src = data.length - remaining;
		out.set(data.subarray(src, src + len), p);
		p += len;
		remaining -= len;
	}
	return out;
}

/**
 * Encode an RGBA8 image as PNG bytes.
 * @param {{width: number, height: number, rgba: Uint8Array}} image
 * @param {{ deflate?(bytes: Uint8Array): Promise<Uint8Array> }} [compression] Optional
 *   zlib-compressed (deflate) service; without it, stored blocks are used.
 * @returns {Promise<Uint8Array>}
 */
export async function encodePng(image, compression) {
	const { width, height, rgba } = image;
	if (width <= 0 || height <= 0 || rgba.length !== width * height * 4) {
		throw new BinaryFormatError(`PNG: ${rgba.length} bytes for ${width}×${height} image`);
	}
	// Scanlines with a filter byte 0 (None) per the PNG spec.
	const raw = new Uint8Array(height * (1 + width * 4));
	for (let y = 0; y < height; y++) {
		const row = y * (1 + width * 4);
		raw[row] = 0;
		raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), row + 1);
	}

	let idat;
	if (compression) {
		idat = await compression.deflate(raw);
	} else {
		idat = zlibWrap(storedDeflate(raw), raw);
	}

	const chunks = [
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", ihdr(width, height)),
		chunk("IDAT", idat),
		chunk("IEND", new Uint8Array(0)),
	];
	const total = chunks.reduce((n, c) => n + c.length, 0);
	const out = new Uint8Array(total);
	let p = 0;
	for (const c of chunks) {
		out.set(c, p);
		p += c.length;
	}
	return out;
}

function ihdr(width, height) {
	const d = new DataView(new ArrayBuffer(13));
	d.setUint32(0, width);
	d.setUint32(4, height);
	d.setUint8(8, 8); // bit depth
	d.setUint8(9, 6); // color type: truecolor + alpha
	d.setUint8(10, 0); // compression
	d.setUint8(11, 0); // filter
	d.setUint8(12, 0); // interlace
	return new Uint8Array(d.buffer);
}

function chunk(type, data) {
	const out = new Uint8Array(12 + data.length);
	const d = new DataView(out.buffer);
	d.setUint32(0, data.length);
	for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
	out.set(data, 8);
	d.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
	return out;
}

// ── ImageMgr side: the decoder (PNGImporter.cpp:66–202) ──────────────────────────────────────
//
// libpng does the format work upstream; the port keeps the same steps in the same order and
// takes zlib as an injected service (`compression.inflateSync`, contracts.js CompressionService)
// exactly like PVRZImporter does:
//
//   Import (:66–123)      signature test → IHDR → the libpng transforms this importer asks for
//                         (tRNS→alpha for non-palette, strip 16 → 8, filler alpha for RGB)
//   GetSprite2D (:125–175) inflate the IDAT stream, unfilter the scanlines, emit either an
//                         8-bit index buffer (palette) or a 32-bit RGBA buffer
//   GetPalette (:177–202) PLTE + tRNS into a Palette; returns 0 when a single tRNS entry is
//                         present (the palette colorkey), else -1

/** PNGImporter.cpp:70 `png_sig_cmp` — the eight-byte signature. */
export const PNG_SIGNATURE = Object.freeze([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG color types (png.h PNG_COLOR_TYPE_*). */
export const PngColorType = Object.freeze({
	GREY: 0,
	RGB: 2,
	PALETTE: 3,
	GREY_ALPHA: 4,
	RGBA: 6,
});

// png.h: the bit depths each colour type allows. Anything else is a corrupt IHDR.
const ALLOWED_BIT_DEPTHS = {
	[PngColorType.GREY]: [1, 2, 4, 8, 16],
	[PngColorType.RGB]: [8, 16],
	[PngColorType.PALETTE]: [1, 2, 4, 8],
	[PngColorType.GREY_ALPHA]: [8, 16],
	[PngColorType.RGBA]: [8, 16],
};
/** Channels per pixel per colour type. */
const CHANNELS = {
	[PngColorType.GREY]: 1,
	[PngColorType.RGB]: 3,
	[PngColorType.PALETTE]: 1,
	[PngColorType.GREY_ALPHA]: 2,
	[PngColorType.RGBA]: 4,
};
/** Adam7 passes (png.h): xStart, yStart, xStep, yStep. */
const ADAM7 = [
	[0, 0, 8, 8],
	[4, 0, 8, 8],
	[0, 4, 4, 8],
	[2, 0, 4, 4],
	[0, 2, 2, 4],
	[1, 0, 2, 2],
	[0, 1, 1, 2],
];

const be32 = (bytes, at) =>
	((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

/** Paeth predictor (PNG spec 9.4). */
function paeth(a, b, c) {
	const p = a + b - c;
	const pa = Math.abs(p - a);
	const pb = Math.abs(p - b);
	const pc = Math.abs(p - c);
	if (pa <= pb && pa <= pc) return a;
	return pb <= pc ? b : c;
}

/**
 * Undo the per-scanline filters of one (sub-)image (PNG spec 9). `raw` holds
 * `height × (1 + rowBytes)` bytes; the result is a contiguous `height × rowBytes` buffer.
 */
function unfilter(raw, offset, width, height, bpp, rowBytes) {
	const out = new Uint8Array(height * rowBytes);
	let at = offset;
	for (let y = 0; y < height; y++) {
		const filter = raw[at++];
		const row = y * rowBytes;
		const prev = (y - 1) * rowBytes;
		for (let i = 0; i < rowBytes; i++) {
			const x = raw[at + i];
			let value;
			switch (filter) {
				case 0:
					value = x;
					break;
				case 1: // Sub
					value = x + (i >= bpp ? out[row + i - bpp] : 0);
					break;
				case 2: // Up
					value = x + (y > 0 ? out[prev + i] : 0);
					break;
				case 3: // Average
					value =
						x + Math.floor(((i >= bpp ? out[row + i - bpp] : 0) + (y > 0 ? out[prev + i] : 0)) / 2);
					break;
				case 4: // Paeth
					value =
						x +
						paeth(
							i >= bpp ? out[row + i - bpp] : 0,
							y > 0 ? out[prev + i] : 0,
							y > 0 && i >= bpp ? out[prev + i - bpp] : 0,
						);
					break;
				default:
					throw new BinaryFormatError(`PNG: unknown scanline filter ${filter} (row ${y})`);
			}
			out[row + i] = value & 0xff;
		}
		at += rowBytes;
	}
	return out;
}

/** Read sample `index` of a row at `bitDepth` bits, top byte first (PNG spec 7). */
function sample(row, index, bitDepth) {
	switch (bitDepth) {
		case 8:
			return row[index];
		case 16:
			return (row[index * 2] << 8) | row[index * 2 + 1];
		default: {
			const perByte = 8 / bitDepth;
			const byte = row[Math.floor(index / perByte)];
			const shift = 8 - bitDepth * ((index % perByte) + 1);
			return (byte >>> shift) & ((1 << bitDepth) - 1);
		}
	}
}

/**
 * Parse the chunks of a PNG stream (PNGImporter::Import, :66–123). Collects the header, the
 * palette/transparency chunks and the concatenated IDAT payload; unknown chunks are skipped,
 * unknown *critical* ones are logged (rule 12).
 */
function parseChunks(bytes, name) {
	let at = 0;
	for (let i = 0; i < PNG_SIGNATURE.length; i++, at++) {
		if (bytes[at] !== PNG_SIGNATURE[i]) return null; // png_sig_cmp → Import returns false
	}
	let header = null;
	let palette = null;
	let transparency = null;
	const idat = [];
	while (at + 8 <= bytes.length) {
		const length = be32(bytes, at);
		const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
		const dataAt = at + 8;
		if (dataAt + length + 4 > bytes.length) {
			Log(LogLevel.ERROR, "PNGImporter", "{}: chunk {} overruns the stream", name, type);
			return null;
		}
		const data = bytes.subarray(dataAt, dataAt + length);
		if (!header && type !== "IHDR") {
			Log(LogLevel.ERROR, "PNGImporter", "{}: {} before IHDR", name, type);
			return null;
		}
		switch (type) {
			case "IHDR":
				if (length < 13) return null;
				header = {
					width: be32(data, 0),
					height: be32(data, 4),
					bitDepth: data[8],
					colorType: data[9],
					compression: data[10],
					filter: data[11],
					interlace: data[12],
				};
				break;
			case "PLTE":
				palette = data;
				break;
			case "tRNS":
				transparency = data;
				break;
			case "IDAT":
				idat.push(data);
				break;
			case "IEND":
				at = bytes.length;
				break;
			default:
				// Ancillary chunks (lower-case first letter) carry nothing this importer uses.
				if (type.charCodeAt(0) < 0x61) {
					Log(LogLevel.WARNING, "PNGImporter", "{}: unknown critical chunk {} skipped", name, type);
				}
				break;
		}
		at = dataAt + length + 4; // skip the CRC
	}
	if (!header) return null;
	if (!idat.length) {
		Log(LogLevel.ERROR, "PNGImporter", "{}: no IDAT", name);
		return null;
	}
	return { header, palette, transparency, idat };
}

/** PNGImporter::GetPalette (:177–202) — PLTE + tRNS into `colors` entries, cycling the table. */
export function pngGetPalette(paletteChunk, transparencyChunk, colors = 256) {
	if (!paletteChunk) return null;
	const count = Math.floor(paletteChunk.length / 3);
	if (!count) return null;
	const alpha = transparencyChunk ?? new Uint8Array(0);
	const entries = [];
	for (let i = 0; i < colors; i++) {
		const src = (i % count) * 3;
		entries.push({
			r: paletteChunk[src],
			g: paletteChunk[src + 1],
			b: paletteChunk[src + 2],
			// :194–198 — palette alpha from tRNS, else opaque
			a: i < alpha.length ? alpha[i] : 0xff,
		});
	}
	// :200 — a single tRNS entry means palette index 0 is the colorkey
	return { colors: entries, colorKey: alpha.length === 1 ? 0 : -1 };
}

/**
 * Decode PNG bytes into the ImageMgr shape (Import + GetSprite2D + GetPalette).
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {{ compression?: Pick<import("../../core/Resources/contracts.js").CompressionService, "inflateSync">,
 *           inflateSync?: (bytes: Uint8Array) => Uint8Array }} [opts] zlib seam
 * @returns {{
 *   width: number, height: number, hasPalette: boolean,
 *   bitDepth: number, colorType: number, interlace: number,
 *   indices: Uint8Array|null, pixels: Uint8Array|null,
 *   palette: { colors: {r:number,g:number,b:number,a:number}[], colorKey: number }|null,
 * }}
 */
export function decodePng(resource, opts = {}) {
	const { name, bytes } = resource;
	const parsed = parseChunks(bytes, name);
	if (!parsed) {
		throw new BinaryFormatError(`Not a PNG file (signature/IHDR rejected)`, { file: name });
	}
	const { header, palette: plte, transparency, idat } = parsed;
	const { width, height, bitDepth, colorType, interlace } = header;
	// Import (:96–118) refuses what libpng would refuse, rather than producing garbage.
	if (!(width > 0) || !(height > 0)) {
		throw new BinaryFormatError(`PNG ${name}: invalid extent ${width}×${height}`, { file: name });
	}
	const allowed = ALLOWED_BIT_DEPTHS[colorType];
	if (!allowed) {
		throw new UnsupportedFormatError(`PNG ${name}: color type ${colorType} is not valid`);
	}
	if (!allowed.includes(bitDepth)) {
		throw new UnsupportedFormatError(
			`PNG ${name}: bit depth ${bitDepth} is not valid for color type ${colorType}`,
		);
	}
	if (header.compression !== 0 || header.filter !== 0 || interlace > 1) {
		Log(
			LogLevel.ERROR,
			"PNGImporter",
			"{}: unsupported compression/filter/interlace {}/{}/{}",
			name,
			header.compression,
			header.filter,
			interlace,
		);
		return null;
	}

	const inflateSync = opts.inflateSync ?? opts.compression?.inflateSync;
	if (!inflateSync) {
		throw new UnsupportedFormatError(
			`PNG ${name}: no zlib inflate service (compression.inflateSync)`,
		);
	}
	let total = 0;
	for (const part of idat) total += part.length;
	const deflated = new Uint8Array(total);
	{
		let at = 0;
		for (const part of idat) {
			deflated.set(part, at);
			at += part.length;
		}
	}
	const raw = inflateSync(deflated);

	const hasPalette = colorType === PngColorType.PALETTE;
	const channels = CHANNELS[colorType];
	const bitsPerPixel = channels * bitDepth;
	// :100–108 — png_set_tRNS_to_alpha only matters for a non-palette image.
	const transparent =
		!hasPalette && transparency
			? {
					r: (transparency[0] << 8) | (transparency[1] ?? 0),
					g: (transparency[2] << 8) | (transparency[3] ?? 0),
					b: (transparency[4] << 8) | (transparency[5] ?? 0),
				}
			: null;

	const indices = hasPalette ? new Uint8Array(width * height) : null;
	const pixels = hasPalette ? null : new Uint8Array(width * height * 4);
	const passes = interlace ? ADAM7 : [[0, 0, 1, 1]];
	let at = 0;
	for (const [xStart, yStart, xStep, yStep] of passes) {
		const pw = Math.ceil(Math.max(0, width - xStart) / xStep);
		const ph = Math.ceil(Math.max(0, height - yStart) / yStep);
		if (!pw || !ph) continue;
		const rowBytes = Math.ceil((pw * bitsPerPixel) / 8);
		const bpp = Math.max(1, Math.ceil(bitsPerPixel / 8));
		if (at + ph * (1 + rowBytes) > raw.length) {
			Log(LogLevel.ERROR, "PNGImporter", "{}: pixel data truncated", name);
			return null;
		}
		const data = unfilter(raw, at, pw, ph, bpp, rowBytes);
		at += ph * (1 + rowBytes);
		const maxSample = (1 << bitDepth) - 1;
		for (let y = 0; y < ph; y++) {
			const row = data.subarray(y * rowBytes, (y + 1) * rowBytes);
			const outY = yStart + y * yStep;
			for (let x = 0; x < pw; x++) {
				const outX = xStart + x * xStep;
				if (outY >= height || outX >= width) continue;
				if (hasPalette) {
					indices[outY * width + outX] = sample(row, x, bitDepth);
					continue;
				}
				// :103 — 16-bit sources keep the high byte (png_set_strip_16); low-bit grey
				// scales to 0..255 the way libpng expands it.
				const read = (channel) => {
					const v = sample(row, x * channels + channel, bitDepth);
					if (bitDepth === 16) return v >>> 8;
					if (bitDepth === 8) return v;
					return Math.round((v * 255) / maxSample);
				};
				const raw0 = sample(row, x * channels, bitDepth);
				let r;
				let g;
				let b;
				let a = 255;
				switch (colorType) {
					case PngColorType.GREY:
						r = g = b = read(0);
						if (transparent && raw0 === transparent.r) a = 0;
						break;
					case PngColorType.RGB:
						r = read(0);
						g = read(1);
						b = read(2);
						if (
							transparent &&
							raw0 === transparent.r &&
							sample(row, x * channels + 1, bitDepth) === transparent.g &&
							sample(row, x * channels + 2, bitDepth) === transparent.b
						)
							a = 0;
						break;
					case PngColorType.GREY_ALPHA:
						r = g = b = read(0);
						a = read(1);
						break;
					default: // RGBA
						r = read(0);
						g = read(1);
						b = read(2);
						a = read(3);
						break;
				}
				const out = (outY * width + outX) * 4;
				pixels[out] = r;
				pixels[out + 1] = g;
				pixels[out + 2] = b;
				pixels[out + 3] = a;
			}
		}
	}

	const palette = hasPalette ? pngGetPalette(plte, transparency, 256) : null;
	if (hasPalette && !palette) {
		Log(LogLevel.ERROR, "PNGImporter", "{}: palette image without PLTE", name);
		return null;
	}
	return { width, height, hasPalette, bitDepth, colorType, interlace, indices, pixels, palette };
}

/**
 * PNGImporter (PNGImporter.cpp:31–202) — the ImageMgr the PluginMgr hands out for
 * `IE_PNG_CLASS_ID`. `import` mirrors the bool-returning Import, the getters mirror
 * GetSprite2D/GetPalette.
 */
export class PngImporter extends ImageMgr {
	constructor(options = {}) {
		super(options);
		this.compression = options.compression ?? null;
		this.image = null;
		this.name = "";
	}

	/** Import (PNGImporter.cpp:66–123) — false when the stream is not a PNG this port reads. */
	import(resource) {
		this.name = resource?.name ?? "";
		this.size = new Size();
		try {
			this.image = decodePng(resource, { compression: this.compression });
			if (this.image) this.size = new Size(this.image.width, this.image.height);
			return Boolean(this.image);
		} catch (err) {
			// Import returns false upstream; the reason goes to the log (rule 12).
			Log(LogLevel.ERROR, "PNGImporter", "{}: import failed: {}", this.name, err.message);
			this.image = null;
			return false;
		}
	}

	/** GetSprite2D (PNGImporter.cpp:125–164). */
	getSprite2D() {
		if (!this.image) return null;
		const { width, height, hasPalette, indices, pixels } = this.image;
		const frame = new Region(0, 0, width, height);
		if (hasPalette) {
			const palette = new Palette();
			const colorKey = this.getPalette(256, palette);
			const format = PixelFormat.paletted8Bit(palette, colorKey >= 0, colorKey);
			return new Sprite2D(frame, indices.slice(), format, width);
		}
		return new Sprite2D(frame, pixels.slice(), PixelFormat.rgba32Bit(), width * 4);
	}

	/** GetPalette (PNGImporter.cpp:167–196). */
	getPalette(colors = 256, destination = null) {
		if (!this.image?.hasPalette) return super.getPalette(colors, destination);
		const { palette } = this.image;
		const entries = palette.colors.slice(0, colors);
		if (!destination) return { colors: entries, colorKey: palette.colorKey };
		destination.copyColors(0, entries);
		return palette.colorKey;
	}
}

/**
 * GEMRB_PLUGIN/PLUGIN_IE_RESOURCE (PNGImporter.cpp:198–202) — the registry entry for
 * `IE_PNG_CLASS_ID` 0x040b. Registering it is what makes `IsAvailable(IE_PNG_CLASS_ID)` true,
 * which is what adds `.png` to the character-portrait directory filter (Interface.cpp:2276–2281).
 * @param {{ compression?: object }} [options]
 */
export function registerPngPlugin(options = {}) {
	const mgr = PluginMgr.Get();
	const create = () => new PngImporter(options);
	if (mgr.isAvailable(SClassID.IE_PNG_CLASS_ID)) {
		// PluginMgr is one per process (PluginMgr.cpp:9–13); a second boot in the same realm
		// finds the importer already registered. Upstream only ever loads it once
		// (PluginLoader.cpp:128–129 would log a duplicate), so the repeat is a no-op here.
		return create;
	}
	mgr.registerPlugin(SClassID.IE_PNG_CLASS_ID, create);
	mgr.registerResource(SClassID.IE_PNG_CLASS_ID, create, "png", 0);
	return create;
}
