// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PVRZImporter/PVRZImporter.cpp plugins/PVRZImporter/PVRZImporter.h
// Purpose: PVRZImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into this engine plugin from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { TYPE_BY_EXT } from "../../core/Resources/resource-types.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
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
 * PVRZ textures — port of GemRB `plugins/PVRZImporter/PVRZImporter.cpp`.
 *
 * PVRv3 header + DXT1 (BC1) / DXT5 (BC3) block decoding to ARGB32 pixels.
 * The zlib `DecompressStream` path is injected (`inflate`); the DXT math is
 * kept verbatim, including the 4x4 block pixel-mask for sub-region reads.
 */

export const PVRZFormat = Object.freeze({ DXT1: 0x7, DXT5: 0xb, UNSUPPORTED: 0xff });

/**
 * Parse a PVRZ header (PVRZImporter.cpp:6–79).
 * @param {Uint8Array|ArrayBuffer} data
 * @param {{compression?: Partial<Pick<import("../../core/Resources/contracts.js").CompressionService, "inflateSync">>, inflate?: (bytes: Uint8Array) => Uint8Array}} [opts]
 * @returns {{format:number, width:number, height:number, data:Uint8Array}}
 */
export function parsePvrz(data, opts = {}) {
	let bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	let decompressed = false;
	let r = new MemoryStream("pvrz", bytes);
	let bigEndian = false;
	// bound: the walk re-enters only after inflating the payload, so it runs at most twice.
	for (;;) {
		const signature = r.readDword();
		if (signature === 0x50565203) {
			bigEndian = true;
		} else if (signature !== 0x03525650) {
			// PVRZImporter.cpp:18–28: a game resource is zlib-deflated with a leading
			// uncompressed-length dword, which the signature read above has consumed, and
			// upstream decompresses through DecompressStream (Plugin.h:46–57 →
			// CacheCompressedStream → ZLibManager) — no injected service, the compressor
			// plugin is always there. So the installed zlib codec is the fallback.
			const inflated = decompressed ? null : inflatePayload(bytes.subarray(4), opts);
			if (!inflated) throw new BinaryFormatError("pvrz: unsupported file format");
			bytes = inflated;
			r = new MemoryStream("pvrz", bytes);
			decompressed = true;
			continue;
		}
		break;
	}
	const u32 = () => (bigEndian ? readU32BE(r) : r.readDword());
	r.seek(r.Pos + 4, GEM_STREAM_START); // flags
	// rawFormat is ONE u64 read in the stream's own endianness (PVRZImporter.cpp:34–36):
	// under big-endianness the high half is the first four bytes, under little-endianness it
	// is the second four. The LE path used to hard-code the high half to 0, so a file whose
	// upper 32 bits are non-zero decoded as DXT1/DXT5 where upstream refuses — its comment is
	// explicit: "if upper 4B are non-zero, it's some customization; ignored" (:38–40).
	let fmtHi;
	let fmtLo;
	if (bigEndian) {
		fmtHi = u32();
		fmtLo = u32();
	} else {
		fmtLo = u32();
		fmtHi = u32();
	}
	let format = PVRZFormat.UNSUPPORTED;
	if (fmtHi === 0) {
		if (fmtLo === 7) format = PVRZFormat.DXT1;
		else if (fmtLo === 11) format = PVRZFormat.DXT5;
	}
	if (format === PVRZFormat.UNSUPPORTED) {
		// PVRZImporter.cpp:46–49 — Log(ERROR, "PVRZImporter", "Unsupported texture format");
		// return false. The message carries the refusal; the importer's callers log it with the
		// page name (core/Resources/tilesets.js:99–110).
		throw new BinaryFormatError("pvrz: unsupported texture format");
	}
	r.seek(r.Pos + 4, GEM_STREAM_START); // color space
	if (u32() !== 0) throw new BinaryFormatError("pvrz: unsupported channel access type");
	const height = u32() | 0; // h is stored before w
	const width = u32() | 0;
	if (height < 0 || width < 0) {
		// PVRZImporter.cpp:76–78 logs ERROR and CARRIES ON (the decode's own bounds check is
		// the real guard). DELIBERATE DEVIATION, marked per AGENTS.md rule 1 (W18-S5-07): the
		// two reads are an `int` view of an `ieDword`, so 0xFFFFFFFF arrives as -1, and the very
		// next `new Uint32Array(w * h)` in decodePvrz throws an unlogged RangeError — or, for a
		// merely huge value, allocates until the heap dies (rule 21). Refusing here is the same
		// refusal upstream's GetSprite2D makes one layer later, with a message the caller logs
		// (core/Resources/tilesets.js:99–110). Goes in docs/engine/decisions.md.
		throw new BinaryFormatError("pvrz: negative dimension");
	}
	for (let i = 0; i < 4; i++) {
		if (u32() !== 1) throw new BinaryFormatError("pvrz: depth/faces/surfaces/mipmaps != 1");
	}
	const metaDataSize = u32();
	if (metaDataSize > 0) r.seek(r.Pos + metaDataSize, GEM_STREAM_START);
	return { format, width, height, data: bytes.subarray(r.Pos) };
}

/**
 * The `DecompressStream` (Plugin.h:46) half of `PVRZImporter::Import`: inflate the payload that
 * follows the consumed signature dword. A caller may hand us a CompressionService (or a raw
 * `inflate`), but the engine also owns the compressor plugin, installed once at boot
 * (`setZLibCodec`), exactly like `parseBamSync`. Returns null when nothing can inflate.
 */
function inflatePayload(src, opts) {
	const inflateSync = opts.compression?.inflateSync;
	if (inflateSync) return inflateSync(src);
	if (opts.inflate) return opts.inflate(src);
	const chunks = [];
	const out = {
		write(b) {
			chunks.push(b);
			return b.length;
		},
	};
	if (new ZLibManager().decompress(out, new MemoryStream("pvrz", src), 0) !== 0) return null;
	let total = 0;
	for (const c of chunks) total += c.length;
	const merged = new Uint8Array(total);
	let at = 0;
	for (const c of chunks) {
		merged.set(c, at);
		at += c.length;
	}
	return merged;
}

function readU32BE(r) {
	const b = r.read(4);
	return ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
}

/** GetBlockPixelMask (PVRZImporter.cpp:143–207) — 4x4 bitmap of in-region pixels. */
export function getBlockPixelMask(region, grid, x, y) {
	let pixelMask = 0xffff;
	if (y === grid.y) {
		const yOverlap = region.y % 4;
		if (yOverlap !== 0) for (let by = 0; by < yOverlap; by++) pixelMask &= ~(0xf << (4 * by));
	}
	if (y === grid.h - 1) {
		const yOverlap = (region.y + region.h) % 4;
		if (yOverlap !== 0) for (let by = 4; by > yOverlap; by--) pixelMask &= ~(0xf << (4 * (by - 1)));
	}
	if (x === grid.x) {
		const xOverlap = region.x % 4;
		if (xOverlap !== 0) {
			let rowMask = 0;
			for (let bx = 0; bx < xOverlap; bx++) rowMask |= 1 << bx;
			for (let by = 0; by < 4; by++) pixelMask &= ~(rowMask << (4 * by));
		}
	}
	if (x === grid.w - 1) {
		const xOverlap = (region.x + region.w) % 4;
		if (xOverlap !== 0) {
			let rowMask = 0;
			let matrix = 0;
			for (let bx = 0; bx < xOverlap; bx++) rowMask |= 1 << bx;
			for (let by = 0; by < 4; by++) {
				matrix <<= 4;
				matrix |= rowMask;
			}
			pixelMask &= matrix;
		}
	}
	return pixelMask & 0xffff;
}

/**
 * getSprite2DDXT1/DXT5 (PVRZImporter.cpp:206–360) with extractPalette (:125–139) and the DXT5 alpha
 * table (:296–313), into a picture of 32-bit pixels. Port addition: one table of four colours and one
 * of eight alphas for all blocks, and the pixels go straight to their place (PVRZSPEED-1).
 * @param {{format:number,width:number,height:number,data:Uint8Array}} pvrz
 * @param {{x:number,y:number,w:number,h:number}} reg
 * @param {Uint32Array} out
 * @param {number} origin index of the region's first pixel in `out`
 * @param {number} stride pixels from one row of `out` to the next
 * @param {number} redShift place of red in a pixel, 16 or 0; blue takes the other
 */
function decodeInto(pvrz, reg, out, origin, stride, redShift) {
	const { format, width, height, data } = pvrz;
	if (reg.x < 0 || reg.x + reg.w > width || reg.y < 0 || reg.y + reg.h > height) {
		throw new BinaryFormatError("pvrz: out-of-bounds access");
	}
	if (reg.w === 0 || reg.h === 0) return;
	const isDXT5 = format === PVRZFormat.DXT5;
	const blockSize = isDXT5 ? 16 : 8;
	const blueShift = 16 - redShift;
	const opaque = isDXT5 ? 0 : 0xff000000;
	const blocksPerRow = Math.floor(width / 4);
	const grid = {
		x: reg.x >> 2,
		y: reg.y >> 2,
		w: (reg.x + reg.w + 3) >> 2,
		h: (reg.y + reg.h + 3) >> 2,
	};
	const colors = new Uint32Array(4);
	const alphas = new Uint32Array(8);
	for (let y = grid.y; y < grid.h; y++) {
		const edgeRow = y === grid.y || y === grid.h - 1;
		for (let x = grid.x; x < grid.w; x++) {
			let src = (y * blocksPerRow + x) * blockSize;
			let alphaLow = 0;
			let alphaHigh = 0;
			if (isDXT5) {
				fillAlphas(alphas, data[src], data[src + 1]);
				alphaLow = data[src + 2] | (data[src + 3] << 8) | (data[src + 4] << 16);
				alphaHigh = data[src + 5] | (data[src + 6] << 8) | (data[src + 7] << 16);
				src += 8;
			}
			const color1 = data[src] | (data[src + 1] << 8);
			const color2 = data[src + 2] | (data[src + 3] << 8);
			const b1 = (color1 & 0x1f) * 8;
			const g1 = ((color1 >> 5) & 0x3f) * 4;
			const r1 = (color1 >> 11) * 8;
			const b2 = (color2 & 0x1f) * 8;
			const g2 = ((color2 >> 5) & 0x3f) * 4;
			const r2 = (color2 >> 11) * 8;
			colors[0] = opaque | (r1 << redShift) | (g1 << 8) | (b1 << blueShift);
			colors[1] = opaque | (r2 << redShift) | (g2 << 8) | (b2 << blueShift);
			if (isDXT5 || color1 > color2) {
				colors[2] =
					opaque |
					((((r1 * 2 + r2) / 3) | 0) << redShift) |
					((((g1 * 2 + g2) / 3) | 0) << 8) |
					((((b1 * 2 + b2) / 3) | 0) << blueShift);
				colors[3] =
					opaque |
					((((r1 + r2 * 2) / 3) | 0) << redShift) |
					((((g1 + g2 * 2) / 3) | 0) << 8) |
					((((b1 + b2 * 2) / 3) | 0) << blueShift);
			} else {
				colors[2] =
					opaque |
					(((r1 + r2) >> 1) << redShift) |
					(((g1 + g2) >> 1) << 8) |
					(((b1 + b2) >> 1) << blueShift);
				colors[3] = 0; // transparent black (DXT1 1-bit alpha)
			}
			const mask =
				edgeRow || x === grid.x || x === grid.w - 1 ? getBlockPixelMask(reg, grid, x, y) : 0xffff;
			const first = origin + (y * 4 - reg.y) * stride + (x * 4 - reg.x);
			for (let row = 0; row < 4; row++) {
				const at = first + row * stride;
				const bits = data[src + 4 + row];
				const alphaRow = (row < 2 ? alphaLow : alphaHigh) >> (row & 1 ? 12 : 0);
				for (let column = 0; column < 4; column++) {
					if ((mask & (1 << (row * 4 + column))) === 0) continue;
					const color = colors[(bits >> (column * 2)) & 3];
					out[at + column] = isDXT5 ? color | alphas[(alphaRow >> (column * 3)) & 7] : color;
				}
			}
		}
	}
}

/**
 * Decode a PVRZ to ARGB32 pixels (getSprite2DDXT1/DXT5, PVRZImporter.cpp:206–360).
 * @param {{format:number,width:number,height:number,data:Uint8Array}} pvrz
 * @param {{x:number,y:number,w:number,h:number}} [region] defaults to full image
 * @returns {{width:number,height:number,pixels:Uint32Array}}
 */
export function decodePvrz(pvrz, region) {
	const reg = region ?? { x: 0, y: 0, w: pvrz.width, h: pvrz.height };
	const pixels = new Uint32Array(Math.max(0, reg.w * reg.h));
	decodeInto(pvrz, reg, pixels, 0, reg.w, 16);
	if (reg.w === 0 || reg.h === 0) return { width: 0, height: 0, pixels };
	return { width: reg.w, height: reg.h, pixels };
}

/** Decode the same PVRZ region in the engine's RGBA byte layout (red in the lowest byte). */
export function decodePvrzRgba(pvrz, region) {
	const reg = region ?? { x: 0, y: 0, w: pvrz.width, h: pvrz.height };
	const pixels = new Uint32Array(Math.max(0, reg.w * reg.h));
	decodeInto(pvrz, reg, pixels, 0, reg.w, 0);
	return new Uint8Array(pixels.buffer);
}

export const PVRZ_BLOCK_SIZE = 28;

/**
 * The resource source a PVRZ page is fetched through (`mos%04d`). In GemRB the importer asks the
 * global gamedata (`MOSImporter.cpp:47–110`, `BAMImporter.cpp:177–231`), which always exists; in
 * this port a host may hand one per call, and boot installs the game's own source here once
 * (`core/Resources/game-sources.js`), the same way `setZLibCodec` installs the compressor. The
 * per-call option still wins.
 * @type {{getBytesSync: (ref: string, type: number) => Uint8Array|null}|null}
 */
let pvrzPageSource = null;

/** Install the game resource source used to resolve PVRZ pages (boot). */
export function setPvrzPageSource(source) {
	pvrzPageSource = source;
}

/**
 * BAMImporter.cpp:177–231 and MOSImporter.cpp:47–110 store and copy the same
 * block records. The last page stays loaded across successive frames.
 */
export class PvrzBlockReader {
	/** @param {PvrzBlockOptions} [options] */
	constructor({ scheduler, compression } = {}) {
		this.scheduler = scheduler;
		this.compression = compression;
		this.lastPage = -1;
		this.pvrz = null;
	}

	decode(reader, width, height, count) {
		const source = this.scheduler ?? pvrzPageSource;
		if (count && !source) {
			throw new UnsupportedFormatError("Decoding PVRZ blocks needs a resource source", {
				file: reader.originalfile,
			});
		}
		const pixels = new Uint32Array(width * height);
		for (let i = 0; i < count; i++) {
			const context = { file: reader.originalfile, offset: reader.Pos };
			const page = reader.readDword();
			const x = reader.readDwordSigned();
			const y = reader.readDwordSigned();
			const w = reader.readDwordSigned();
			const h = reader.readDwordSigned();
			const destX = reader.readDwordSigned();
			const destY = reader.readDwordSigned();
			if (w === 0 || h === 0) continue; // PVRZImporter.cpp:112–114 returns no sprite.
			if (w < 0 || h < 0 || destX < 0 || destX + w > width || destY < 0 || destY + h > height) {
				throw new BinaryFormatError("PVRZ block exceeds bitmap bounds", context);
			}
			if (page !== this.lastPage) {
				const ref = `mos${String(page).padStart(4, "0")}`;
				const bytes = source.getBytesSync(ref, TYPE_BY_EXT.pvrz);
				// Both C++ importers assume the page exists. Surface a failed lookup as an import error.
				if (!bytes) throw new BinaryFormatError(`Missing PVRZ page ${ref}`, context);
				this.pvrz = parsePvrz(bytes, { compression: this.compression });
				this.lastPage = page;
			}
			const pageW = this.pvrz.width;
			const pageH = this.pvrz.height;
			if (x < 0 || x + w > pageW || y < 0 || y + h > pageH) {
				// PVRZImporter.cpp:107–110 logs and returns no sprite; MOSImporter::Blit and
				// BAMImporter's blit then skip just this block (MOSImporter.cpp:57–60,
				// BAMImporter.cpp:213–216), so the rest of the image still assembles. IWD:EE's
				// GOPSNDSB reads 0..995 wide from its 512-wide page 28.
				Log(
					LogLevel.ERROR,
					"PVRZImporter",
					"Out-of-bounds access: {} block {} reads {}x{} at ({},{}) from mos{} ({}x{}); block skipped",
					context.file,
					i,
					w,
					h,
					x,
					y,
					String(page).padStart(4, "0"),
					pageW,
					pageH,
				);
				continue;
			}
			decodeInto(this.pvrz, { x, y, w, h }, pixels, destY * width + destX, width, 0);
		}
		return new Uint8Array(pixels.buffer);
	}
}

/**
 * @typedef {object} PvrzBlockOptions
 * @property {Pick<import("@gemrb-js/engine/core/Resources/game-sources.js").ResourceBytes, "getBytesSync">} [scheduler]
 * @property {Partial<Pick<import("../../core/Resources/contracts.js").CompressionService, "inflate" | "inflateSync">>} [compression]
 */

/** DXT5 alpha block (PVRZImporter.cpp:296–313): the eight alphas, already in the top byte. */
function fillAlphas(alphas, a0, a1) {
	alphas[0] = a0 << 24;
	alphas[1] = a1 << 24;
	if (a0 > a1) {
		for (let i = 1; i < 7; i++) alphas[i + 1] = (((7 - i) * a0 + i * a1) / 7) << 24;
	} else {
		for (let i = 1; i < 5; i++) alphas[i + 1] = (((5 - i) * a0 + i * a1) / 5) << 24;
		alphas[6] = 0;
		alphas[7] = 0xff000000;
	}
}
