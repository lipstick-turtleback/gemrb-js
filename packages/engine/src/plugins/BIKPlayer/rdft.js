// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/rdft.cpp
// Purpose: rdft implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/rdft.cpp (wave 13, row S1-08).
//
// Stage: the SINTABLE tables and ff_sin_tabs pointer array (rdft.cpp:17–42),
// ff_rdft_init (rdft.cpp:46–70), ff_rdft_calc_c (rdft.cpp:74–114), ff_rdft_calc
// (rdft.cpp:116–119) and ff_rdft_end (rdft.cpp:121–124). Bink audio uses the
// IRIDFT flavour (BIKPlayer.cpp:365) — the transform the port keeps reachable
// for a host that supplies an audio stream.
//
// Deviations:
//  1. `s->tsin = ff_sin_tabs[nbits] + offset` aliases a mutable static table
//     that ff_rdft_init then overwrites (rdft.cpp:64–68). Two live contexts of
//     the same size would share (and clobber) those twiddles. The port gives each
//     context its own av_malloc'd table with the same size (n/2 floats) and the
//     same values at the same relative indices, so `tsin[i]` in the calc loop is
//     unchanged. ff_rdft_end releases it (port addition — upstream's static
//     array is never freed).
//  2. `s->tcos` still points INTO the shared ff_cos_tabs row, exactly like
//     upstream (rdft.cpp:63), because that table is written once per size with
//     identical values (see fft.js deviation 3).
//  3. `FFTSample* data` is the flat interleaved Float32Array described in
//     dsputil.js note 2; the C cast `(FFTComplex*) data` is the same buffer, so
//     the even/odd pass needs no copy.
//
// Bounds: nbits is 4…16 (rdft.cpp:56–57), so n <= 65536 and every loop below is
// bounded by n/4 with a constant stride.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ff_fft_calc, ff_fft_permute, RDFTContext, RDFTransformType } from "./dsputil.js";
import { ff_cos_tabs, ff_fft_end, ff_fft_init, ff_init_ff_cos_tabs } from "./fft.js";
import { av_freep, av_malloc } from "./mem.js";

/**
 * ff_rdft_init (rdft.cpp:46–70).
 * @param {RDFTContext} s
 * @param {number} nbits log2 of the length (4…16)
 * @param {number} trans one of RDFTransformType
 * @returns {number} 0 on success, -1 on failure
 */
export function ff_rdft_init(s, nbits, trans) {
	const n = 1 << nbits;
	const theta =
		((trans === RDFTransformType.RDFT || trans === RDFTransformType.IRIDFT ? -1 : 1) *
			2 *
			Math.PI) /
		n;

	s.nbits = nbits;
	s.inverse = trans === RDFTransformType.IRDFT || trans === RDFTransformType.IRIDFT ? 1 : 0;
	s.sign_convention =
		trans === RDFTransformType.RIDFT || trans === RDFTransformType.IRIDFT ? 1 : -1;

	if (nbits < 4 || nbits > 16) {
		Log(LogLevel.ERROR, "BIKPlayer", `ff_rdft_init: nbits ${nbits} outside 4..16`);
		return -1;
	}

	// rdft.cpp:59 — the internal complex FFT is half the size.
	const inverseFft = trans === RDFTransformType.IRDFT || trans === RDFTransformType.RIDFT ? 1 : 0;
	if (ff_fft_init(s.fft, nbits - 1, inverseFft) < 0) {
		Log(LogLevel.ERROR, "BIKPlayer", `ff_rdft_init: ff_fft_init(${nbits - 1}) failed`);
		return -1;
	}

	ff_init_ff_cos_tabs(nbits); // rdft.cpp:62
	s.tcos = ff_cos_tabs[nbits]; // rdft.cpp:63
	// rdft.cpp:64–68 — SINTABLE(n) is `FFTSample ff_sin_n[n / 2]`; the C code
	// offsets into the shared static table (deviation 1).
	s.tsin = av_malloc(n >> 1, Float32Array);
	if (!s.tsin) {
		Log(LogLevel.ERROR, "BIKPlayer", `ff_rdft_init: cannot allocate ${n >> 1} sin twiddles`);
		ff_fft_end(s.fft);
		return -1;
	}
	for (let i = 0; i < n >> 2; i++) s.tsin[i] = Math.sin(i * theta);

	return 0;
}

/**
 * ff_rdft_calc_c (rdft.cpp:74–114) — map one real FFT onto two parallel real
 * even and odd FFTs, interleave them into one complex FFT and unmangle the
 * results (ref: engineeringproductivitytools.com T0001/PT10.HTM).
 * @param {RDFTContext} s
 * @param {Float32Array} data interleaved real/complex buffer, length >= n
 */
function ff_rdft_calc_c(s, data) {
	const n = 1 << s.nbits;
	const k1 = 0.5;
	const k2 = 0.5 - s.inverse; // (float)(0.5 - s->inverse)
	const tcos = s.tcos;
	const tsin = s.tsin;

	if (!s.inverse) {
		ff_fft_permute(s.fft, data);
		ff_fft_calc(s.fft, data);
	}
	/* i=0 is a special case because of packing, the DC term is real, so we
	   are going to throw the N/2 term (also real) in with it. */
	const evRe0 = data[0];
	data[0] = evRe0 + data[1];
	data[1] = evRe0 - data[1];

	let i = 1;
	for (; i < n >> 2; i++) {
		const i1 = 2 * i;
		const i2 = n - i1;
		/* Separate even and odd FFTs */
		const evRe = k1 * (data[i1] + data[i2]);
		const odIm = -k2 * (data[i1] - data[i2]);
		const evIm = k1 * (data[i1 + 1] - data[i2 + 1]);
		const odRe = k2 * (data[i1 + 1] + data[i2 + 1]);
		/* Apply twiddle factors to the odd FFT and add to the even FFT */
		data[i1] = evRe + odRe * tcos[i] - odIm * tsin[i];
		data[i1 + 1] = evIm + odIm * tcos[i] + odRe * tsin[i];
		data[i2] = evRe - odRe * tcos[i] + odIm * tsin[i];
		data[i2 + 1] = -evIm + odIm * tcos[i] + odRe * tsin[i];
	}
	// rdft.cpp:108 — `i` is n>>2 here, so this touches element n/2 + 1.
	data[2 * i + 1] = s.sign_convention * data[2 * i + 1];
	if (s.inverse) {
		data[0] *= k1;
		data[1] *= k1;
		ff_fft_permute(s.fft, data);
		ff_fft_calc(s.fft, data);
	}
}

/**
 * ff_rdft_calc (rdft.cpp:116–119).
 * @param {RDFTContext} s
 * @param {Float32Array} data
 */
export function ff_rdft_calc(s, data) {
	ff_rdft_calc_c(s, data);
}

/**
 * ff_rdft_end (rdft.cpp:121–124) — end the inner FFT and, as a port addition,
 * release the per-context sin table (deviation 1).
 * @param {RDFTContext} s
 */
export function ff_rdft_end(s) {
	ff_fft_end(s.fft);
	av_freep(s, "tsin");
	s.tcos = null;
}
