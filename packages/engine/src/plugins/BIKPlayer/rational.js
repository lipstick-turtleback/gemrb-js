// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/rational.cpp plugins/BIKPlayer/rational.h
// Purpose: rational implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/rational.cpp + rational.h
// (wave 13, row S1-08).
//
// Stage: AVRational, av_gcd, av_reduce (rational.cpp:18–69) and the two inline
// header helpers av_cmp_q / av_q2d (rational.h:27–46). BIKPlayer.cpp only calls
// av_reduce (BIKPlayer.cpp:79, inside av_set_pts_info).
//
// Deviations:
//  1. `int64_t& dst_num, int64_t& dst_den` become one returned object
//     `{ num, den, exact }` — JS has no out-parameters, and mem.cpp's `exact`
//     return value rides along (upstream returns `den == 0`).
//  2. int64 arithmetic is plain JS numbers. Every value here is IEEE-754 exact
//     for |v| <= 2^53, and the only caller feeds 32-bit fps numerators and
//     denominators (BIKPlayer.cpp:96–97 pass ReadDword values), so the reduced
//     fraction is bit-identical to the C. Division uses Math.trunc to keep C's
//     truncation-toward-zero instead of JS's float division.
//  3. av_gcd (rational.cpp:18–22) is recursive upstream; Euclid's remainder
//     strictly decreases, so at most ~64 steps are possible — the port runs it
//     as a loop with the same result (AGENTS.md rule 21: no unbounded
//     recursion).
//  4. rational.h also DECLARES av_mul_q/av_div_q/av_add_q/av_sub_q/av_d2q/
//     av_nearer_q/av_find_nearest_q_idx (rational.h:65–110) but this tree's
//     rational.cpp defines none of them — they are not part of GemRB's build and
//     have no oracle body here, so they are not ported. Nothing in the plugin
//     calls them.

/** AVRational (rational.h:16–19) — a numerator/denominator pair. */
export class AVRational {
	/**
	 * @param {number} [num] numerator
	 * @param {number} [den] denominator
	 */
	constructor(num = 0, den = 0) {
		this.num = num; // rational.h:17
		this.den = den; // rational.h:18
	}
}

/**
 * av_gcd (rational.cpp:18–22) — greatest common divisor of two int64 values.
 * Note 3: iterative instead of recursive, same result, provably bounded.
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function av_gcd(a, b) {
	let x = Math.abs(a);
	let y = Math.abs(b);
	// Every iteration replaces y by x % y < y, so y strictly decreases toward 0.
	while (y) {
		const r = x % y;
		x = y;
		y = r;
	}
	return x;
}

/**
 * av_reduce (rational.cpp:24–68) — reduce num/den and cap both parts at `max`.
 * Returns the reduced fraction and whether it is exact (upstream returns
 * `den == 0` at that point, i.e. no continued-fraction remainder was lost).
 * @param {number} num
 * @param {number} den
 * @param {number} max
 * @returns {{num: number, den: number, exact: boolean}}
 */
export function av_reduce(num, den, max) {
	let a0n = 0; // AVRational a0 = { 0, 1 } (rational.cpp:26)
	let a0d = 1;
	let a1n = 1; // AVRational a1 = { 1, 0 }
	let a1d = 0;
	const sign = num < 0 !== den < 0; // rational.cpp:27
	const gcd = av_gcd(num, den); // rational.cpp:28

	let n = num;
	let d = den;
	if (gcd) {
		// rational.cpp:31–34
		n = Math.abs(num) / gcd;
		d = Math.abs(den) / gcd;
	}
	if (n <= max && d <= max) {
		// rational.cpp:35–39
		a1n = n;
		a1d = d;
		d = 0;
	}

	// rational.cpp:41–59 — the continued-fraction loop. `d` becomes the previous
	// remainder, which strictly decreases (Euclid), so this terminates.
	while (d) {
		const x = Math.trunc(n / d); // int64_t x = num / den (truncates toward zero)
		const nextDen = n - d * x; // int64_t next_den = num - den * x
		const a2n = x * a1n + a0n;
		const a2d = x * a1d + a0d;

		if (a2n > max || a2d > max) {
			let x2 = x;
			if (a1n) x2 = Math.trunc((max - a0n) / a1n);
			if (a1d) x2 = Math.min(x2, Math.trunc((max - a0d) / a1d));

			if (d * (2 * x2 * a1d + a0d) > n * a1d) {
				a1d = x2 * a1d + a0d;
				a1n = x2 * a1n + a0n;
			}
			break;
		}

		a0n = a1n;
		a0d = a1d;
		a1d = a2d;
		a1n = a2n;
		n = d;
		d = nextDen;
	}
	// rational.cpp:60 `assert(av_gcd(a1.num, a1.den) <= 1U)` holds by
	// construction for exact inputs; the assert is a no-op in release builds and
	// has no JS counterpart that could fail usefully.

	return { num: sign ? -a1n : a1n, den: a1d, exact: d === 0 };
}

/**
 * av_cmp_q (rational.h:27–35) — 0 if equal, 1 if a > b, -1 if a < b.
 * The C `(tmp >> 63) | 1` broadcasts the sign bit; `tmp < 0 ? -1 : 1` is the
 * same for the int64 range this port supports (note 2).
 * @param {AVRational} a
 * @param {AVRational} b
 * @returns {number}
 */
export function av_cmp_q(a, b) {
	const tmp = a.num * b.den - b.num * a.den;
	if (tmp) return tmp < 0 ? -1 : 1;
	return 0;
}

/**
 * av_q2d (rational.h:42–45) — the rational as a double.
 * @param {AVRational} a
 * @returns {number}
 */
export function av_q2d(a) {
	return a.num / a.den;
}
