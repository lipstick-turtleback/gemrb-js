// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MVEPlayer/mveaudiodec.cpp
// Purpose: mveaudiodec implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/MVEPlayer/mveaudiodec.cpp (wave-13 S1-08).
//
// The format is a per-channel predictor plus one 8-bit delta index per output
// sample: ipaudio_uncompress (mveaudiodec.cpp:37–65). MVEPlayer only calls it
// when the audio-buffer segment advertised MVE_AUDIO_COMPRESSED (mve.h:40), read while
// decoding a frame (MVEPlayer.cpp:371–381),
// but it is ordinary upstream code and is ported whether or not a movie uses it.
//
// DEVIATIONS
//  * `short* buffer` -> Int16Array. The C code writes through the pointer without
//    knowing the length; the port takes the array length as the hard bound and
//    refuses (logged) rather than writing past it (rule 21).
//  * `const unsigned char* data` -> Uint8Array plus a local index; the C decoder
//    has no input length either, so reading past the end again becomes a logged
//    refusal instead of `undefined` arithmetic (rule 12).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GST_OWNER } from "./gstmvedemux.js";

/** delta_table[256] (mveaudiodec.cpp:7–35) — the adaptive step sizes, verbatim. */
export const delta_table = Object.freeze([
	0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
	27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 47, 51, 56, 61, 66, 72, 79,
	86, 94, 102, 112, 122, 133, 145, 158, 173, 189, 206, 225, 245, 267, 292, 318, 348, 379, 414, 452,
	493, 538, 587, 640, 699, 763, 832, 908, 991, 1081, 1180, 1288, 1405, 1534, 1673, 1826, 1993, 2175,
	2373, 2590, 2826, 3084, 3365, 3672, 4008, 4373, 4772, 5208, 5683, 6202, 6767, 7385, 8059, 8794,
	9597, 10472, 11428, 12471, 13609, 14851, 16206, 17685, 19298, 21060, 22981, 25078, 27367, 29864,
	32589, -29973, -26728, -23186, -19322, -15105, -10503, -5481, -1, 1, 1, 5481, 10503, 15105, 19322,
	23186, 26728, 29973, -32589, -29864, -27367, -25078, -22981, -21060, -19298, -17685, -16206,
	-14851, -13609, -12471, -11428, -10472, -9597, -8794, -8059, -7385, -6767, -6202, -5683, -5208,
	-4772, -4373, -4008, -3672, -3365, -3084, -2826, -2590, -2373, -2175, -1993, -1826, -1673, -1534,
	-1405, -1288, -1180, -1081, -991, -908, -832, -763, -699, -640, -587, -538, -493, -452, -414,
	-379, -348, -318, -292, -267, -245, -225, -206, -189, -173, -158, -145, -133, -122, -112, -102,
	-94, -86, -79, -72, -66, -61, -56, -51, -47, -43, -42, -41, -40, -39, -38, -37, -36, -35, -34,
	-33, -32, -31, -30, -29, -28, -27, -26, -25, -24, -23, -22, -21, -20, -19, -18, -17, -16, -15,
	-14, -13, -12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1,
]);

/**
 * ipaudio_uncompress (mveaudiodec.cpp:37–65).
 *
 * @param {Int16Array} buffer the output samples (`short* buffer`)
 * @param {number} bufLen the output size in BYTES (`unsigned short buf_len`);
 *   the decoder works in 16-bit ints, so it halves this (:53)
 * @param {Uint8Array} data the compressed bytes (`const unsigned char* data`)
 * @param {number} channels 1 or 2 (`unsigned char channels`)
 * @returns {number} samples written, so a caller can see a short circuit
 */
export function ipaudio_uncompress(buffer, bufLen, data, channels) {
	// `int predictor[2]` (:41) — two channels is all the format has
	// (MVEPlayer.cpp:150 derives 1 or 2 from MVE_AUDIO_STEREO).
	if (!(channels >= 1 && channels <= 2)) {
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`ipaudio_uncompress: ${channels} channels do not fit the 2-entry predictor (mveaudiodec.cpp:41)`,
		);
		return 0;
	}

	let out = 0;
	const predictor = [0, 0];
	let channelNumber = 0;
	let pos = 0;

	// for (int i = 0; i < channels; ++i) — bounded by the 1..2 check above.
	for (let i = 0; i < channels; ++i) {
		if (pos + 2 > data.length) {
			Log(LogLevel.ERROR, GST_OWNER, "ipaudio_uncompress: stream ended inside the predictor");
			return out;
		}
		predictor[i] = data[pos] | (data[pos + 1] << 8); // GST_READ_UINT16_LE (:45)
		pos += 2;
		if (predictor[i] & 0x8000) predictor[i] -= 0x10000; // signed 16-bit (:47–48)
		buffer[out++] = predictor[i];
	}

	// "we count in 16-bit ints, so adjust the buffer size" (:52–53).
	const samples = Math.trunc(bufLen / 2);
	if (samples > buffer.length) {
		// Port addition (rule 21): the C loop would write past the caller's buffer.
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`ipaudio_uncompress: ${samples} samples do not fit a ${buffer.length}-sample buffer`,
		);
		return out;
	}

	// Termination: `out` strictly increases and `samples` is fixed, so the loop
	// runs at most `samples` times (:54).
	while (out < samples) {
		if (pos >= data.length) {
			// Port addition (rule 12): upstream reads past the delta stream.
			Log(LogLevel.ERROR, GST_OWNER, "ipaudio_uncompress: delta stream exhausted early");
			return out;
		}
		predictor[channelNumber] += delta_table[data[pos++]];
		if (predictor[channelNumber] < -32768)
			predictor[channelNumber] = -32768; // :56–57
		else if (predictor[channelNumber] > 32767) predictor[channelNumber] = 32767; // :58–59
		buffer[out++] = predictor[channelNumber];

		/* toggle channel (:62–63) */
		channelNumber ^= channels - 1;
	}

	return out;
}
