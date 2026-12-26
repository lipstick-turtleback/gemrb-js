// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/dct.cpp
// Purpose: dct implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/dct.cpp (wave 13, row S1-08).
//
// Stage: ff_dct_init (dct.cpp:11–26), ff_dct_calc_c (dct.cpp:28–65),
// ff_dct_calc (dct.cpp:67–70) and ff_dct_end (dct.cpp:72–76). Bink audio picks
// this when BINK_AUD_USEDCT is set in the header (BIKPlayer.cpp:364).
//
// Deviations:
//  1. `s->data` is `FFTComplex*` upstream; here it is the flat interleaved
//     Float32Array of dsputil.js note 2, so `s->data[i].re/.im` become
//     `data[2*i]` / `data[2*i+1]` and the `(FFTComplex*)` casts disappear.
//  2. The ROTATE macro (dct.cpp:33) becomes the `rotate()` helper below; the
//     evaluation order `(-pi * (n - 0.5) * i) / n` is kept so the angle rounds the
//     same way as the C expression.
//  3. FFTSample is `float`, so every store into the Float32Array rounds like the
//     C `(float)` casts at dct.cpp:36–52; the JS double intermediates only feed
//     those stores.
//
// Bounds: nbits comes from Bink audio's frame_len_bits (9…12, BIKPlayer.cpp:302),
// and ff_fft_init(nbits + 1) caps it at 16, so every loop is bounded by n <= 8192.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { DCTContext, ff_fft_calc, ff_fft_permute } from "./dsputil.js";
import { ff_fft_end, ff_fft_init } from "./fft.js";
import { av_freep, av_malloc } from "./mem.js";

/** ROTATE(i, n) (dct.cpp:33) — -pi * (n - 0.5) * i / n. */
function rotate(i, n) {
	return (-Math.PI * (n - 0.5) * i) / n;
}

/**
 * ff_dct_init (dct.cpp:11–26).
 * @param {DCTContext} s
 * @param {number} nbits log2 of the input length
 * @param {number} inverse >0 forward transform, <0 inverse transform
 * @returns {number} 0 on success, -1 on failure
 */
export function ff_dct_init(s, nbits, inverse) {
	const n = 1 << nbits;

	s.nbits = nbits;
	s.inverse = inverse;

	// s->data = av_malloc(sizeof(FFTComplex) * 2 * n) (dct.cpp:18) = 4n floats
	s.data = av_malloc(4 * n, Float32Array);
	if (!s.data) {
		Log(LogLevel.ERROR, "BIKPlayer", `ff_dct_init: cannot allocate ${4 * n} floats`);
		return -1;
	}

	if (ff_fft_init(s.fft, nbits + 1, inverse) < 0) {
		Log(LogLevel.ERROR, "BIKPlayer", `ff_dct_init: ff_fft_init(${nbits + 1}) failed`);
		return -1;
	}

	return 0;
}

/**
 * ff_dct_calc_c (dct.cpp:28–65) — pack the real input into a complex array,
 * transform it, then unpack.
 * @param {DCTContext} s
 * @param {Float32Array} data
 */
function ff_dct_calc_c(s, data) {
	const n = 1 << s.nbits;
	const out = s.data;

	if (s.inverse) {
		// dct.cpp:35–41
		for (let i = 0; i < n; i++) {
			out[2 * i] = 2 * data[i] * Math.cos(rotate(i, n));
			out[2 * i + 1] = 2 * data[i] * Math.sin(rotate(i, n));
		}
		out[2 * n] = 0;
		out[2 * n + 1] = 0;
		// dct.cpp:44–48
		for (let i = 0; i < n - 1; i++) {
			out[2 * (n + i + 1)] = -2 * data[n - (i + 1)] * Math.cos(rotate(n + i + 1, n));
			out[2 * (n + i + 1) + 1] = -2 * data[n - (i + 1)] * Math.sin(rotate(n + i + 1, n));
		}
	} else {
		// dct.cpp:50–56
		for (let i = 0; i < n; i++) {
			out[2 * i] = data[n - (i + 1)];
			out[2 * i + 1] = 0;
			out[2 * (n + i)] = data[i];
			out[2 * (n + i) + 1] = 0;
		}
	}

	ff_fft_permute(s.fft, out);
	ff_fft_calc(s.fft, out);

	if (s.inverse) {
		// dct.cpp:59–60
		for (let i = 0; i < n; i++) data[i] = out[2 * (n - (i + 1))] / (2 * n);
	} else {
		// dct.cpp:61–63
		for (let i = 0; i < n; i++) data[i] = out[2 * i] / (2 * Math.cos(rotate(i, n)));
	}
}

/**
 * ff_dct_calc (dct.cpp:67–70).
 * @param {DCTContext} s
 * @param {Float32Array} data
 */
export function ff_dct_calc(s, data) {
	ff_dct_calc_c(s, data);
}

/**
 * ff_dct_end (dct.cpp:72–76).
 * @param {DCTContext} s
 */
export function ff_dct_end(s) {
	ff_fft_end(s.fft);
	av_freep(s, "data");
}
