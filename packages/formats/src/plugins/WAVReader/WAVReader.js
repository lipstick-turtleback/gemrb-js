// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/WAVReader/WAVReader.cpp plugins/WAVReader/WAVReader.h
// Purpose: WAVReader implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError } from "../../core/errors.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

/**
 * WAV header parsing — port of GemRB `WavPCMReader::Import`
 * (`plugins/WAVReader/WAVReader.cpp:113–176`) plus the `RawPCMReader` sample
 * streaming both abstract `SoundMgr` methods (:44–110).
 *
 * r1690 W10-PLG-4: the sample path used to be declared a host seam, which left
 * `read_samples`/`ReadSamplesIntoChannels` unported — and 8-bit PCM, whose
 * unsigned→signed conversion is engine law (:63–70), silently depended on the host.
 */

const SIZEOF_WAVEFORMATEX = 18; // cWAVEFORMATEX (WAVReader.cpp:6–15)

/**
 * Parse a WAV (RIFF) header.
 * @param {Uint8Array|ArrayBuffer} data
 * @returns {{channels:number, sampleRate:number, bitsPerSample:number,
 *   is16bit:boolean, samples:number, dataOffset:number, dataLength:number}}
 */
export function parseWavHeader(data) {
	const r = new MemoryStream("wav", data);
	const readFourcc = () => {
		const b = r.read(4);
		return b === StreamError ? "" : String.fromCharCode(...b);
	};
	// RIFF signature (WAVReader.cpp:120) — strnicmp, case-INSENSITIVE
	// (the memcmp at :134–135 re-reads the same bytes, so it is always equal).
	if (readFourcc().toUpperCase() !== "RIFF") throw new BinaryFormatError("wav: not RIFF");
	r.seek(0, GEM_STREAM_START);
	readFourcc(); // r_hdr.fourcc ("RIFF")
	r.readDword(); // r_hdr.length
	if (readFourcc() !== "WAVE") throw new BinaryFormatError("wav: not WAVE");
	// fmt chunk (WAVReader.cpp:131–140).
	if (readFourcc() !== "fmt ") throw new BinaryFormatError("wav: missing fmt");
	const fmtLen = r.readDword();
	if (fmtLen > SIZEOF_WAVEFORMATEX) throw new BinaryFormatError("wav: fmt too large");
	const fmtStart = r.Pos;
	// Oracle: memset(&fmt, 0, sizeof(fmt)); str->Read(&fmt, fmt_hdr.length) —
	// (WAVReader.cpp:139–143) — so a short fmt chunk yields ZEROED fields, never
	// bytes past the chunk (r1625, audit A8).
	const fmtBytes = new Uint8Array(SIZEOF_WAVEFORMATEX); // zero-filled
	// fill byte-wise so a truncated fmt chunk still yields zeroed tail fields
	for (let i = 0; i < Math.min(fmtLen, SIZEOF_WAVEFORMATEX); i++) {
		const b = r.read(1);
		if (b === StreamError) break;
		fmtBytes[i] = b[0];
	}
	const fmtView = new DataView(fmtBytes.buffer);
	const formatTag = fmtView.getUint16(0, true); // wFormatTag
	const channels = fmtView.getUint16(2, true); // nChannels
	const sampleRate = fmtView.getUint32(4, true); // nSamplesPerSec
	// nAvgBytesPerSec @8, nBlockAlign @12 — unused by the reader
	const bitsPerSample = fmtView.getUint16(14, true); // wBitsPerSample
	if (formatTag !== 1) throw new BinaryFormatError("wav: not PCM");
	const is16bit = bitsPerSample === 16;
	r.seek(fmtStart + fmtLen, GEM_STREAM_START); // skip any fmt extra bytes
	// data chunk, optionally preceded by a fact chunk (WAVReader.cpp:146–160).
	let fourcc = readFourcc();
	let dataLength = r.readDword();
	if (fourcc === "fact") {
		r.seek(r.Pos + dataLength, GEM_STREAM_START);
		fourcc = readFourcc();
		dataLength = r.readDword();
	}
	if (fourcc !== "data") throw new BinaryFormatError("wav: missing data");
	const dataOffset = r.Pos;
	let samples = dataLength;
	if (is16bit) samples >>= 1;
	return { channels, sampleRate, bitsPerSample, is16bit, samples, dataOffset, dataLength };
}

/** `CHANNEL_SPLIT_BUFFER_SIZE` (WAVReader.cpp:79) — the scratch is 4096 BYTES, so a chunk is
 * `4096 / (2 * bytesPerChannel)` frames: 1024 for a 16-bit stream, 2048 for an 8-bit one. */
export const CHANNEL_SPLIT_BUFFER_SIZE = 4096;
/** Frames per channel-split chunk for a given bit depth (WAVReader.cpp:81–89). */
export const channelSplitFrames = (is16bit) => CHANNEL_SPLIT_BUFFER_SIZE / (2 * (is16bit ? 2 : 1));

/**
 * RawPCMReader (WAVReader.h:25–39) — a headerless PCM stream. `Import` sizes the stream
 * (WAVReader.cpp:44–55) and `read_samples` hands out bounded chunks, converting 8-bit
 * unsigned bytes to signed 16-bit samples in place (:57–76).
 */
export class RawPcmReader {
	/** @param {number} [bits] 16 for a 16-bit stream (WavPCMReader passes 16) */
	constructor(bits = 16) {
		this.is16bit = bits === 16;
		this.samples = 0;
		this.samplesLeft = 0;
		this.channels = 2;
		this.sampleRate = 22050;
		this.bytes = null;
		this.pos = 0;
	}

	/**
	 * RawPCMReader::Import (WAVReader.cpp:44–55): the whole stream is the sample data —
	 * `samples = str->Size()` (halved for 16-bit), `samplesLeft = samples`, cursor at 0.
	 * @param {Uint8Array|ArrayBuffer} data raw PCM bytes
	 * @param {{dataOffset?: number, dataLength?: number}} [range] the data chunk, when known
	 */
	import(data, { dataOffset = 0, dataLength } = {}) {
		const all = data instanceof Uint8Array ? data : new Uint8Array(data);
		const length = Math.min(dataLength ?? all.length - dataOffset, all.length - dataOffset);
		this.bytes = all.subarray(dataOffset, dataOffset + Math.max(0, length));
		this.pos = 0;
		this.samples = this.bytes.length;
		if (this.is16bit) this.samples >>= 1; // each sample has 16 bits
		this.samplesLeft = this.samples;
		return true;
	}

	/**
	 * RawPCMReader::read_samples (WAVReader.cpp:55–77). Clamps to what is left, reads
	 * `count * (is16bit ? 2 : 1)` bytes and returns the SAMPLE count actually produced.
	 * @param {Int16Array} buffer
	 * @param {number} count samples requested
	 * @returns {number} samples written
	 */
	readSamples(buffer, count) {
		if (!this.bytes) return 0;
		const available = Math.min(count, this.samplesLeft);
		if (available <= 0) return 0;
		const bytesPerSample = this.is16bit ? 2 : 1;
		let res = Math.min(available, Math.floor((this.bytes.length - this.pos) / bytesPerSample));
		if (res < 0) res = 0;
		const start = this.pos;
		if (this.is16bit) {
			for (let i = 0; i < res; i++) {
				const o = start + i * 2;
				// little-endian signed 16-bit, exactly what Read() would memcpy
				buffer[i] = ((this.bytes[o] | (this.bytes[o + 1] << 8)) << 16) >> 16;
			}
			this.pos += res * 2;
		} else {
			// 8-bit PCM is UNSIGNED: `alt_buff[(i<<1)+1] = (char)(alt_buff[i] - 0x80)`,
			// `alt_buff[i<<1] = 0` — i.e. a sign-extended high byte (:63–70). Upstream walks
			// backwards because it converts in place; here the source and destination differ.
			for (let i = 0; i < res; i++) {
				const b = this.bytes[start + i];
				buffer[i] = (((b - 0x80) << 8) << 16) >> 16;
			}
			this.pos += res;
		}
		this.samplesLeft -= res;
		return res;
	}

	/**
	 * RawPCMReader::ReadSamplesIntoChannels (WAVReader.cpp:81–110) — split the interleaved
	 * stream into two planar buffers, `channelSplitFrames(is16bit)` frames per read: the
	 * upstream scratch is 4096 BYTES, so a chunk is 1024 frames at 16-bit, 2048 at 8-bit.
	 * @param {Int16Array} channel1
	 * @param {Int16Array} channel2
	 * @param {number} numSamples frames requested
	 * @returns {number} total frames copied
	 */
	readSamplesIntoChannels(channel1, channel2, numSamples) {
		// 4096 bytes per read, whatever the depth (r1705): `str->Read(buffer, 4096)` divided by
		// bytesPerSample, where a frame is 2 samples (WAVReader.cpp:81–89).
		// DEVIATION (wave-14 S2-09): upstream's split copies RAW bytes — `str->Read(buffer.data(),
		// CHANNEL_SPLIT_BUFFER_SIZE)` (WAVReader.cpp:81–110) — and OpenAL is then always asked for
		// 16-bit samples (OpenALAudio.cpp:617–625 alBufferData(..., GetFormatEnum(1, 16), ...)).
		// For a 16-bit WAV the two are identical; for an 8-bit WAV upstream reinterprets raw bytes
		// as 16-bit samples (audible garbage — its own defect), while the port runs the documented
		// ReadSamples conversion (:57–76) so the split is decoded rather than reinterpreted. The
		// chunk geometry is upstream's in both cases.
		const perChunk = channelSplitFrames(this.is16bit) * 2;
		const scratch = new Int16Array(perChunk);
		let samplesRead = Math.floor(this.readSamples(scratch, perChunk) / 2);
		let totalSamples = 0;
		if (samplesRead > 0) totalSamples = samplesRead;
		let z = 0;
		do {
			for (let i = 0; i < samplesRead; i++) {
				channel1[z] = scratch[i * 2];
				channel2[z] = scratch[i * 2 + 1];
				z += 1; // one frame per interleaved pair
			}
			// :99 — upstream adds the chunk it just copied a SECOND time (totalSamples was
			// already seeded with the first read at :94–96), so the returned count overstates
			// the frames written by one chunk. Kept verbatim: r1740 (wave-13 S1-16) replaced
			// the port's undocumented correction with GemRB's own accounting.
			totalSamples += samplesRead;
			samplesRead = Math.floor(this.readSamples(scratch, perChunk) / 2);
		} while (samplesRead > 0 && totalSamples <= numSamples);
		return totalSamples;
	}

	getSampleCount() {
		return this.samples;
	}
	getChannels() {
		return this.channels;
	}
	getSampleRate() {
		return this.sampleRate;
	}
}

/**
 * WavPCMReader (WAVReader.h:38–45) — RawPCMReader over a RIFF/WAVE container: the header
 * (`:113–176`) then RawPCMReader's own Import over the data chunk (`:44–55`).
 */
export class WavPcmReader extends RawPcmReader {
	constructor(bytes, name = "<wav>") {
		super(16);
		this.name = name;
		const header = parseWavHeader(bytes);
		const all = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
		this.channels = header.channels;
		this.sampleRate = header.sampleRate;
		this.header = header;
		// WAVReader.cpp:158–159 — the container's own depth decides `is16bit`, overriding
		// the RawPCMReader(16) the WavPCMReader ctor passes
		this.is16bit = header.bitsPerSample === 16;
		// `samples = data_hdr.length` (:170–173), not the file size
		this.import(all, { dataOffset: header.dataOffset, dataLength: header.dataLength });
	}
}
