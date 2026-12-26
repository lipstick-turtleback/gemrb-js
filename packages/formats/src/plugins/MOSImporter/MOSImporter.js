// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MOSImporter/MOSImporter.cpp plugins/MOSImporter/MOSImporter.h
// Purpose: MOSImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): MOS decode folded into this engine plugin ---
// Moved from @grb/core formats/mos.js. Uses the canonical engine Palette
// (core/Palette.js, Color-array per Palette.h). BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { Palette } from "../../core/Palette.js";
import { Region } from "../../core/Region.js";
import { Sprite2D } from "../../core/Sprite2D.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { PixelFormat } from "../../core/Video/Pixels.js";
import { PVRZ_BLOCK_SIZE, PvrzBlockReader } from "../PVRZImporter/PVRZImporter.js";
import { ZLibManager } from "../ZLibManager/ZLibManager.js";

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
/** The V1 colour key. `green_mask = 0x0000ff00` (MOSImporter.cpp:165) is byte-identical
 * in this port's layout: `PixelFormat.rgba32Bit` swaps R and B for r,g,b,a byte order
 * (Pixels.js:101–107), never G. */
const GREEN_KEY = 0x0000ff00;
/** @typedef {import("../PVRZImporter/PVRZImporter.js").PvrzBlockOptions} MosOptions */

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
				// Raw file bytes: the colour key below compares the untouched word.
				const palette = Palette.fromRGBA(reader.read(1024));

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
						// MOSImporter.cpp:148–154 copies the four file bytes, and :164–167 names the
						// THIRD one red (red_mask 0x00ff0000): the palette is BGRA, whatever the
						// `Color` members it passes through are called (MOS-1).
						rgba[d] = pal[p + 2];
						rgba[d + 1] = pal[p + 1];
						rgba[d + 2] = pal[p];
						// MOSImporter.cpp:154 copies `Col[*bp].a` into the pixel and :167–169
						// publish `HasColorKey/ColorKey = green_mask` on a format whose amask is
						// **0** — so that alpha byte never reaches a consumer: `ReadRGBA` answers
						// `format.Amask ? … : (pixel == ColorKey ? 0 : 255)`
						// (Video/Pixels.cpp:193–201). Running the same arithmetic here (this
						// port's host reads the RGBA buffer directly, so the key has to land in
						// the buffer) reproduces upstream's pixels exactly, `Col.a` included in
						// the word. W18-S5-05: the old test rebuilt the word from the RGB triple
						// alone, so a keyed colour with a non-zero alpha byte also went
						// transparent, and the format carried no key at all.
						const word =
							(pal[p] | (pal[p + 1] << 8) | (pal[p + 2] << 16) | (pal[p + 3] << 24)) >>> 0;
						rgba[d + 3] = word === GREEN_KEY ? 0 : 255;
					}
				}
			}
		}
		return { width: w, height: h, rgba };
	}

	/** MOSImporter.cpp:47–75,86–110 — assemble page rectangles in file order. */
	#decodeV2() {
		const { name, width, height, data, v2 } = this;
		if (!v2) throw new BinaryFormatError("Missing MOS V2 layout", { file: name });
		const reader = new MemoryStream(name, data);
		reader.seek(v2.blockOffset, GEM_STREAM_START);
		const rgba = new PvrzBlockReader(v2).decode(reader, width, height, v2.blockCount);
		return { width, height, rgba };
	}

	/** GetSprite2D (MOSImporter.cpp:77–110,164–171). V1 publishes upstream's colour-key pair. */
	getSprite2D() {
		const { width, height, rgba } = this.decode();
		const format = PixelFormat.rgba32Bit();
		// MOSImporter.cpp:164–169 (GetSprite2Dv1): `PixelFormat fmt(4, red_mask, green_mask,
		// blue_mask, 0); fmt.HasColorKey = true; fmt.ColorKey = green_mask;`. The V2 path
		// (:107) builds `PixelFormat::ARGB32Bit()` with no key, so the pair belongs to V1
		// only. Same word as the PLT importer (W18-S5-04): the green mask is 0x0000ff00 in
		// both mask layouts, because rgba32Bit swaps R and B, not G.
		if (this.version !== "V2") {
			format.HasColorKey = true;
			format.ColorKey = format.Gmask; // == green_mask 0x0000ff00
		}
		return new Sprite2D(new Region(0, 0, width, height), rgba, format, width * 4);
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
	if (__checkSig(new MemoryStream(name, bytes), 0, MOS_C1) && options.compression?.inflate) {
		return readMos(name, await options.compression.inflate(bytes.subarray(12)), options);
	}
	return parseMosSync(resource, options);
}

/**
 * Import on first use as GemRB does (MOSImporter.cpp:15–23).
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {MosOptions} [options]
 * @returns {Mos}
 */
export function parseMosSync({ name, bytes }, options = {}) {
	if (!__checkSig(new MemoryStream(name, bytes), 0, MOS_C1)) return readMos(name, bytes, options);
	// MOSCV1: signature and length word followed by zlib data. A caller's CompressionService is
	// an override; when it is absent the inflate goes through the engine's own ZLibManager —
	// upstream's MOSImporter.cpp:15–23 calls DecompressStream (Plugin.h:46–57 →
	// CacheCompressedStream → ZLibManager), an always-loaded plugin, so no caller has to hand
	// the importer a compressor. Without that fallback every compressed GUI background in the
	// retail install (617 MOS files) refused to open (round 1512).
	const inflated = inflateMosPayload(bytes.subarray(12), options);
	if (!inflated) {
		throw new UnsupportedFormatError("Compressed MOS (MOSCV1) needs a zlib codec", { file: name });
	}
	return readMos(name, inflated, options);
}

/**
 * The `DecompressStream` (Plugin.h:46) half of `MOSImporter::Import`: inflate the zlib payload
 * after the signature + length word. Returns null when nothing can inflate.
 */
function inflateMosPayload(src, options) {
	const inflateSync = options.compression?.inflateSync;
	if (inflateSync) return inflateSync(src);
	const chunks = [];
	const out = {
		write(b) {
			chunks.push(b);
			return b.length;
		},
	};
	if (new ZLibManager().decompress(out, new MemoryStream("mos", src), 0) !== 0) return null;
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

// Rule-21 hardening (w7 V8): the oracle's `malloc(size.Area()*4)` is unguarded
// (MOSImporter.cpp:29–34,88), but in JS a 20-byte corrupt header can request
// ~17 GB (two uint16 dims). Cap the RGBA buffer at 1 GiB (268 Mpx — far above any
// real IE area MOS, ~4096×4096) and refuse loudly instead of OOMing.
const MAX_MOS_RGBA_BYTES = 1 << 30;

function checkMosDimensions(name, width, height) {
	if (width <= 0 || height <= 0 || width * height * 4 > MAX_MOS_RGBA_BYTES) {
		throw new BinaryFormatError(
			`MOS ${name}: dimensions ${width}x${height} exceed the ${MAX_MOS_RGBA_BYTES}-byte RGBA cap`,
			{ file: name, width, height },
		);
	}
}

function readMos(name, data, options) {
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
		checkMosDimensions(name, width, height); // rule 21 (w7 V8)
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
		checkMosDimensions(name, width, height); // rule 21 (w7 V8) — same RGBA cap as V1
		if (
			(blockCount && blockOffset < HEADER_SIZE) ||
			blockOffset + blockCount * PVRZ_BLOCK_SIZE > data.length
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
