// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/fft.cpp
// Purpose: fft implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/fft.cpp (wave 13, row S1-08).
//
// Stage: everything fft.cpp defines — the ff_cos_tabs twiddle tables
// (fft.cpp:17–44), split_radix_permutation (fft.cpp:49–59), ff_init_ff_cos_tabs
// (fft.cpp:62–72), ff_fft_init / ff_fft_permute_c / ff_fft_calc_c / ff_fft_end
// (fft.cpp:74–192, 367–369) and the butterfly kernels fft4/fft8/fft16 plus the
// DECL_FFT chain fft32…fft65536 (fft.cpp:282–363).
//
// The Bink video path never calls this; Bink *audio* does (BIKPlayer.cpp:353–366
// picks ff_dct_init/ff_rdft_init, which build on ff_fft_init). The player shell
// is audio-gated on a host seam, so the transform is pinned directly by
// test/bik-player.test.js against a reference DFT.
//
// Deviations (JS constructs standing in for C ones):
//  1. FFTComplex (dsputil.h:63) is a struct of two floats; here a complex buffer
//     is ONE flat Float32Array with re at 2k and im at 2k+1, so the C cast
//     `(FFTComplex*) data` is just the same buffer (dsputil.js note 2). Every
//     index below is that flat float index; the C code's `z[o1]` complex index
//     becomes `2 * o1` and is spelled out where it appears.
//  2. `FFTSample` is `float` in C, so every temporary is rounded to single
//     precision. JS computes in double, so each float temporary goes through
//     Math.fround (`F` below) and every store lands in the Float32Array. The
//     double-rounding of a product costs at most one ulp against the C for
//     pathological inputs; the reference-DFT test pins < 1e-4.
//  3. The `COSTABLE(n)`/`SINTABLE(n)` static arrays (dsputil.h:87,89) are
//     re-created by ff_init_ff_cos_tabs instead of being written in place. Same
//     values, same sizes; a re-init while a context is live is harmless because
//     the values are identical.
//  4. The `BUTTERFLIES`/`TRANSFORM`/`PASS`/`DECL_FFT` macros become helper
//     functions and closures. DECL_FFT's twelve generated functions
//     (fft.cpp:333–347) are closures in fft_dispatch; the arithmetic and the
//     recursion order are identical.
//  5. `ff_fft_init`'s `s->exptab1` SSE scratch is built exactly as upstream
//     (fft.cpp:126–143) even though `split_radix` is hardcoded 1 so the branch is
//     unreachable: the port keeps the branch rather than deleting code the
//     oracle has.
//  6. BUTTERFLIES (fft.cpp:208–216) and BUTTERFLIES_BIG (fft.cpp:221–232) differ
//     only in load/store ordering, so the port keeps ONE kernel with the BIG
//     ordering instead of two copies of the same arithmetic (see the butterfly
//     section below).
//
// Bounds: fft sizes are 2^2…2^16 — ff_fft_init refuses anything else
// (fft.cpp:99–100), which bounds both the tables (17 entries, at most 2^15
// floats each) and the recursion depth of split_radix_permutation (≤ nbits ≤ 16).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { FFTContext } from "./dsputil.js";
import { av_freep, av_malloc } from "./mem.js";

/** sqrthalf = (float) M_SQRT1_2 (fft.cpp:196). */
const sqrthalf = Math.fround(Math.SQRT1_2);

/** float rounding of a JS double — the C `float` temporary (deviation 2). */
const F = Math.fround;

/** ff_cos_tabs (fft.cpp:29–45, dsputil.h:82) — index is log2(n); 0–3 stay null. */
export const ff_cos_tabs = new Array(17).fill(null);

/**
 * ff_init_ff_cos_tabs (fft.cpp:62–72) — cos(2*pi*x/n) for 0 <= x <= n/4 followed
 * by its reverse. `index` is log2(n); only 4…16 are ever requested because
 * ff_fft_init caps nbits at 16 (fft.cpp:99) and the loop starts at 4
 * (fft.cpp:112).
 * @param {number} index log2 of the table size
 * @returns {Float32Array|null}
 */
export function ff_init_ff_cos_tabs(index) {
	if (index < 2 || index > 16) {
		// Upstream writes through ff_cos_tabs[index] unchecked (a NULL deref for
		// index < 4); the port refuses loudly instead (rule 12).
		Log(LogLevel.ERROR, "BIKPlayer", `ff_init_ff_cos_tabs(${index}): index out of range 2..16`);
		return null;
	}
	const m = 1 << index;
	const freq = (2 * Math.PI) / m;
	const tab = new Float32Array(m / 2);
	for (let i = 0; i <= m / 4; i++) tab[i] = Math.cos(i * freq);
	for (let i = 1; i < m / 4; i++) tab[m / 2 - i] = tab[i];
	ff_cos_tabs[index] = tab;
	return tab;
}

/**
 * split_radix_permutation (fft.cpp:49–59). Recursive like upstream; the depth is
 * bounded by nbits (n halves every call, n <= 2^16), so at most 16 frames.
 * @param {number} i
 * @param {number} n
 * @param {number} inverse
 * @returns {number}
 */
function split_radix_permutation(i, n, inverse) {
	if (n <= 2) return i & 1;
	let m = n >> 1;
	if (!(i & m)) return split_radix_permutation(i, m, inverse) * 2;
	m >>= 1;
	if ((inverse !== 0) === ((i & m) === 0)) return split_radix_permutation(i, m, inverse) * 4 + 1;
	return split_radix_permutation(i, m, inverse) * 4 - 1;
}

/**
 * ff_fft_init (fft.cpp:74–160).
 * @param {FFTContext} s
 * @param {number} nbits log2 of the input length (2…16)
 * @param {number} inverse 0 forward, non-zero inverse
 * @returns {number} 0 on success, -1 on failure
 */
export function ff_fft_init(s, nbits, inverse) {
	if (nbits < 2 || nbits > 16) {
		Log(LogLevel.ERROR, "BIKPlayer", `ff_fft_init: nbits ${nbits} outside 2..16`);
		return -1;
	}
	s.nbits = nbits;
	const n = 1 << nbits;

	// s->exptab = (FFTComplex*) av_malloc((n/2) * sizeof(FFTComplex)) (fft.cpp:104)
	s.tmp_buf = null;
	s.exptab = av_malloc(n, Float32Array);
	if (!s.exptab) return fftFail(s);
	s.revtab = av_malloc(n, Uint16Array); // fft.cpp:107
	if (!s.revtab) return fftFail(s);
	s.inverse = inverse;

	// `float s2 = inverse ? 1.0 : -1.0` (fft.cpp:111) — only the non-split-radix
	// branch uses it.
	s.fft_permute = ff_fft_permute_c;
	s.fft_calc = ff_fft_calc_c;
	s.exptab1 = null;
	s.split_radix = 1; // fft.cpp:115 — hardcoded: the split-radix path always runs

	if (s.split_radix) {
		for (let j = 4; j <= nbits; j++) ff_init_ff_cos_tabs(j);
		for (let i = 0; i < n; i++) {
			// s->revtab[-split_radix_permutation(i, n, inverse) & (n - 1)] = i
			// (fft.cpp:115): the negation then mask is two's-complement index
			// folding; JS `&` is the same int32 operation.
			s.revtab[-split_radix_permutation(i, n, s.inverse) & (n - 1)] = i;
		}
		// s->tmp_buf = malloc(n * sizeof(FFTComplex)) (fft.cpp:118) = 2n floats
		s.tmp_buf = av_malloc(2 * n, Float32Array);
		if (!s.tmp_buf) return fftFail(s);
	} else {
		// fft.cpp:117–158 — unreachable while split_radix is 1, ported as-is.
		const s2 = inverse ? 1.0 : -1.0;
		for (let i = 0; i < n / 2; i++) {
			const alpha = (2 * Math.PI * i) / n;
			const c1 = Math.cos(alpha);
			const s1 = Math.sin(alpha) * s2;
			s.exptab[2 * i] = c1;
			s.exptab[2 * i + 1] = s1;
		}

		const np = 1 << nbits;
		let nblocks = np >> 3;
		const np2 = np >> 1;
		s.exptab1 = av_malloc(2 * np, Float32Array); // np * 2 * sizeof(FFTComplex)
		if (!s.exptab1) return fftFail(s);
		let q = 0; // FFTComplex* q = s->exptab1, advanced one complex at a time
		do {
			for (let l = 0; l < np2; l += 2 * nblocks) {
				s.exptab1[q++] = s.exptab[2 * l];
				s.exptab1[q++] = s.exptab[2 * l + 1];
				s.exptab1[q++] = s.exptab[2 * (l + nblocks)];
				s.exptab1[q++] = s.exptab[2 * (l + nblocks) + 1];

				s.exptab1[q++] = -s.exptab[2 * l + 1];
				s.exptab1[q++] = s.exptab[2 * l];
				s.exptab1[q++] = -s.exptab[2 * (l + nblocks) + 1];
				s.exptab1[q++] = s.exptab[2 * (l + nblocks)];
			}
			nblocks = nblocks >> 1;
		} while (nblocks !== 0); // nblocks halves every pass, so ≤ nbits passes
		av_freep(s, "exptab"); // fft.cpp:145 av_freep(&s->exptab)

		/* compute bit reverse table (fft.cpp:148–154) */
		for (let i = 0; i < n; i++) {
			let m = 0;
			for (let j = 0; j < nbits; j++) m |= ((i >> j) & 1) << (nbits - j - 1);
			s.revtab[i] = m;
		}
	}

	return 0;
}

/** fft.cpp:155–160 — the shared failure path. */
function fftFail(s) {
	av_freep(s, "revtab");
	av_freep(s, "exptab");
	av_freep(s, "exptab1");
	av_freep(s, "tmp_buf");
	return -1;
}

/**
 * ff_fft_permute_c (fft.cpp:164–186) — the permutation that must run before the
 * butterflies. With a tmp_buf the split-radix path de-interleaves through the
 * scratch buffer; otherwise the swaps are done in place.
 * @param {FFTContext} s
 * @param {Float32Array} z interleaved complex data
 */
export function ff_fft_permute_c(s, z) {
	const revtab = s.revtab;
	const np = 1 << s.nbits;

	if (s.tmp_buf) {
		// for (j) s->tmp_buf[revtab[j]] = z[j]; memcpy(z, tmp_buf, ...)
		const tmp = s.tmp_buf;
		for (let j = 0; j < np; j++) {
			const k = 2 * revtab[j];
			tmp[k] = z[2 * j];
			tmp[k + 1] = z[2 * j + 1];
		}
		z.set(tmp.subarray(0, 2 * np));
		return;
	}

	/* reverse (fft.cpp:181–186) */
	for (let j = 0; j < np; j++) {
		const k = revtab[j];
		if (k < j) {
			const re = z[2 * k];
			const im = z[2 * k + 1];
			z[2 * k] = z[2 * j];
			z[2 * k + 1] = z[2 * j + 1];
			z[2 * j] = re;
			z[2 * j + 1] = im;
		}
	}
}

/**
 * ff_fft_end (fft.cpp:188–194) — release the revtab/exptab/tmp_buf allocations.
 * @param {FFTContext} s
 */
export function ff_fft_end(s) {
	av_freep(s, "revtab");
	av_freep(s, "exptab");
	av_freep(s, "exptab1");
	av_freep(s, "tmp_buf");
}

// --- butterfly kernels (fft.cpp:196–330) -------------------------------------
//
// BF(x, y, a, b) (fft.cpp:203–206) is `x = a - b; y = a + b`, both from the same
// inputs, so every site below keeps the old values in locals first.
//
// BUTTERFLIES (fft.cpp:208–216) and BUTTERFLIES_BIG (fft.cpp:221–232) differ only
// in whether the four complex operands are loaded before or after the temporary
// arithmetic, which is bit-identical by construction. The port keeps ONE kernel
// with the BUTTERFLIES_BIG load ordering (deviation 6) instead of two copies of
// the same math; `pass` therefore has no `big` flag.

/** BUTTERFLIES (fft.cpp:208–216) with the TRANSFORM temporaries precomputed.
 * Offsets are flat float indices of each operand's `.re` component. */
function butterflies(z, o0, o1, o2, o3, t1, t2, t5, t6) {
	const r0 = z[o0];
	const i0 = z[o0 + 1];
	const r1 = z[o1];
	const i1 = z[o1 + 1];

	const t3 = F(t5 - t1); // BF(t3, t5, t5, t1)
	const t5s = F(t5 + t1);
	const t4 = F(t2 - t6); // BF(t4, t6, t2, t6)
	const t6s = F(t2 + t6);

	z[o2] = r0 - t5s; // BF(a2.re, a0.re, a0.re, t5)
	z[o0] = r0 + t5s;
	z[o3 + 1] = i1 - t3; // BF(a3.im, a1.im, a1.im, t3)
	z[o1 + 1] = i1 + t3;
	z[o3] = r1 - t4; // BF(a3.re, a1.re, a1.re, t4)
	z[o1] = r1 + t4;
	z[o2 + 1] = i0 - t6s; // BF(a2.im, a0.im, a0.im, t6)
	z[o0 + 1] = i0 + t6s;
}

/**
 * TRANSFORM(a0, a1, a2, a3, wre, wim) (fft.cpp:234–243). The four complex
 * operands are passed as flat float offsets of their `.re` components.
 */
function transform(z, o0, o1, o2, o3, wre, wim) {
	const a2re = z[o2];
	const a2im = z[o2 + 1];
	const a3re = z[o3];
	const a3im = z[o3 + 1];
	const t1 = F(a2re * wre + a2im * wim);
	const t2 = F(a2im * wre - a2re * wim);
	const t5 = F(a3re * wre - a3im * wim);
	const t6 = F(a3im * wre + a3re * wim);
	butterflies(z, o0, o1, o2, o3, t1, t2, t5, t6);
}

/** TRANSFORM_ZERO(a0, a1, a2, a3) (fft.cpp:245–254). */
function transformZero(z, o0, o1, o2, o3) {
	butterflies(z, o0, o1, o2, o3, z[o2], z[o2 + 1], z[o3], z[o3 + 1]);
}

/**
 * PASS(pass) (fft.cpp:258–266) — one split-radix stage over z[0…8n-1] with the
 * w[1…2n-1] twiddles. `off` is the complex offset of z, `n` the stage half length.
 * @param {Float32Array} z
 * @param {number} off complex offset into z
 * @param {Float32Array} wre cos table row for this size
 * @param {number} n
 */
function pass(z, off, wre, n) {
	const o1 = 2 * n; // complex offsets
	const o2 = 4 * n;
	const o3 = 6 * n;
	let wim = o1; // const FFTSample* wim = wre + o1
	let wr = 0;
	let zc = 2 * off; // flat float offset of z[0]

	transformZero(z, zc, zc + 2 * o1, zc + 2 * o2, zc + 2 * o3);
	transform(z, zc + 2, zc + 2 * o1 + 2, zc + 2 * o2 + 2, zc + 2 * o3 + 2, wre[1], wre[wim - 1]);

	// `do { ... } while (--n)` with n pre-decremented: the body runs n-1 times.
	// Written as a counting loop so n == 1 cannot wrap to -1 (rule 21; the only
	// callers pass n4/2 >= 4).
	for (let remaining = n - 1; remaining > 0; remaining--) {
		zc += 4; // z += 2 (complex) = 4 floats
		wr += 2;
		wim -= 2;
		transform(z, zc, zc + 2 * o1, zc + 2 * o2, zc + 2 * o3, wre[wr], wre[wim]);
		transform(
			z,
			zc + 2,
			zc + 2 * o1 + 2,
			zc + 2 * o2 + 2,
			zc + 2 * o3 + 2,
			wre[wr + 1],
			wre[wim - 1],
		);
	}
}

/** fft4 (fft.cpp:282–294). */
function fft4(z, off = 0) {
	const o = 2 * off;
	const r0 = z[o];
	const i0 = z[o + 1];
	const r1 = z[o + 2];
	const i1 = z[o + 3];
	const r2 = z[o + 4];
	const i2 = z[o + 5];
	const r3 = z[o + 6];
	const i3 = z[o + 7];

	const t3 = F(r0 - r1); // BF(t3, t1, z[0].re, z[1].re)
	const t1 = F(r0 + r1);
	const t8 = F(r3 - r2); // BF(t8, t6, z[3].re, z[2].re)
	const t6 = F(r3 + r2);
	z[o + 4] = t1 - t6; // BF(z[2].re, z[0].re, t1, t6)
	z[o] = t1 + t6;
	const t4 = F(i0 - i1); // BF(t4, t2, z[0].im, z[1].im)
	const t2 = F(i0 + i1);
	const t7 = F(i2 - i3); // BF(t7, t5, z[2].im, z[3].im)
	const t5 = F(i2 + i3);
	z[o + 7] = t4 - t8; // BF(z[3].im, z[1].im, t4, t8)
	z[o + 3] = t4 + t8;
	z[o + 6] = t3 - t7; // BF(z[3].re, z[1].re, t3, t7)
	z[o + 2] = t3 + t7;
	z[o + 5] = t2 - t5; // BF(z[2].im, z[0].im, t2, t5)
	z[o + 1] = t2 + t5;
}

/** fft8 (fft.cpp:296–315). */
function fft8(z, off = 0) {
	const o = 2 * off;
	fft4(z, off);

	// BF(t1, z[5].re, z[4].re, -z[5].re)
	const z4re = z[o + 8];
	const z4im = z[o + 9];
	const z5re = z[o + 10];
	const z5im = z[o + 11];
	const z6re = z[o + 12];
	const z6im = z[o + 13];
	const z7re = z[o + 14];
	const z7im = z[o + 15];

	const t1 = F(z4re - -z5re);
	z[o + 10] = z4re + -z5re;
	const t2 = F(z4im - -z5im); // BF(t2, z[5].im, z[4].im, -z[5].im)
	z[o + 11] = z4im + -z5im;
	const t3 = F(z6re - -z7re); // BF(t3, z[7].re, z[6].re, -z[7].re)
	z[o + 14] = z6re + -z7re;
	const t4 = F(z6im - -z7im); // BF(t4, z[7].im, z[6].im, -z[7].im)
	z[o + 15] = z6im + -z7im;

	const t8 = F(t3 - t1); // BF(t8, t1, t3, t1)
	const t1s = F(t3 + t1);
	const t7 = F(t2 - t4); // BF(t7, t2, t2, t4)
	const t2s = F(t2 + t4);

	const a0re = z[o];
	const a0im = z[o + 1];
	z[o + 8] = a0re - t1s; // BF(z[4].re, z[0].re, z[0].re, t1)
	z[o] = a0re + t1s;
	z[o + 9] = a0im - t2s; // BF(z[4].im, z[0].im, z[0].im, t2)
	z[o + 1] = a0im + t2s;

	const a2re = z[o + 4];
	const a2im = z[o + 5];
	z[o + 12] = a2re - t7; // BF(z[6].re, z[2].re, z[2].re, t7)
	z[o + 4] = a2re + t7;
	z[o + 13] = a2im - t8; // BF(z[6].im, z[2].im, z[2].im, t8)
	z[o + 5] = a2im + t8;

	transform(z, o + 2, o + 6, o + 10, o + 14, sqrthalf, sqrthalf);
}

/** fft16 (fft.cpp:317–329, the !CONFIG_SMALL variant). */
function fft16(z, off = 0) {
	const o = 2 * off;
	fft8(z, off);
	fft4(z, off + 8);
	fft4(z, off + 12);

	const cos16 = ff_cos_tabs[4];
	if (!cos16) {
		Log(LogLevel.ERROR, "BIKPlayer", "fft16: ff_cos_16 is not initialised (ff_fft_init first)");
		return;
	}

	transformZero(z, o, o + 8, o + 16, o + 24);
	transform(z, o + 4, o + 12, o + 20, o + 28, sqrthalf, sqrthalf);
	transform(z, o + 2, o + 10, o + 18, o + 26, cos16[1], cos16[3]);
	transform(z, o + 6, o + 14, o + 22, o + 30, cos16[3], cos16[1]);
}

/**
 * DECL_FFT(n, n2, n4) (fft.cpp:277–280): recurse into the two half transforms,
 * then one split-radix stage. Returns the closure that stands in for fft##n.
 * @param {number} nbits
 * @returns {(z: Float32Array, off?: number) => void} `off`: the complex offset a larger transform starts this one at (BIKNOISE-1)
 */
function declFft(nbits) {
	const n = 1 << nbits;
	const n4 = n >> 2;
	const lower = nbits - 1 - 2; // fft##n2 in fft_dispatch
	const lower4 = nbits - 2 - 2; // fft##n4 in fft_dispatch
	// fft.cpp:338–341 `#define pass pass_big` for sizes >= 1024 selects the
	// layered BUTTERFLIES_BIG macro, which the single ported kernel already is
	// (deviation 6).
	return (z, off = 0) => {
		fft_dispatch[lower](z, off);
		fft_dispatch[lower4](z, off + n4 * 2);
		fft_dispatch[lower4](z, off + n4 * 3);
		const wre = ff_cos_tabs[nbits];
		if (!wre) {
			Log(LogLevel.ERROR, "BIKPlayer", `fft${n}: ff_cos_${n} is not initialised`);
			return;
		}
		pass(z, off, wre, n4 / 2);
	};
}

/** fft_dispatch[] (fft.cpp:349–363) — index `nbits - 2`. */
const fft_dispatch = [
	fft4,
	fft8,
	fft16,
	// DECL_FFT(32 … 65536) (fft.cpp:333–347)
	declFft(5),
	declFft(6),
	declFft(7),
	declFft(8),
	declFft(9),
	declFft(10),
	declFft(11),
	declFft(12),
	declFft(13),
	declFft(14),
	declFft(15),
	declFft(16),
];

/**
 * ff_fft_calc_c (fft.cpp:367–369) — run the butterflies for the context's size.
 * @param {FFTContext} s
 * @param {Float32Array} z
 */
export function ff_fft_calc_c(s, z) {
	const fn = fft_dispatch[s.nbits - 2];
	if (!fn) {
		Log(LogLevel.ERROR, "BIKPlayer", `ff_fft_calc_c: nbits ${s.nbits} outside 2..16`);
		return;
	}
	fn(z);
}
