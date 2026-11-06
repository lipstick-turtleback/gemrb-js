// BAM sprite decoder — "BAM V1  ", "BAM V2  ", and zlib'd "BAMCV1  ".
// Ported from GemRB plugins/BAMImporter/BAMImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";
import { applyPalette, Palette } from "./palette.js";
import { decodeRLEData } from "./rle.js";

const BAM_V1 = "BAM V1  ";
const BAM_V2 = "BAM V2  ";
const BAM_C1 = "BAMCV1  ";

/**
 * @typedef {object} BamFrame
 * @property {number} w
 * @property {number} h
 * @property {number} x Frame blit offset X.
 * @property {number} y Frame blit offset Y.
 * @property {boolean} rle Whether the stored data is RLE-compressed.
 * @property {number} dataOffset Absolute offset of the pixel data (V1).
 * @property {number} [dataBlockIdx] Block index into the RLE section (V2).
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
	 * @param {Palette | null} palette V1 embedded palette; V2 uses the global palette.
	 */
	constructor(name, version, data, frames, cycles, compressedColorIndex, palette) {
		this.name = name;
		this.version = version;
		this.data = data;
		this.frames = frames;
		this.cycles = cycles;
		this.compressedColorIndex = compressedColorIndex;
		this.palette = palette;
	}

	/**
	 * Decode one frame to palette indices.
	 * @param {number} index
	 * @returns {{w: number, h: number, x: number, y: number, indices: Uint8Array}}
	 */
	decodeFrameIndices(index) {
		const frame = this.frames[index];
		if (!frame) throw new BinaryFormatError(`No frame ${index}`, { file: this.name });
		if (this.version === "V2") {
			throw new UnsupportedFormatError("BAM V2 frame pixels (EE PVRZ pages) are not decoded yet");
		}
		if (frame.rle) {
			// ReadRLESource: read up to 2*w*h bytes, then decode.
			const maxLen = Math.min(this.data.length - frame.dataOffset, frame.w * frame.h * 2);
			const raw = this.data.subarray(frame.dataOffset, frame.dataOffset + maxLen);
			return {
				w: frame.w,
				h: frame.h,
				x: frame.x,
				y: frame.y,
				indices: decodeRLEData(raw, frame.w * frame.h, this.compressedColorIndex),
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
	 * Decode one frame to RGBA. Requires an embedded (V1) palette.
	 * @param {number} index
	 * @param {Palette} [palette] Override palette for V2/global-palette sprites.
	 * @returns {{w: number, h: number, x: number, y: number, rgba: Uint8Array}}
	 */
	decodeFrame(index, palette) {
		const { w, h, x, y, indices } = this.decodeFrameIndices(index);
		const pal = palette ?? this.palette;
		if (!pal) {
			throw new BinaryFormatError(
				"Frame needs a palette: BAM V2 sprites use the global game palette",
				{ file: this.name },
			);
		}
		return { w, h, x, y, rgba: applyPalette(indices, pal, this.compressedColorIndex) };
	}
}

/**
 * Parse a BAM from its bytes, transparently inflating BAMCV1 containers.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {{ compression?: { inflate(bytes: Uint8Array): Promise<Uint8Array> } }} [options]
 * @returns {Promise<Bam>}
 */
export async function parseBam(resource, options = {}) {
	const { name, bytes } = resource;
	let data = bytes;
	const head = new BinaryReader(data, name);
	if (head.checkSignature(0, BAM_C1)) {
		const { compression } = options;
		if (!compression) {
			throw new UnsupportedFormatError("Compressed BAM (BAMCV1) needs a CompressionService");
		}
		// BAMCV1: signature, u32 compressed size, then a zlib stream to EOF.
		const streamStart = 8 + 4;
		data = await compression.inflate(bytes.subarray(streamStart));
	}

	const reader = new BinaryReader(data, name);
	if (reader.checkSignature(0, BAM_V1)) {
		return readBamV1(name, data, reader);
	}
	if (reader.checkSignature(0, BAM_V2)) {
		return readBamV2(name, data, reader);
	}
	throw new BinaryFormatError(`Not a BAM file (signature ${JSON.stringify(reader.readText(8))})`, {
		file: name,
	});
}

/** @param {BinaryReader} reader Positioned at offset 8 (after signature). */
function readBamV1(name, data, reader) {
	reader.seek(8);
	const frameCount = reader.readU16();
	const cycleCount = reader.readU8();
	const compressedColorIndex = reader.readU8();
	const framesOffset = reader.readU32();
	const paletteOffset = reader.readU32();
	// FLTOffset (frame ordering table) follows; animation ordering is handled
	// by the scheduler, so it is parsed only for inspection.
	const fltOffset = reader.readU32();

	const frames = readFrames(reader, frameCount, framesOffset, "V1");
	const cycles = readCycles(reader, cycleCount);

	let palette = null;
	if (paletteOffset !== 0 && paletteOffset + 1024 <= data.length) {
		palette = Palette.fromBGRA(data.subarray(paletteOffset, paletteOffset + 1024));
	}

	const bam = new Bam(name, "V1", data, frames, cycles, compressedColorIndex, palette);
	bam.fltOffset = fltOffset === 0 ? null : fltOffset;
	return bam;
}

/** @param {BinaryReader} reader Positioned at offset 8 (after signature). */
function readBamV2(name, data, reader) {
	reader.seek(8);
	const frameCount = reader.readU32();
	const cycleCount = reader.readU32();
	reader.readU32(); // dataBlockCount
	const framesOffset = reader.readU32();
	const cyclesOffset = reader.readU32();
	reader.readU32(); // DataStart

	const frames = readFrames(reader, frameCount, framesOffset, "V2");
	reader.seek(cyclesOffset);
	const cycles = readCycles(reader, cycleCount);
	// V2 carries no palette (EEs use the global palette) and its frame pixels
	// live in PVRZ pages; metadata only for now.
	return new Bam(name, "V2", data, frames, cycles, 0, null);
}

function readFrames(reader, frameCount, framesOffset, version) {
	reader.seek(framesOffset);
	const frames = [];
	for (let i = 0; i < frameCount; i++) {
		const w = reader.readU16();
		const h = reader.readU16();
		const x = reader.readU16();
		const y = reader.readU16();
		if (version === "V1") {
			const offset = reader.readU32();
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
			const dataBlockIdx = reader.readU16();
			const dataBlockCount = reader.readU16();
			frames.push({ w, h, x, y, rle: true, dataOffset: 0, dataBlockIdx, dataBlockCount });
		}
	}
	return frames;
}

/** Cycles directly follow the frame table in V1; V2 seeks first. */
function readCycles(reader, cycleCount) {
	const cycles = [];
	for (let i = 0; i < cycleCount; i++) {
		const framesCount = reader.readU16();
		const firstFrame = reader.readU16();
		cycles.push({ framesCount, firstFrame });
	}
	return cycles;
}
