// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/OGGReader/OGGReader.cpp plugins/OGGReader/OGGReader.h
// Purpose: OGGReader implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB plugins/OGGReader/OGGReader.cpp (header r1630, samples r1698).
//
// Upstream decodes through libvorbis (ov_open_callbacks → ov_info →
// ov_pcm_total, then ov_read in read_samples). `vorbisfile.js` supplies those calls
// synchronously over a pure-JS stb_vorbis port, so `OggReader` below is the literal
// reader. The header walk is kept on its own as well: speech-length waits read it
// without decoding anything:
//
//   OGGReader::Import (OGGReader.cpp:61–110)
//     :63–67   signature "oggs", strnicmp — case-insensitive
//     :86–88   channels = info->channels; sampleRate = info->rate
//     :89–95   total = ov_pcm_total(...); OV_EINVAL → 0 frames
//     :102–107 samples = samplesLeft * channels (“align to how WAVReader counts
//              samples (one is per channel)”)
//
// ov_pcm_total() reports the granule position of the last page — the total
// number of PCM frames — so the same number is read here by walking the page
// chain (each page: 27-byte header + lacing table + body; a granule position of
// all-ones means "unset"). SoundMgr::GetLengthMs (core/SoundMgr.h:29–35) then
// turns samples/channels/sampleRate into the integer-truncated duration.
//
// Registration note (why this matters for BG2:EE): the plugin maps OGGReader to
// "ogg" AND to the wav/acm resource classes — `PLUGIN_IE_RESOURCE(OGGReader,
// "wav", IE_WAV_CLASS_ID)` / `… "acm", IE_ACM_CLASS_ID` with the comment “ees
// suck, eg. GAM_04.wav is actually an ogg file” (OGGReader.cpp:161–166). BG2:EE
// converted its whole sound library to Ogg bytes inside .wav/.acm resources, so
// on the default EE target most sounds take this reader, not ACMReader.

import { BinaryFormatError } from "../../core/errors.js";
import { OggVorbisFile, OV_HOLE, ov_clear, ov_info, ov_open, ov_read } from "./vorbisfile.js";

const OGG_PAGE_HEADER_SIZE = 27; // capture "OggS" + version/type + granule + serial/seq/crc + nsegs
const OGG_UNSET_GRANULE = 0xffffffff; // both granule halves all-ones → no PCM position yet

/** Page signature test (OGGReader.cpp:63–67 — `strnicmp(Signature, "oggs", 4)`). */
export function isOggSound(bytes) {
	if (!bytes || bytes.length < 4) return false;
	return String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]).toLowerCase() === "oggs";
}

/**
 * Import-stage header read (OGGReader.cpp:61–110) — identification-header
 * channels/samples-per-second plus the total PCM frame count from the last
 * page's granule position. No sample decode (`OggReader` does that).
 *
 * @param {{ name?: string, bytes: Uint8Array }} resource
 * @returns {{channels: number, sampleRate: number, samples: number, frames: number, lengthMs: number}}
 */
export function oggSoundInfo({ name = "OGG", bytes }) {
	if (!isOggSound(bytes)) throw new BinaryFormatError("Invalid OGG signature", { file: name });
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let pos = 0;
	let channels = 0;
	let sampleRate = 0;
	/** @type {number|null} */
	let totalFrames = null;
	let pages = 0;
	// Walk the page chain. Every iteration advances `pos` by at least the 27-byte
	// page header, so the loop is bounded by the byte length (rule 21), and a page
	// that claims more body than the stream holds fails loudly instead of spinning.
	while (pos + OGG_PAGE_HEADER_SIZE <= bytes.length) {
		if (
			bytes[pos] !== 0x4f ||
			bytes[pos + 1] !== 0x67 ||
			bytes[pos + 2] !== 0x67 ||
			bytes[pos + 3] !== 0x53
		) {
			throw new BinaryFormatError("Corrupt OGG page header", { file: name });
		}
		const lo = view.getUint32(pos + 6, true); // granule position, low half
		const hi = view.getUint32(pos + 10, true); // granule position, high half
		const segments = bytes[pos + 26];
		const bodyStart = pos + OGG_PAGE_HEADER_SIZE + segments;
		if (bodyStart > bytes.length) {
			throw new BinaryFormatError("Truncated OGG page table", { file: name });
		}
		let bodyLength = 0;
		for (let i = 0; i < segments; i++) bodyLength += bytes[pos + OGG_PAGE_HEADER_SIZE + i];
		if (bodyStart + bodyLength > bytes.length) {
			throw new BinaryFormatError("Truncated OGG page body", { file: name });
		}
		// First page carries the identification header packet: 0x01 "vorbis",
		// version(4), channels(1), sample rate(4) — libvorbis's info->channels/rate.
		if (pages === 0) {
			if (bodyLength < 16 || bytes[bodyStart] !== 0x01) {
				throw new BinaryFormatError("Missing OGG identification header", { file: name });
			}
			const vorbis = String.fromCharCode(
				bytes[bodyStart + 1],
				bytes[bodyStart + 2],
				bytes[bodyStart + 3],
				bytes[bodyStart + 4],
				bytes[bodyStart + 5],
				bytes[bodyStart + 6],
			);
			if (vorbis !== "vorbis") {
				throw new BinaryFormatError("Not a Vorbis stream", { file: name });
			}
			channels = bytes[bodyStart + 11];
			sampleRate = view.getUint32(bodyStart + 12, true);
		}
		// ov_pcm_total = granule of the last page with a set position (unset pages
		// repeat the previous value, so a later set page wins).
		if (!(lo === OGG_UNSET_GRANULE && hi === OGG_UNSET_GRANULE)) {
			totalFrames = hi * 4294967296 + lo;
		}
		pos = bodyStart + bodyLength;
		pages++;
	}
	if (pages === 0) throw new BinaryFormatError("Empty OGG stream", { file: name });
	const frames = totalFrames ?? 0; // OV_EINVAL → 0 frames (OGGReader.cpp:91–95)
	const samples = frames * channels; // one sample per channel (OGGReader.cpp:107)
	// SoundMgr::GetLengthMs (core/SoundMgr.h:29–35): ((samples / channels) * 1000) / rate,
	// truncated at the integer step exactly as upstream.
	const lengthMs =
		channels && sampleRate ? Math.trunc((Math.trunc(samples / channels) * 1000) / sampleRate) : 0;
	return { channels, sampleRate, samples, frames, lengthMs };
}

/** CHANNEL_SPLIT_BUFFER_SIZE (OGGReader.cpp:122) — bytes per ov_read in the channel split. */
export const CHANNEL_SPLIT_BUFFER_SIZE = 4096;

/**
 * OGGReader (OGGReader.h:31–47) — the SoundMgr reader over libvorbisfile (the
 * `vorbisfile.js` shim). Import throws BinaryFormatError where upstream returns false,
 * like the port's AcmReader/WavPcmReader.
 */
export class OggReader {
	/** Import (OGGReader.cpp:61–110). @param {{ name?: string, bytes: Uint8Array }} resource */
	constructor({ name = "OGG", bytes }) {
		this.name = name;
		// :63–67 signature + the header facts ov_info/ov_pcm_total report
		const info = oggSoundInfo({ name, bytes });
		this.oggStream = new OggVorbisFile();
		// :79–83 ov_open_callbacks — "Couldn't initialize vorbis!"
		if (ov_open(bytes, this.oggStream) < 0) {
			throw new BinaryFormatError("Couldn't initialize vorbis!", { file: name });
		}
		const vi = ov_info(this.oggStream); // :84
		this.channels = vi.channels; // :85
		this.sampleRate = vi.rate; // :86
		this.samplesLeft = info.frames; // :87–94 ov_pcm_total, OV_EINVAL → 0
		// :95–96 "align to how WAVReader counts samples (one is per channel)"
		this.samples = this.samplesLeft * this.channels;
	}

	getChannels() {
		return this.channels;
	}

	getSampleRate() {
		return this.sampleRate;
	}

	getNumSamples() {
		return this.samples;
	}

	/** GetLengthMs (SoundMgr.h:29–35). */
	getLengthMs() {
		if (this.channels === 0 || this.sampleRate === 0) return 0;
		return Math.floor((Math.floor(this.samples / this.channels) * 1000) / this.sampleRate);
	}

	/**
	 * read_samples (OGGReader.cpp:95–120). Upstream compares samplesLeft (frames) with
	 * count (samples) as it stands; the port keeps that comparison.
	 * @param {Int16Array} buffer
	 */
	readSamples(buffer, count) {
		let n = count;
		if (this.samplesLeft < n) n = this.samplesLeft; // :99–101
		let samplesGot = 0;
		let samplesNeed = n;
		let offset = 0;
		while (samplesNeed) {
			let rd = ov_read(this.oggStream, buffer, offset, samplesNeed << 1); // :105
			if (rd === OV_HOLE) continue; // :106–108 (the shim never reports a hole)
			if (rd <= 0) break; // :109–111
			rd >>= 1; // :112
			offset += rd;
			samplesGot += rd;
			samplesNeed -= rd;
		}
		this.samplesLeft -= samplesGot; // :117
		return samplesGot;
	}

	/**
	 * ReadSamplesIntoChannels (OGGReader.cpp:124–158): split interleaved stereo into two
	 * planar Int16 buffers. Upstream copies bytes; the port copies the same 16-bit words.
	 * @param {Int16Array} channel1
	 * @param {Int16Array} channel2
	 */
	readSamplesIntoChannels(channel1, channel2, numSamples) {
		const scratch = new Int16Array(CHANNEL_SPLIT_BUFFER_SIZE / 2);
		const limit = Math.floor(numSamples / this.channels); // :143
		const bytesPerSample = 4; // :145–146 two channels × two bytes
		let samplesRead = Math.floor(
			ov_read(this.oggStream, scratch, 0, CHANNEL_SPLIT_BUFFER_SIZE) / bytesPerSample,
		);
		let totalSamples = Math.max(samplesRead, 0);
		let z = 0;
		// Every pass either reads a packet (ov_read moves the decoder forward) or stops on
		// samplesRead <= 0 (rule 21).
		do {
			for (let i = 0; i < samplesRead && z < channel1.length; i++) {
				channel1[z] = scratch[i * 2];
				channel2[z] = scratch[i * 2 + 1];
				z++;
			}
			samplesRead = Math.floor(
				ov_read(this.oggStream, scratch, 0, CHANNEL_SPLIT_BUFFER_SIZE) / bytesPerSample,
			);
			if (samplesRead > 0) totalSamples += samplesRead;
		} while (samplesRead > 0 && totalSamples <= limit);
		return totalSamples;
	}

	/** Close (OGGReader.h:35–38). */
	close() {
		ov_clear(this.oggStream);
	}
}
