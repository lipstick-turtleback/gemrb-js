// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/dsputil.h
// Purpose: dsputil declarations for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/dsputil.h (wave 13, row S1-08).
//
// The shared DSP vocabulary: the integer sample typedefs (dsputil.h:18–20), the
// 16-byte-alignment helpers, ScanTable + ff_init_scantable (dsputil.h:25–31),
// the FFTContext / RDFTContext / DCTContext structs (dsputil.h:63–80, 178–204,
// 211–217) and the inline ff_fft_permute / ff_fft_calc wrappers
// (dsputil.h:137–148). The transforms themselves live in fft.js, rdft.js and
// dct.js, exactly as fft.cpp/rdft.cpp/dct.cpp do upstream; the twiddle tables
// ff_cos_tabs (fft.cpp:29) and the RDFT sin values are owned by those modules.
//
// Deviations:
//  1. `using DCTELEM = short` etc. are C type aliases used to size allocations
//     and to pick the wrap width of a store. JS has no typedefs, so each export
//     is the typed-array constructor with the same element width: Int16Array for
//     `short` (DCTELEM/IDWTELEM), Int32Array for `int` (DWTELEM), Float32Array
//     for `float` (FFTSample). Callers allocate through av_malloc(size, Type).
//  2. `FFTComplex` is `struct { float re, im; }` (dsputil.h:63–65). JS has no
//     struct views, so a complex buffer is a flat Float32Array with re at 2k and
//     im at 2k+1 — the C cast `(FFTComplex*) data` becomes the same flat buffer
//     (see fft.js). That is why every FFT entry point takes a Float32Array.
//  3. Function-pointer members (`s->fft_permute`, `s->fft_calc`) become plain
//     function-valued fields, so the inline wrappers below are ordinary calls.
//  4. DECLARE_ALIGNED_16/8 and STRIDE_ALIGN (dsputil.h:45–53) are alignment
//     macros; typed arrays are always naturally aligned and nothing in the port
//     SIMD-loads them, so they carry no behavior. emms_c() (dsputil.h:38) is an
//     empty macro that only exists to flush MMX state; kept as a no-op for name
//     parity. mm_flags/mm_support() are hardcoded to 0 by dsputil.h:48–49.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

/** DCTELEM (dsputil.h:18) — `short`; JS: Int16Array element type. */
export const DCTELEM = Int16Array;
/** DWTELEM (dsputil.h:19) — `int`; JS: Int32Array element type. */
export const DWTELEM = Int32Array;
/** IDWTELEM (dsputil.h:20) — `short`; JS: Int16Array element type. */
export const IDWTELEM = Int16Array;
/** FFTSample (dsputil.h:59) — `float`; JS: Float32Array element type. */
export const FFTSample = Float32Array;

/** mm_flags (dsputil.h:48,70) — no CPU-specific code paths in this port. */
export const mm_flags = 0;
/** mm_support (dsputil.h:49,71) — always 0: no MMX/SSE dispatch. */
export function mm_support() {
	return 0;
}
/** emms_c (dsputil.h:38) — upstream expands to nothing; a no-op here too. */
export function emms_c() {}

/** STRIDE_ALIGN (dsputil.h:52) — declared, unused by the Bink decoder. */
export const STRIDE_ALIGN = 8;

/** FF_MDCT_PERM_NONE (dsputil.h:78). */
export const FF_MDCT_PERM_NONE = 0;
/** FF_MDCT_PERM_INTERLEAVE (dsputil.h:79). */
export const FF_MDCT_PERM_INTERLEAVE = 1;

/** RDFTransformType (dsputil.h:167–172). */
export const RDFTransformType = Object.freeze({
	RDFT: 0,
	IRDFT: 1,
	RIDFT: 2,
	IRIDFT: 3,
});

/** ScanTable (dsputil.h:25–29) — scan order plus its derived raster ends. */
export class ScanTable {
	constructor() {
		this.scantable = null; // dsputil.h:26 — source scan order (Uint8Array(64))
		this.permutated = new Uint8Array(64); // dsputil.h:27
		this.raster_end = new Uint8Array(64); // dsputil.h:28
	}
}

/**
 * ff_init_scantable (dsputil.h:31, implemented in dsputil.c upstream).
 * The first C parameter is an unused scratch buffer (`uint8_t*`), which
 * BIKPlayer's member wrapper (BIKPlayer.cpp:367) already drops — so the port
 * takes only the table and the source order.
 * @param {ScanTable} st
 * @param {Uint8Array} srcScantable
 */
export function ff_init_scantable(st, srcScantable) {
	st.scantable = srcScantable;

	for (let i = 0; i < 64; i++) {
		const j = srcScantable[i];
		st.permutated[i] = j;
	}

	let end = -1;
	for (let i = 0; i < 64; i++) {
		const j = st.permutated[i];
		if (j > end) end = j;
		st.raster_end[i] = end;
	}
}

/** FFTContext (dsputil.h:67–80). */
export class FFTContext {
	constructor() {
		this.nbits = 0; // dsputil.h:68
		this.inverse = 0; // dsputil.h:69
		this.revtab = null; // dsputil.h:70 — uint16_t* (Uint16Array(n))
		this.exptab = null; // dsputil.h:71 — FFTComplex* (interleaved Float32Array)
		this.exptab1 = null; // dsputil.h:72 — only used by the SSE path
		this.tmp_buf = null; // dsputil.h:73 — FFTComplex* split-radix scratch
		this.fft_permute = null; // dsputil.h:74 — function pointer
		this.fft_calc = null; // dsputil.h:75 — function pointer
		this.split_radix = 0; // dsputil.h:76
		this.permutation = 0; // dsputil.h:77
	}
}

/** RDFTContext (dsputil.h:178–183). */
export class RDFTContext {
	constructor() {
		this.nbits = 0; // dsputil.h:179
		this.inverse = 0; // dsputil.h:180
		this.sign_convention = 0; // dsputil.h:181
		this.tcos = null; // dsputil.h:182 — pre/post rotation tables
		this.tsin = null; // dsputil.h:183
		this.fft = new FFTContext(); // dsputil.h:184 — by value upstream
	}
}

/** DCTContext (dsputil.h:196–201). */
export class DCTContext {
	constructor() {
		this.nbits = 0; // dsputil.h:197
		this.inverse = 0; // dsputil.h:198
		this.data = null; // dsputil.h:199 — FFTComplex* (interleaved Float32Array)
		this.fft = new FFTContext(); // dsputil.h:200
	}
}

/**
 * ff_fft_permute (dsputil.h:137–140) — the permutation that must run BEFORE
 * ff_fft_calc. A thin dispatcher over the context's function pointer.
 * @param {FFTContext} s
 * @param {Float32Array} z
 */
export function ff_fft_permute(s, z) {
	if (typeof s.fft_permute !== "function") {
		Log(LogLevel.ERROR, "BIKPlayer", "ff_fft_permute: context is not initialised");
		return;
	}
	s.fft_permute(s, z);
}

/**
 * ff_fft_calc (dsputil.h:145–148) — complex FFT with the parameters from
 * ff_fft_init; the input must already be permuted. No 1.0/sqrt(n) scaling.
 * @param {FFTContext} s
 * @param {Float32Array} z
 */
export function ff_fft_calc(s, z) {
	if (typeof s.fft_calc !== "function") {
		Log(LogLevel.ERROR, "BIKPlayer", "ff_fft_calc: context is not initialised");
		return;
	}
	s.fft_calc(s, z);
}
