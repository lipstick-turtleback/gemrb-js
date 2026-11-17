// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/WAVReader/WAVReader.cpp plugins/WAVReader/WAVReader.h
// Purpose: WAVReader implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError } from "./../../core/errors.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";

/**
 * WAV header parsing — port of GemRB `WavPCMReader::Import`
 * (`plugins/WAVReader/WAVReader.cpp:109–171`).
 *
 * Only the RIFF/fmt/data header is parsed here; the PCM sample data is handed
 * to the host audio backend (the browser decodes WAV natively), so the
 * RawPCMReader sample-reading loops are a host seam, not ported.
 */

const SIZEOF_WAVEFORMATEX = 18; // cWAVEFORMATEX (WAVReader.cpp:6–15)

/**
 * Parse a WAV (RIFF) header.
 * @param {Uint8Array|ArrayBuffer} data
 * @returns {{channels:number, sampleRate:number, bitsPerSample:number,
 *   is16bit:boolean, samples:number, dataOffset:number, dataLength:number}}
 */
export function parseWavHeader(data) {
	const r = new BinaryReader(data, "wav");
	// RIFF signature (WAVReader.cpp:113–117).
	if (r.readText(4) !== "RIFF") throw new BinaryFormatError("wav: not RIFF");
	r.seek(0);
	r.readText(4); // r_hdr.fourcc ("RIFF")
	r.readU32(); // r_hdr.length
	if (r.readText(4) !== "WAVE") throw new BinaryFormatError("wav: not WAVE");
	// fmt chunk (WAVReader.cpp:131–140).
	if (r.readText(4) !== "fmt ") throw new BinaryFormatError("wav: missing fmt");
	const fmtLen = r.readU32();
	if (fmtLen > SIZEOF_WAVEFORMATEX) throw new BinaryFormatError("wav: fmt too large");
	const fmtStart = r.pos;
	const formatTag = r.readU16();
	const channels = r.readU16();
	const sampleRate = r.readU32();
	r.readU32(); // nAvgBytesPerSec
	r.readU16(); // nBlockAlign
	const bitsPerSample = r.readU16();
	if (formatTag !== 1) throw new BinaryFormatError("wav: not PCM");
	const is16bit = bitsPerSample === 16;
	r.seek(fmtStart + fmtLen); // skip any fmt extra bytes
	// data chunk, optionally preceded by a fact chunk (WAVReader.cpp:146–160).
	let fourcc = r.readText(4);
	let dataLength = r.readU32();
	if (fourcc === "fact") {
		r.skip(dataLength);
		fourcc = r.readText(4);
		dataLength = r.readU32();
	}
	if (fourcc !== "data") throw new BinaryFormatError("wav: missing data");
	const dataOffset = r.pos;
	let samples = dataLength;
	if (is16bit) samples >>= 1;
	return { channels, sampleRate, bitsPerSample, is16bit, samples, dataOffset, dataLength };
}
