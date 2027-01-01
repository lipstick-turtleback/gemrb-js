// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BAMImporter/BAMImporter.cpp plugins/BAMImporter/BAMImporter.h
// Purpose: BAMImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): BAM decode folded into this engine plugin ---
// Moved from @grb/core formats/bam.js. Uses the canonical engine Palette
// (core/Palette.js, Color-array per Palette.h). BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { AnimationFactory, CycleEntry } from "../../core/AnimationFactory.js";
import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { Region } from "../../core/Geometry.js";
import { LOG_LEVEL, mainLogger } from "../../core/Logging/MainLogger.js";
import { applyPalette, Palette } from "../../core/Palette.js";
import { Sprite2D } from "../../core/Sprite2D.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { PixelFormat } from "../../core/Video/Pixels.js";
import { decodeRLEData } from "../../core/Video/RLE.js";
import { PVRZ_BLOCK_SIZE, PvrzBlockReader } from "../PVRZImporter/PVRZImporter.js";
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

// BAM sprite decoder — "BAM V1  ", "BAM V2  ", and zlib'd "BAMCV1  ".
// Ported from GemRB plugins/BAMImporter/BAMImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

const BAM_V1 = "BAM V1  ";
const BAM_V2 = "BAM V2  ";
const BAM_C1 = "BAMCV1  ";

// GetV2Frame (BAMImporter.cpp:199) uses a 32-bit sprite with alpha. The JS
// PVRZ block decoder writes RGBA bytes, so the masks match that byte order.
const BAM_RGBA = PixelFormat.rgba32Bit();

/** @typedef {import("../PVRZImporter/PVRZImporter.js").PvrzBlockOptions} BamOptions */

/**
 * @typedef {object} BamFrame
 * @property {number} w
 * @property {number} h
 * @property {number} x Frame blit offset X.
 * @property {number} y Frame blit offset Y.
 * @property {boolean} rle Whether the stored data is RLE-compressed.
 * @property {number} dataOffset Absolute offset of the pixel data (V1).
 * @property {number} [dataBlockIdx] Index into the PVRZ block table (V2).
 * @property {number} [dataBlockCount] Number of blocks (V2).
 */

/**
 * A parsed BAM sprite group.
 */
export class Bam {
	/**
	 * @param {string} name Resource name for error messages.
	 * @param {"V1" | "V2"} version
	 * @param {Uint8Array} data The (possibly decompressed) BAM stream.
	 * @param {BamFrame[]} frames
	 * @param {{framesCount: number, firstFrame: number}[]} cycles
	 * @param {number} compressedColorIndex Palette index drawn transparent for RLE frames.
	 * @param {Palette | null} palette V1 embedded palette.
	 * @param {Uint16Array | null} [flt] Frame Lookup Table (V1): cycle entries index this
	 *   table, not the physical frame array. Null means identity.
	 */
	constructor(name, version, data, frames, cycles, compressedColorIndex, palette, flt = null) {
		this.name = name;
		this.version = version;
		this.data = data;
		this.frames = frames;
		this.cycles = cycles;
		this.compressedColorIndex = compressedColorIndex;
		this.palette = palette;
		this.flt = flt;
		this.v2 = null;
	}

	/**
	 * Resolve a cycle-logical frame index to its physical frame slot.
	 * Parity: `frames[FLTable[i]]` (AnimationFactory.cpp:36, :54).
	 * @param {number} index Cycle-relative (FLT) frame index.
	 * @returns {number} Physical index into `this.frames`.
	 */
	frameIndexOf(index) {
		return this.flt ? this.flt[index] : index;
	}

	/**
	 * Total cycle-logical frame slots: the FLT length, else the frame array.
	 * @returns {number}
	 */
	get logicalFrameCount() {
		return this.flt ? this.flt.length : this.frames.length;
	}

	/**
	 * Decode one frame to palette indices. Takes a cycle-logical frame index
	 * (as produced by `cycle.firstFrame + i`) and resolves it through the FLT,
	 * mirroring AnimationFactory::GetFrame (AnimationFactory.cpp:44–59).
	 * @param {number} index
	 * @returns {{w: number, h: number, x: number, y: number, indices: Uint8Array}}
	 */
	decodeFrameIndices(index) {
		const mapped = this.frameIndexOf(index);
		const frame = this.frames[mapped];
		if (!frame) {
			// An FLT slot holding 0xffff is `AnimationFactory::InvalidIndex` — a logical frame
			// that maps to no physical one. Shipped water/animation BAMs use them (WPLA*/WPLB*
			// in the retail install are 3/4 holes), and GemRB indexes `frames[0xffff]`
			// unconditionally (AnimationFactory.cpp:36,54), i.e. past the end. The port's
			// AnimationFactory already yields an empty slot for such a mapping
			// (AnimationFactory.js getFrameWithoutCycle), so report the same thing here rather
			// than refusing the whole file; a slot that is not a hole is still an error.
			if (this.flt?.[index] === 0xffff) return null; // InvalidIndex, not a stray offset
			throw new BinaryFormatError(`No frame ${index}`, { file: this.name });
		}
		if (this.version === "V2") {
			throw new UnsupportedFormatError("BAM V2 frames have RGBA pixels");
		}
		return this.#decodeV1(frame, index);
	}

	/** BAMImporter.cpp:134–171 — decode one physical V1 frame. */
	#decodeV1(frame, index) {
		if (frame.rle) {
			// ReadRLESource: read up to 2*w*h bytes, then decode.
			const maxLen = Math.min(this.data.length - frame.dataOffset, frame.w * frame.h * 2);
			const raw = this.data.subarray(frame.dataOffset, frame.dataOffset + maxLen);
			return {
				w: frame.w,
				h: frame.h,
				x: frame.x,
				y: frame.y,
				indices: decodeRLEData(raw, { w: frame.w, h: frame.h }, this.compressedColorIndex),
			};
		}
		const end = frame.dataOffset + frame.w * frame.h;
		if (end > this.data.length) {
			throw new BinaryFormatError(
				`Frame ${index} pixel data runs past end of file (need offset ${end}, have ${this.data.length})`,
				{ file: this.name, offset: frame.dataOffset },
			);
		}
		return {
			w: frame.w,
			h: frame.h,
			x: frame.x,
			y: frame.y,
			indices: this.data.slice(frame.dataOffset, end),
		};
	}

	/**
	 * Decode one logical frame to RGBA.
	 * @param {number} index
	 * @param {Palette} [palette] Override the embedded V1 palette.
	 * @returns {{w: number, h: number, x: number, y: number, rgba: Uint8Array}}
	 */
	decodeFrame(index, palette) {
		if (this.version === "V2") {
			const frame = this.frames[index];
			if (!frame) throw new BinaryFormatError(`No frame ${index}`, { file: this.name });
			return this.#decodeV2(frame);
		}
		const decoded = this.decodeFrameIndices(index);
		if (!decoded) return null; // FLT hole (see decodeFrameIndices)
		const { w, h, x, y, indices } = decoded;
		const pal = palette ?? this.palette;
		if (!pal) {
			throw new BinaryFormatError("BAM V1 frame needs a palette", { file: this.name });
		}
		return { w, h, x, y, rgba: applyPalette(indices, pal, this.compressedColorIndex) };
	}

	/** BAMImporter.cpp:177–200 — each frame uses a range of the shared block table. */
	#decodeV2({ x, y, w, h, dataBlockIdx, dataBlockCount }) {
		if (!this.v2)
			throw new UnsupportedFormatError("Missing BAM V2 block layout", { file: this.name });
		const { blockOffset, blockCount, blocks } = this.v2;
		const offset = blockOffset + dataBlockIdx * PVRZ_BLOCK_SIZE;
		if (dataBlockCount > 0 && dataBlockIdx + dataBlockCount > blockCount) {
			throw new BinaryFormatError("BAM V2 frame exceeds the PVRZ block table", {
				file: this.name,
				offset,
			});
		}
		const reader = new MemoryStream(this.name, this.data);
		reader.seek(offset, GEM_STREAM_START);
		const rgba = blocks.decode(reader, w, h, dataBlockCount);
		return { w, h, x, y, rgba };
	}

	/** GetCycleCount (BAMImporter.h:48–51) — `cycles.size()`, used by BAMFontManager. */
	getCycleCount() {
		return this.cycles.length;
	}

	/**
	 * GetPalette (BAMImporter.cpp:283–294) — the debug accessor: 256 palette indices laid out
	 * as a 16×16 paletted sprite (VideoDriver::CreateSprite becomes a Sprite2D, the video seam's
	 * own container). Returns null when the file carries no V1 palette.
	 * @returns {import("../../core/Sprite2D.js").Sprite2D|null}
	 */
	getPalette() {
		if (!this.palette) return null;
		const indices = new Uint8Array(256);
		for (let i = 0; i < 256; i++) indices[i] = i;
		return new Sprite2D(
			new Region(0, 0, 16, 16),
			indices,
			// PixelFormat::Paletted8Bit(palette) — the defaults (no colour key, key 0), NOT the
			// frame path's (true, CompressedColorIndex) (:286 vs :170).
			PixelFormat.paletted8Bit(this.palette),
			16,
		);
	}

	/**
	 * BAMImporter.cpp:253–278 — decode physical frames once, then keep the original FLT.
	 * `allowCompression` (the `.h:52` default is true) only decides whether an RLE frame stays
	 * compressed inside the sprite; the port's blit path takes explicit pixels, so `#decodeV1`
	 * expands RLE at load time and both flag values yield the same sprite. The parameter is
	 * kept for callers (and documented as a deviation in docs/engine/decisions.md, r1744 S5-12).
	 */
	getAnimationFactory({
		logger = mainLogger,
		getMilliseconds,
		getAnimationFPS,
		allowCompression = true,
	} = {}) {
		const cycles = this.cycles.map((cycle) => new CycleEntry(cycle.framesCount, cycle.firstFrame));
		const frames = this.frames.map((frame, index) => {
			const bounds = new Region(frame.x, frame.y, frame.w, frame.h);
			try {
				if (this.version === "V2") {
					const { rgba } = this.#decodeV2(frame);
					return new Sprite2D(bounds, rgba, BAM_RGBA, frame.w * 4);
				}
				if (!this.palette) {
					throw new BinaryFormatError("BAM V1 frame needs a palette", { file: this.name });
				}
				const { indices } = this.#decodeV1(frame, index);
				const format = PixelFormat.paletted8Bit(this.palette, true, this.compressedColorIndex);
				return new Sprite2D(bounds, indices, format, frame.w);
			} catch (err) {
				logger.once?.(
					`bam-frame:${this.name}:${index}`,
					LOG_LEVEL.WARNING,
					"BAMImporter",
					"{} frame {} not decodable: {}",
					this.name,
					index,
					err?.message ?? err,
				);
				return null;
			}
		});
		const flt = this.flt ?? this.frames.map((_, index) => index);
		return new AnimationFactory(this.name, frames, cycles, flt, {
			getMilliseconds,
			getAnimationFPS,
		});
	}
}

/** Decode an uncompressed BAM V1/V2 byte image. */
function readBam(name, data, options) {
	const reader = new MemoryStream(name, data);
	if (__checkSig(reader, 0, BAM_V1)) {
		return readBamV1(name, data, reader);
	}
	if (__checkSig(reader, 0, BAM_V2)) {
		return readBamV2(name, data, reader, options);
	}
	throw new BinaryFormatError(
		`Not a BAM file (signature ${JSON.stringify(__readText(reader, 8))})`,
		{
			file: name,
		},
	);
}

/**
 * Parse a BAM synchronously, the way GemRB's BAMImporter::Import does: a BAMCV1 container is
 * inflated in place (BAMImporter.cpp: CacheCompressedStream → ZLibManager) through the
 * platform zlib codec installed with setZLibCodec, or `options.compression.inflateSync`.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {BamOptions} [options]
 * @returns {Bam}
 */
export function parseBamSync(resource, options = {}) {
	const { name, bytes } = resource;
	let data = bytes;
	if (__checkSig(new MemoryStream(name, data), 0, BAM_C1)) {
		// BAMCV1: signature, u32 uncompressed size, then a zlib stream to EOF.
		const src = new MemoryStream(name, bytes.subarray(8 + 4));
		const out = {
			chunks: [],
			write(b) {
				this.chunks.push(b);
				return b.length;
			},
		};
		const inflateSync = options.compression?.inflateSync;
		if (inflateSync) {
			data = inflateSync(bytes.subarray(8 + 4));
		} else if (new ZLibManager().decompress(out, src, 0) === 0) {
			data = out.chunks[0];
		} else {
			throw new UnsupportedFormatError("Compressed BAM (BAMCV1) needs a zlib codec");
		}
	}
	return readBam(name, data, options);
}

/**
 * Parse a BAM from its bytes, transparently inflating BAMCV1 containers. Async facade kept for
 * hosts holding only an async CompressionService; prefers the synchronous path.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {BamOptions} [options]
 * @returns {Promise<Bam>}
 */
export async function parseBam(resource, options = {}) {
	const { name, bytes } = resource;
	if (__checkSig(new MemoryStream(name, bytes), 0, BAM_C1) && !options.compression?.inflateSync) {
		const { compression } = options;
		if (!compression?.inflate) return parseBamSync(resource, options);
		return readBam(name, await compression.inflate(bytes.subarray(8 + 4)), options);
	}
	return parseBamSync(resource, options);
}

/** @param {BinaryReader} reader Positioned at offset 8 (after signature). */
function readBamV1(name, data, reader) {
	reader.seek(8, GEM_STREAM_START);
	const frameCount = reader.readWord();
	const cycleCount = reader.readByte();
	const compressedColorIndex = reader.readByte();
	const framesOffset = reader.readDword();
	const paletteOffset = reader.readDword();
	// FLTOffset: the Animation Pointer Table (Frame Lookup Table). Cycle entries
	// index the FLT, and the FLT maps to physical frames (CacheFLT,
	// BAMImporter.cpp:233-250; frames[FLTable[i]], AnimationFactory.cpp:36).
	const fltOffset = reader.readDword();

	const frames = readFrames(reader, frameCount, framesOffset, "V1");
	const cycles = readCycles(reader, cycleCount);
	const flt = readFlt(name, reader, data, fltOffset, cycles);

	let palette = null;
	if (paletteOffset !== 0 && paletteOffset + 1024 <= data.length) {
		palette = Palette.fromBGRA(data.subarray(paletteOffset, paletteOffset + 1024));
	}

	const bam = new Bam(name, "V1", data, frames, cycles, compressedColorIndex, palette, flt);
	bam.fltOffset = fltOffset === 0 ? null : fltOffset;
	return bam;
}

/** BAMImporter.cpp:39–70 — read V2 header and validate its three table ranges. */
function readBamV2(name, data, reader, options) {
	const headerSize = 32;
	if (data.length < headerSize)
		throw new BinaryFormatError("Truncated BAM V2 header", { file: name });
	reader.seek(8, GEM_STREAM_START);
	const frameCount = reader.readDword();
	const cycleCount = reader.readDword();
	const blockCount = reader.readDword();
	const framesOffset = reader.readDword();
	const cyclesOffset = reader.readDword();
	const blockOffset = reader.readDword();
	for (const [offset, count, size] of [
		[framesOffset, frameCount, 12],
		[cyclesOffset, cycleCount, 4],
		[blockOffset, blockCount, PVRZ_BLOCK_SIZE],
	]) {
		if (count && (offset < headerSize || offset + count * size > data.length)) {
			throw new BinaryFormatError("BAM V2 table exceeds file bounds", { file: name, offset });
		}
	}

	const frames = readFrames(reader, frameCount, framesOffset, "V2");
	reader.seek(cyclesOffset, GEM_STREAM_START);
	const cycles = readCycles(reader, cycleCount);
	const bam = new Bam(name, "V2", data, frames, cycles, 0, null);
	bam.v2 = { blockOffset, blockCount, blocks: new PvrzBlockReader(options) };
	return bam;
}

function readFrames(reader, frameCount, framesOffset, version) {
	reader.seek(framesOffset, GEM_STREAM_START);
	const frames = [];
	for (let i = 0; i < frameCount; i++) {
		const w = reader.readWord();
		const h = reader.readWord();
		// BAMImporter.cpp:78–79 reads an unsigned size and a signed point (DataStream.cpp:76–96).
		const x = reader.readWordSigned();
		const y = reader.readWordSigned();
		if (version === "V1") {
			const offset = reader.readDword();
			frames.push({
				w,
				h,
				x,
				y,
				// Bit 31 set means the frame is stored uncompressed (BAMImporter.cpp L84).
				rle: (offset & 0x80000000) === 0,
				dataOffset: offset & 0x7fffffff,
			});
		} else {
			const dataBlockIdx = reader.readWord();
			const dataBlockCount = reader.readWord();
			frames.push({ w, h, x, y, rle: false, dataOffset: 0, dataBlockIdx, dataBlockCount });
		}
	}
	return frames;
}

/**
 * Frame Lookup Table (FLT / Animation Pointer Table). Parity: CacheFLT
 * (BAMImporter.cpp:233-250): entry count is max(firstFrame + framesCount)
 * across all cycles, entries are `index_t` = uint16 (Animation.h:23).
 * Cycle `firstFrame` indexes the FLT, not the frame array; the FLT maps to
 * physical frames, so many logical slots can share one frame (BAMs reuse
 * frames across orientations). Deviation: GemRB reads unconditionally from
 * FLTOffset; a missing or out-of-range table falls back to identity (null).
 *
 * @param {BinaryReader} reader
 * @param {Uint8Array} data
 * @param {number} fltOffset
 * @param {{framesCount: number, firstFrame: number}[]} cycles
 * @returns {Uint16Array | null} null means identity mapping.
 */
function readFlt(name, reader, data, fltOffset, cycles) {
	if (fltOffset === 0) return null;
	let count = 0;
	for (const cycle of cycles) {
		// Port deviation (rule 25; BAMEMPTY-1): a cycle without frames needs no slots. Upstream counts its first frame,
		// 65535 in the eastern half of IWD:EE's goblins with bows, and the whole table was lost past the end of the file.
		if (cycle.framesCount === 0) continue;
		// BAMImporter.cpp:228–250 — the FLT count is index_t (uint16_t); the
		// firstFrame+framesCount sum wraps mod 65536.
		const end = (cycle.firstFrame + cycle.framesCount) & 0xffff;
		if (end > count) count = end;
	}
	if (count === 0) return null;
	// std::vector<index_t> FLT(count) is value-initialised (BAMImporter.cpp:244)
	const flt = new Uint16Array(count);
	if (fltOffset + count * 2 > data.length) {
		// ReadArray past the end fails without a partial copy (MemoryStream.cpp:35–37,
		// FileStream.cpp:122–124), so upstream keeps the zero table: every cycle shows
		// frames[0].
		// Port addition: upstream's failed read is silent; log it (AGENTS.md rule 12).
		mainLogger.once?.(
			`bam-flt-short:${name}`,
			LOG_LEVEL.WARNING,
			"BAMImporter",
			"{}: frame lookup table of {} entries at {} runs past the end ({} bytes); using a zero table",
			name,
			count,
			fltOffset,
			data.length,
		);
		return flt;
	}
	reader.seek(fltOffset, GEM_STREAM_START);
	for (let i = 0; i < count; i++) flt[i] = reader.readWord();
	return flt;
}

/** Cycles directly follow the frame table in V1; V2 seeks first. */
function readCycles(reader, cycleCount) {
	const cycles = [];
	for (let i = 0; i < cycleCount; i++) {
		const framesCount = reader.readWord();
		const firstFrame = reader.readWord();
		cycles.push({ framesCount, firstFrame });
	}
	return cycles;
}
