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
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

/**
 * WAV header parsing — port of GemRB `WavPCMReader::Import`
 * (`plugins/WAVReader/WAVReader.cpp:109–171`).
 *
 * Only the RIFF/fmt/data header is parsed here; the PCM sample data is handed
 * to the host audio backend (some hosts decode WAV natively), so the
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
