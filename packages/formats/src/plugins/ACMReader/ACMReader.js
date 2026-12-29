// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/ACMReader/ACMReader.cpp plugins/ACMReader/ACMReader.h plugins/ACMReader/decoder.cpp (+2 in file index)
// Purpose: ACMReader implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError } from "../../core/errors.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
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

/** The `return0` fillers (unpacker.cpp:46–51) — see #unpackNextBlock. */
const END_BLOCK_MODES = new Set([1, 2, 25, 28, 30, 31]);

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
 *
 * Geometry (W19-S1-07 — recorded because a wave-19 probe mis-read it): CSubbandDecoder's
 * `block_size` is `1 << lev_cnt` (decoder.h:19–20), NOT the ACM block size
 * `(1 << levels) * subblocks` that ACMReader::Import computes (ACMReader.cpp:51). So
 * `decode_data`'s first pass is `block_size >> 1 == bands >> 1` columns × `blocks << 1 ==
 * 2 * subblocks` rows (:21–32) and every later pass halves the columns and doubles the rows —
 * exactly this ladder, for every `subblocks` value. The first pass's memory is a `short[2]` per
 * column (`(short*) mem_ptr`, :48) and later passes an `int[2]` (:51–137), which is why the
 * `history` arrays below are Int16 for the first stride and Int32 after it. The ladder's
 * arithmetic is bit-identical to `sub_4d3fcc`/`sub_4d420c`; `wave19-s1-acm-synthesize.test.js`
 * pins it against a transcription of both for `subblocks` 1 and 2.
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
 * ACMReader::Import's signature test (ACMReader.cpp:18–28) — the container sniff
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
 * ACMReader (ACMReader.cpp:13–134 / ACMReader.h:19–57) — the ACM SoundMgr.
 *
 * Upstream never materialises a whole sound: the reader keeps the encoded stream, one decoded
 * block (`block`), a cursor into it (`values`) and the number of samples still unread
 * (`samples_left`), and hands out bounded chunks through `read_samples`. The port's earlier free
 * `decodeAcm` allocated the entire sample array up front (and the web adapter a second Float32
 * copy), which rule 21 cannot allow: a corrupt header sized the allocation, not the real sound.
 */
export class AcmReader {
	/**
	 * Import (ACMReader.cpp:11–65). Throws BinaryFormatError where upstream's Import returns
	 * false, because a caller that gets a reader expects a usable one.
	 * @param {{ name?: string, bytes: Uint8Array }} resource
	 */
	constructor({ name = "ACM", bytes } = {}) {
		this.name = name;
		const reader = new MemoryStream(name, bytes);
		// :19–29 — a WAVC RIFF wrapper puts the ACM header at offset 28; a bare IP_ACM stream
		// starts at 0; anything else belongs to another reader.
		if (__readText(reader, 4) === "WAVC") reader.seek(WAVC_HEADER_SIZE, GEM_STREAM_START);
		else reader.seek(0, GEM_STREAM_START);
		if (reader.readDword() !== ACM_SIGNATURE) {
			throw new BinaryFormatError("Invalid ACM signature", { file: name });
		}
		const sampleCount = reader.readDword(); // hdr.samples
		const channels = reader.readWord();
		const sampleRate = reader.readWord();
		const geometry = reader.readWord();
		const levels = geometry & 15;
		const rows = geometry >>> 4; // subblocks
		const bands = 1 << levels;
		const blockSize = rows * bands;

		this.samples = sampleCount; // ACMReader.h:22 (`samples` in SoundMgr)
		this.samplesLeft = sampleCount; // :44 samples_left = samples
		this.channels = channels;
		this.sampleRate = sampleRate;
		this.levels = levels;
		this.subblocks = rows;
		this.blockSize = blockSize;
		this.samplesReady = 0;
		this.valueIndex = 0;
		this.block = null;
		this.reader = reader;
		this.bitReader = null;
		this.history = new Map();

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
		// :52–57 — one decoded block, not the whole sound; the size comes from the header
		// geometry (rows × bands), so a corrupt sample count cannot inflate it.
		this.block = new Int32Array(blockSize);
		this.bitReader = new BitReader(reader);
		for (let stride = bands >> 1; stride; stride >>= 1) {
			this.history.set(
				stride,
				stride === bands >> 1 ? new Int16Array(stride * 2) : new Int32Array(stride * 2),
			);
		}
	}

	/** GetLengthMs (SoundMgr.h:29–35) — ((samples / channels) * 1000) / sampleRate. */
	getLengthMs() {
		if (!this.channels || !this.sampleRate) return 0;
		// SoundMgr.h:29–35 — `((samples / channels) * 1000) / sampleRate` with a
		// `size_t`, a `uint8_t` and a `uint32_t`: two TRUNCATING integer divisions.
		// The siblings already floor (SoundMgr.js:46, OGGReader.js:171); this one
		// returned a fraction (AUD-1).
		return Math.trunc((Math.trunc(this.samples / this.channels) * 1000) / this.sampleRate);
	}

	getChannels() {
		return this.channels;
	}

	getSampleRate() {
		return this.sampleRate;
	}

	/** Total sample count across all channels (SoundMgr::samples). */
	getSampleCount() {
		return this.samples;
	}

	/** make_new_samples (ACMReader.cpp:66–78) — unpack + inverse-transform the next block. */
	makeNewSamples() {
		if (!this.#unpackNextBlock()) return 0;
		this.valueIndex = 0;
		// :72–73 — samples_ready = min(block_size, samples_left), then samples_left -= it.
		this.samplesReady = Math.min(this.blockSize, this.samplesLeft);
		this.samplesLeft -= this.samplesReady;
		return 1;
	}

	/**
	 * read_samples (ACMReader.cpp:80–102) — copy up to `count` samples into `buffer` and return
	 * how many were written. `buffer` may be a subarray; only `count` entries are touched.
	 * @param {Int16Array} buffer
	 * @param {number} count
	 * @returns {number}
	 */
	readSamples(buffer, count) {
		let res = 0;
		while (res < count) {
			if (this.samplesReady === 0) {
				if (this.samplesLeft === 0) break;
				if (!this.makeNewSamples()) break;
			}
			buffer[res] = this.block[this.valueIndex++] >> this.levels; // (short)(*values >> levels)
			res += 1;
			this.samplesReady--;
		}
		return res;
	}

	/**
	 * ReadSamplesIntoChannels (ACMReader.cpp:101–127) — split an interleaved stream into two
	 * planar channel buffers in CHANNEL_SPLIT_SAMPLE_SIZE frames at a time. Upstream reads the
	 * frames into a `char*` scratch buffer; the port takes the two channel buffers directly and
	 * keeps only the scratch sample block.
	 * @param {Int16Array} channel1
	 * @param {Int16Array} channel2
	 * @param {number} numSamples frames to copy
	 * @returns {number} total frames copied
	 */
	readSamplesIntoChannels(channel1, channel2, numSamples) {
		const scratch = new Int16Array(CHANNEL_SPLIT_SAMPLE_SIZE * 2);
		let samplesRead = Math.floor(this.readSamples(scratch, CHANNEL_SPLIT_SAMPLE_SIZE * 2) / 2);
		let totalSamples = samplesRead;
		let z = 0;
		do {
			for (let i = 0; i < samplesRead; i++) {
				channel1[z] = scratch[i * 2];
				channel2[z] = scratch[i * 2 + 1];
				z += 1;
			}
			samplesRead = Math.floor(this.readSamples(scratch, CHANNEL_SPLIT_SAMPLE_SIZE * 2) / 2);
			totalSamples += samplesRead;
		} while (samplesRead > 0 && totalSamples <= numSamples);
		return totalSamples;
	}

	/** The unpack half of make_new_samples: read one block's quantizer + band codes and ring. */
	#unpackNextBlock() {
		if (this.samplesLeft <= 0) return 0;
		const bits = this.bitReader;
		const bands = 1 << this.levels;
		const name = this.name;
		const bound = 1 << bits.read(4);
		const step = bits.read(16);
		const amplitude = (value) => {
			// `buff_middle[value]` after the quantizer fill of unpacker.cpp:113–123: the table is
			// written over `[0, count-1]` and `[-count, -1]` (count = 1 << pwr), i.e. exactly
			// `[-bound, bound-1]` — the domain upstream's unchecked index reads. Marked deviation
			// (rule 12): outside it upstream reads stale heap, the port refuses the block; a legal
			// stream never reaches the branch.
			if (value < -bound || value >= bound) {
				throw new BinaryFormatError("ACM value outside the block quantizer", { file: name });
			}
			return ((value * step) << 16) >> 16; // unpacker.cpp:113–123, signed short
		};
		for (let band = 0; band < bands; band++) {
			// unpacker.cpp:46–51 — the FillerProc table maps modes 1, 2, 25, 28, 30 and 31
			// to `return0`, i.e. get_one_block fails (:128–130) and the reader stops with
			// the samples it already decoded (ACMReader.cpp:68–70, 81–86). They are a
			// graceful end-of-stream, not a corrupt block: the port threw and lost the
			// whole sound.
			const mode = bits.read(5) & 0x1f;
			if (END_BLOCK_MODES.has(mode)) return 0;
			unpackBand(bits, this.block, bands, this.subblocks, band, mode, amplitude, name);
		}
		synthesize(this.block, bands, this.subblocks, this.history);
		return 1;
	}
}

/** ACMReader.cpp:99 — `static constexpr size_t CHANNEL_SPLIT_SAMPLE_SIZE = 2048;` (frames per read). */
export const CHANNEL_SPLIT_SAMPLE_SIZE = 2048;

/**
 * Whole-buffer decode cap (rule 21): 2^24 samples = 32 MiB of int16. Anything larger is a
 * caller that should stream through `AcmReader` instead of materialising the sound.
 */
export const ACM_WHOLE_DECODE_SAMPLES = 2 ** 24;

/**
 * Decode native Interplay ACM or the WAVC-wrapped form into one array — the convenience the
 * hosts and fixtures use. Streaming is `AcmReader`; this drains it in bounded reads, so the only
 * allocation is the result buffer, and it refuses counts past ACM_WHOLE_DECODE_SAMPLES.
 * @param {{ name?: string, bytes: Uint8Array, maxSamples?: number }} resource
 * @returns {{ samples: Int16Array, channels: number, sampleRate: number }}
 */
export function decodeAcm({ name = "ACM", bytes, maxSamples = ACM_WHOLE_DECODE_SAMPLES }) {
	const reader = new AcmReader({ name, bytes });
	const total = reader.getSampleCount();
	if (total > maxSamples) {
		// rule 12 + rule 21: name the refusal and the streaming alternative.
		Log(
			LogLevel.ERROR,
			"ACMReader",
			"{}: {} samples exceed the {} whole-buffer cap — stream it through AcmReader",
			name,
			total,
			maxSamples,
		);
		throw new BinaryFormatError(
			`ACM sample count ${total} beyond the ${maxSamples} whole-buffer cap`,
			{ file: name },
		);
	}
	const samples = new Int16Array(total);
	let read = 0;
	while (read < total) {
		const n = reader.readSamples(samples.subarray(read), total - read);
		if (n === 0) break;
		read += n;
	}
	if (read < total) {
		Log(
			LogLevel.WARNING,
			"ACMReader",
			"{}: stream ended after {} of {} samples",
			name,
			read,
			total,
		);
		return {
			samples: samples.subarray(0, read),
			channels: reader.channels,
			sampleRate: reader.sampleRate,
		};
	}
	return { samples, channels: reader.channels, sampleRate: reader.sampleRate };
}
