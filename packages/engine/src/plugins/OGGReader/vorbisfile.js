// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: libvorbisfile shim for plugins/OGGReader (rule 23's approach applied to libvorbis):
// GemRB links libvorbisfile and calls ov_open_callbacks / ov_info / ov_pcm_total /
// ov_read / ov_clear (OGGReader.cpp:61–167). This module supplies those calls with
// libvorbisfile's semantics over a synchronous, pure-JS stb_vorbis port
// (@modplayjs/stb-vorbis, BSD-3-Clause; stb_vorbis itself is public domain), so the
// reader's sample loop ports 1:1 and decodes synchronously, as upstream does.
//
// - ov_pcm_total is the granule position of the last page (libvorbisfile reads it
//   from the stream's end); oggSoundInfo already computes exactly that.
// - ov_read(…, bigendianp=0, word=2, sgned=1, …) returns interleaved signed 16-bit
//   little-endian PCM. libvorbis converts with vorbis_ftoi(val * 32768.f) — round to
//   nearest, ties to even — and clamps to [-32768, 32767]. It returns at most what is
//   left of the current decoded packet, as libvorbisfile does.

import { stbVorbisGetFrameFloat, stbVorbisOpenMemory } from "@modplayjs/stb-vorbis";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log } from "../../core/Logging/Logging.js";

export const OV_FALSE = -1;
export const OV_EOF = -2;
export const OV_HOLE = -3;
export const OV_EREAD = -128;
export const OV_EFAULT = -129;
export const OV_EINVAL = -131;
export const OV_ENOTVORBIS = -132;
export const OV_EBADHEADER = -133;

/** vorbis_ftoi: lrintf — round half to even, like the FPU default. */
function ftoi(v) {
	const r = Math.round(v);
	return r - v === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** OggVorbis_File */
export class OggVorbisFile {
	constructor() {
		this.vf = null; // the stb_vorbis decoder
		this.channels = 0;
		this.rate = 0;
		this.pcm = null; // Float32Array[] of the current packet
		this.pcmOffset = 0;
		this.pcmLength = 0;
		this.eof = false;
	}
}

/**
 * ov_open_callbacks over an in-memory stream. Returns 0 or a negative OV_* code.
 * @param {Uint8Array} bytes
 * @param {OggVorbisFile} vf
 */
export function ov_open(bytes, vf) {
	const err = { v: 0 };
	let dec = null;
	try {
		dec = stbVorbisOpenMemory(bytes, err);
	} catch (e) {
		// Port addition (rule 12): libvorbisfile has no exception path; the JS decoder
		// can throw on a malformed header, and the reader's own "Couldn't initialize
		// vorbis!" would otherwise carry no cause.
		log(
			LogLevel.ERROR,
			"OGGReader",
			"ov_open: the vorbis decoder threw on {} bytes: {}",
			bytes?.length ?? 0,
			e?.message ?? e,
		);
		dec = null;
	}
	if (!dec) {
		// rule 12: name the stb_vorbis error code (VORBIS_* enum) behind the refusal.
		if (err.v) {
			log(
				LogLevel.ERROR,
				"OGGReader",
				"ov_open: not a vorbis stream ({} bytes, stb_vorbis error {})",
				bytes?.length ?? 0,
				err.v,
			);
		}
		return OV_ENOTVORBIS;
	}
	vf.vf = dec;
	vf.channels = dec.channels;
	vf.rate = dec.sampleRate;
	vf.pcm = null;
	vf.pcmOffset = 0;
	vf.pcmLength = 0;
	vf.eof = false;
	return 0;
}

/** ov_info — { channels, rate }. */
export function ov_info(vf) {
	return { channels: vf.channels, rate: vf.rate };
}

/**
 * Decode the next packet into vf.pcm. Packets that yield no samples (the first audio
 * packet only primes the overlap window) are skipped. Each attempt moves the stream
 * forward, and a call that does not is the end, so the loop stops (rule 21).
 */
function nextPacket(vf) {
	// bound: every pass moves the stream forward (streamPos changes), and a pass that does
	// not is reported as the end by the eof/error check below (rule 21).
	for (;;) {
		const before = vf.vf.streamPos;
		const len = { v: 0 };
		const out = stbVorbisGetFrameFloat(vf.vf, len);
		if (out && len.v > 0) {
			vf.pcm = out;
			vf.pcmOffset = 0;
			vf.pcmLength = len.v;
			return true;
		}
		if (vf.vf.eof || vf.vf.error || vf.vf.streamPos === before) {
			vf.eof = true;
			return false;
		}
	}
}

/**
 * ov_read(vf, buffer, length, bigendianp=0, word=2, sgned=1) — writes interleaved S16LE
 * samples into `out` (an Int16Array) from `outOffset`. Returns BYTES read, 0 at EOF.
 * @param {OggVorbisFile} vf
 * @param {Int16Array} out
 * @param {number} outOffset in samples
 * @param {number} length in bytes
 */
export function ov_read(vf, out, outOffset, length) {
	if (!vf.vf) return OV_EINVAL;
	if (vf.pcmOffset >= vf.pcmLength) {
		if (vf.eof || !nextPacket(vf)) return 0;
	}
	const ch = vf.channels;
	const frames = Math.min(vf.pcmLength - vf.pcmOffset, Math.floor(length / (2 * ch)));
	for (let f = 0; f < frames; f++) {
		for (let c = 0; c < ch; c++) {
			let v = ftoi(vf.pcm[c][vf.pcmOffset + f] * 32768);
			if (v > 32767) v = 32767;
			else if (v < -32768) v = -32768;
			out[outOffset + f * ch + c] = v;
		}
	}
	vf.pcmOffset += frames;
	return frames * 2 * ch;
}

/** ov_clear */
export function ov_clear(vf) {
	vf.vf = null;
	vf.pcm = null;
	return 0;
}
