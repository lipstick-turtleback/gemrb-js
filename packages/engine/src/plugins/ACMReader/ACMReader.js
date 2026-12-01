// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/ACMReader/ACMReader.cpp plugins/ACMReader/ACMReader.h plugins/ACMReader/decoder.cpp (+2 in file index)
// Purpose: ACMReader implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError } from "./../../core/errors.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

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

// SPDX-License-Identifier: GPL-2.0-or-later

const ACM_SIGNATURE = 0x01032897;
const WAVC_HEADER_SIZE = 28;

/** ACM codes run least-significant bit first (unpacker.cpp:62–95). */
class BitReader {
	constructor(reader) {
		this.reader = reader;
		this.buffer = 0;
		this.available = 0;
		this.tailPadding = true;
	}

	read(bits) {
		while (this.available < bits) {
			// GemRB reads zero past the last byte (unpacker.cpp:62–87).
			// Allow the final padding byte used by the BG2 demo streams.
			if (!(this.reader.size - this.reader.Pos) && this.tailPadding) this.tailPadding = false;
			else this.buffer |= this.reader.readByte() << this.available;
			this.available += 8;
		}
		const value = this.buffer & ((1 << bits) - 1);
		this.buffer >>>= bits;
		this.available -= bits;
		return value;
	}
}

// unpacker.cpp:145–429. Odd sparse modes first code pairs of zeros,
// then use the same alphabet as their single-zero counterpart.
const SPARSE = new Map([
	[17, { paired: true, radius: 1 }],
	[18, { paired: false, radius: 1 }],
	[20, { paired: true, radius: 2 }],
	[21, { paired: false, radius: 2 }],
	[23, { paired: true, radius: 3 }],
	[24, { paired: false, radius: 3 }],
	[26, { paired: true, radius: 4 }],
	[27, { paired: false, radius: 4 }],
]);

// Tables 1–3 (unpacker.cpp:10–49) unpack codes as radix-3 or radix-5
// triplets, or radix-11 pairs. The least significant digit comes first.
const GROUPED = new Map([
	[19, { radix: 3, count: 3, width: 5 }],
	[22, { radix: 5, count: 3, width: 7 }],
	[29, { radix: 11, count: 2, width: 7 }],
]);

function sparseValue(bits, radius) {
	if (radius === 1) return bits.read(1) ? 1 : -1;
	if (radius === 3) {
		if (!bits.read(1)) return bits.read(1) ? 1 : -1;
		const value = bits.read(2);
		return value < 2 ? value - 3 : value;
	}
	const value = bits.read(radius === 2 ? 2 : 3);
	return value < radius ? value - radius : value - radius + 1;
}

function unpackBand(bits, block, bands, rows, band, mode, amplitude, name) {
	if (mode === 0) {
		for (let row = 0; row < rows; row++) block[row * bands + band] = 0;
		return;
	}
	if (mode >= 3 && mode <= 16) {
		const bias = 1 << (mode - 1);
		for (let row = 0; row < rows; row++) {
			block[row * bands + band] = amplitude(bits.read(mode) - bias);
		}
		return;
	}
	const sparse = SPARSE.get(mode);
	if (sparse) {
		for (let row = 0; row < rows; row++) {
			const offset = row * bands + band;
			if (sparse.paired && !bits.read(1)) {
				block[offset] = 0;
				if (++row < rows) block[offset + bands] = 0;
			} else {
				block[offset] = bits.read(1) ? amplitude(sparseValue(bits, sparse.radius)) : 0;
			}
		}
		return;
	}
	const group = GROUPED.get(mode);
	if (!group) throw new BinaryFormatError(`Invalid ACM band mode ${mode}`, { file: name });
	const bias = group.radix >> 1;
	for (let row = 0; row < rows; ) {
		let value = bits.read(group.width);
		if (value >= group.radix ** group.count) {
			throw new BinaryFormatError("Invalid ACM grouped value", { file: name });
		}
		for (let i = 0; i < group.count && row < rows; i++, row++) {
			block[row * bands + band] = amplitude((value % group.radix) - bias);
			value = Math.floor(value / group.radix);
		}
	}
}

/**
 * Inverse subband passes (decoder.cpp:23–175). Each column advances
 * through pairs of rows and keeps its last two inputs across blocks.
 * The first pass's history wraps at 16 bits and adds one to column zero.
 */
function synthesize(block, bands, rows, history) {
	let first = true;
	for (let stride = bands >> 1; stride; stride >>= 1) {
		const height = (rows * bands) / stride;
		const memory = history.get(stride);
		for (let col = 0; col < stride; col++) {
			const bias = first && col === 0 ? 1 : 0;
			let prevEven = memory[col * 2];
			let prevOdd = memory[col * 2 + 1];
			for (let row = 0; row < height; row += 2) {
				const offset = row * stride + col;
				const even = block[offset];
				const odd = block[offset + stride];
				block[offset] = prevEven + 2 * prevOdd + even + bias;
				block[offset + stride] = 2 * even - prevOdd - odd + bias;
				prevEven = even;
				prevOdd = odd;
			}
			memory[col * 2] = prevEven;
			memory[col * 2 + 1] = prevOdd;
		}
		first = false;
	}
}

/**
 * ACMReader::Import's signature test (ACMReader.cpp:18–27) — the container sniff
 * every SoundMgr reader does before touching the payload: a "WAVC" RIFF wrapper
 * (whose ACM header starts at offset 28) or a bare native ACM stream (the IP_ACM
 * dword at offset 0). Anything else is another reader's file — on BG2:EE most
 * .wav/.acm resources are Ogg bytes (OGGReader.cpp:161–166).
 * @param {Uint8Array} bytes
 */
export function isAcmSound(bytes) {
	if (!bytes || bytes.length < 4) return false;
	if (
		bytes[0] === 0x57 && // W
		bytes[1] === 0x41 && // A
		bytes[2] === 0x56 && // V
		bytes[3] === 0x43 // C
	) {
		return true;
	}
	return (
		bytes[0] === (ACM_SIGNATURE & 0xff) &&
		bytes[1] === ((ACM_SIGNATURE >>> 8) & 0xff) &&
		bytes[2] === ((ACM_SIGNATURE >>> 16) & 0xff) &&
		bytes[3] === ((ACM_SIGNATURE >>> 24) & 0xff)
	);
}

/**
 * Decode native Interplay ACM or the WAVC-wrapped form used by BG2 sound
 * resources (ACMReader.cpp:11–92). The sample count includes all channels.
 * @param {{ name?: string, bytes: Uint8Array }} resource
 */
export function decodeAcm({ name = "ACM", bytes }) {
	const reader = new MemoryStream(name, bytes);
	if (__readText(reader, 4) === "WAVC") reader.seek(WAVC_HEADER_SIZE, GEM_STREAM_START);
	else reader.seek(0, GEM_STREAM_START);
	if (reader.readDword() !== ACM_SIGNATURE) {
		throw new BinaryFormatError("Invalid ACM signature", { file: name });
	}
	const sampleCount = reader.readDword();
	const channels = reader.readWord();
	const sampleRate = reader.readWord();
	const geometry = reader.readWord();
	const levels = geometry & 15;
	const rows = geometry >>> 4;
	const bands = 1 << levels;
	const blockSize = rows * bands;
	const blockCount = Math.ceil(sampleCount / blockSize);
	// Every block starts with a 20-bit quantizer and one 5-bit code per band.
	if (
		!rows ||
		!sampleRate ||
		!channels ||
		sampleCount % channels ||
		blockCount * (20 + 5 * bands) > (reader.size - reader.Pos + 1) * 8
	) {
		throw new BinaryFormatError("Invalid ACM stream geometry", { file: name });
	}
	// r1626 SD-7 (rule 21): upstream mallocs numSamples*2 unchecked too, but a
	// corrupt header could ask for gigabytes here — cap the allocation well past
	// any real sound (2^28 samples = 512 MB int16) and fail loudly instead.
	if (sampleCount > 2 ** 28) {
		throw new BinaryFormatError("ACM sample count beyond the 2^28 rule-21 cap", { file: name });
	}
	const samples = new Int16Array(sampleCount);
	if (!sampleCount) return { samples, channels, sampleRate };
	const block = new Int32Array(blockSize);
	const history = new Map();
	for (let stride = bands >> 1; stride; stride >>= 1) {
		history.set(
			stride,
			stride === bands >> 1 ? new Int16Array(stride * 2) : new Int32Array(stride * 2),
		);
	}
	const bits = new BitReader(reader);
	for (let start = 0; start < sampleCount; start += blockSize) {
		const bound = 1 << bits.read(4);
		const step = bits.read(16);
		const amplitude = (value) => {
			if (value < -bound || value >= bound) {
				throw new BinaryFormatError("ACM value outside the block quantizer", { file: name });
			}
			return ((value * step) << 16) >> 16; // unpacker.cpp:113–123, signed short
		};
		for (let band = 0; band < bands; band++) {
			unpackBand(bits, block, bands, rows, band, bits.read(5), amplitude, name);
		}
		synthesize(block, bands, rows, history);
		const count = Math.min(blockSize, sampleCount - start);
		for (let i = 0; i < count; i++) samples[start + i] = block[i] >> levels;
	}
	return { samples, channels, sampleRate };
}
