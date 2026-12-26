// GemRB port metadata (generated)
// Upstream: core/RNG.cpp core/RNG.h
// Purpose: RNG implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/RNG.h + core/RNG.cpp (round 309, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream is std::mt19937_64 + std::uniform_int_distribution /
// std::bernoulli_distribution. The distribution algorithms are
// implementation-defined; this port pins **libstdc++ (GCC/Linux)** — GemRB's
// reference toolchain (decisions.md round 309). BigInt carries the 64-bit
// state exactly; Number() conversion happens only at the int32 result
// boundary (and the canonical-double division, which is exact).
//
// Deviations (documented, AGENTS rule 1):
// - The time-hash seeding constructor is RNG.cpp:19–35 verbatim (below): the
//   default `RNG` hashes the current time(NULL) like upstream, so two live
//   sessions do not share one stream. r1650 W10-FXA-5: the constructor used to
//   fall back to std::mt19937_64's default 5489, and *nothing* in the boot ever
//   called seedInstance, so every live session played the same dice.
// - Determinism is preserved through seedInstance(seed), which tests and hosts
//   inject; RAND/RandomPoint/RandomFlip keep their upstream free-function shape
//   against that instance (the thread_local singleton, RNG.cpp:40–44).

import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";

const N = 312;
const M = 156;
const MATRIX_A = 0xb5026f5aa96619e9n;
const UPPER_MASK = 0xffffffff80000000n; // most significant 33 bits
const LOWER_MASK = 0x7fffffffn; // least significant 31 bits
const MASK64 = 0xffffffffffffffffn;
const INIT_MULT = 6364136223846793005n;

/**
 * std::mt19937_64 — the 64-bit Mersenne Twister (Matsumoto & Nishimura).
 * Seeding and tempering follow the C++ standard's exact constants; the
 * reference vector (seed 5489 → 14514284786278117030, …) is pinned in the
 * test suite.
 */
export class MT19937_64 {
	constructor(seed = 5489n) {
		this.mt = new Array(N);
		this.index = N;
		this.seed(seed);
	}

	/** seed() — standard init: mt[i] = f*(mt[i-1] ^ (mt[i-1] >> 62)) + i. */
	seed(s) {
		this.mt[0] = BigInt(s) & MASK64;
		for (let i = 1; i < N; i++) {
			const prev = this.mt[i - 1];
			this.mt[i] = (INIT_MULT * (prev ^ (prev >> 62n)) + BigInt(i)) & MASK64;
		}
		this.index = N;
	}

	twist() {
		for (let i = 0; i < N; i++) {
			const x = (this.mt[i] & UPPER_MASK) | (this.mt[(i + 1) % N] & LOWER_MASK);
			let xA = x >> 1n;
			if (x & 1n) xA ^= MATRIX_A;
			this.mt[i] = this.mt[(i + M) % N] ^ xA;
		}
		this.index = 0;
	}

	/** operator() — one tempered 64-bit draw (u=29/d=0x5555…, s=17/b=0x71D6…,
	 * t=37/c=0xFFF7…, l=43 — the standard mt19937_64 tempering). */
	next() {
		if (this.index >= N) this.twist();
		let x = this.mt[this.index++];
		x ^= (x >> 29n) & 0x5555555555555555n;
		x ^= (x << 17n) & 0x71d67fffeda60000n;
		x ^= (x << 37n) & 0xfff7eee000000000n;
		x ^= x >> 43n;
		return x & MASK64;
	}

	min() {
		return 0n;
	}

	max() {
		return MASK64;
	}
}

/**
 * The time-hash seed of RNG.cpp:19–35: `seed = seed * 257 + byte` over the bytes
 * of `time(NULL)`, in uint32 arithmetic — the multiply wraps mod 2^32, which is
 * exactly what Math.imul gives.
 */
export function timeSeed(now = Date.now()) {
	// time_t is a signed 64-bit second count on the reference platforms
	const seconds = BigInt(Math.trunc(now / 1000));
	const bytes = new Uint8Array(8);
	new DataView(bytes.buffer).setBigInt64(0, seconds, true); // little-endian host
	let seed = 0;
	for (const byte of bytes) seed = (Math.imul(seed, 257) + byte) >>> 0;
	return seed;
}

/**
 * std::uniform_int_distribution (libstdc++ bits/uniform_int_dist.h) for an
 * int32 [a,b] over mt19937_64: downscale with rejection.
 *   uerange = b-a+1; scaling = (2^64-1)/uerange; past = uerange*scaling;
 *   draw until ret < past; ret /= scaling; + a.
 * The upscaling branch (urngrange < urange) cannot fire for int32 ranges over
 * a 64-bit engine — omitted, like the C++ template's dead instantiation.
 */
function uniformInt(engine, a, b) {
	const urngrange = MASK64; // max() - min()
	const urange = BigInt(b - a);
	if (urngrange > urange) {
		const uerange = urange + 1n;
		const scaling = urngrange / uerange;
		const past = uerange * scaling;
		let ret;
		do {
			ret = engine.next();
		} while (ret >= past);
		return Number(ret / scaling) + a;
	}
	// full-range equality branch (not reachable for int32, kept for shape)
	return Number(engine.next()) + a;
}

/**
 * RNG (RNG.h:27–70). rand() carries the upstream quirks: min==max returns
 * without a draw; (0, negative) computes −rand(0, +|max|) (the "rand() % -foo"
 * rescue); min>max is an upstream assert(false) → RangeError here.
 */
export class RNG {
	constructor(seed) {
		this.engine = new MT19937_64(seed === undefined ? timeSeed() : BigInt(seed));
	}

	/** rand<NUM_T=int32_t> (RNG.h:36–60); default max = INT32_MAX-1. */
	rand(min = 0, max = 0x7ffffffe) {
		let signum = 1;
		let lo = min;
		let hi = max;
		if (min === max) {
			// "For complete fairness and equal timing, this should be a roll,
			// but let's skip it anyway" (RNG.h:40–42)
			return max;
		}
		if (min === 0 && max < 0) {
			signum = -1;
			hi = -max;
		} else if (min > max) {
			// RNG.h:49–52 — `assert(false)` "makes no sense, but also gives unexpected
			// results", then a release build still constructs the distribution with the
			// inverted bounds (undefined behaviour upstream). r1686 W10-FXA-7: the port
			// threw a RangeError out of RAND, aborting the caller's whole update (and
			// with no log, rule 12). It now reports the inversion and rolls the bounds
			// in order — one draw, like upstream, with a defined result.
			Log(
				LogLevel.ERROR,
				"RNG",
				"rand({}, {}): min > max (upstream assert, RNG.h:50) — rolling the bounds in order",
				min,
				max,
			);
			[lo, hi] = [hi, lo]; // a local, not the parameter (biome noParameterAssign)
		}
		return signum * uniformInt(this.engine, lo, hi);
	}

	/**
	 * randPct (RNG.h:62–66) — std::bernoulli_distribution(pct): libstdc++
	 * compares generate_canonical<double,53>(engine) < pct. For mt19937_64
	 * that is ONE draw: k = ceil(53/64) = 1, canonical = draw / 2^64 (the
	 * double rounding of the 64-bit integer is Number()'s own round-to-nearest,
	 * identical to the C++ static_cast; the /2^64 is exact).
	 */
	randPct(pct) {
		return Number(this.engine.next()) / 2 ** 64 < pct;
	}
}

// --- singleton + free functions (RNG.h:72–95) ------------------------------

let instance = null;

/** RNG::getInstance() (RNG.cpp:40–44) — lazy module singleton. */
export function getInstance() {
	if (!instance) instance = new RNG();
	return instance;
}

/**
 * Deterministic re-seed of the singleton (deviation: upstream seeds once from
 * a time hash; hosts/tests inject the seed — the injected-RNG law).
 */
export function seedInstance(seed) {
	instance = new RNG(seed);
	return instance;
}

/** RAND(min, max) (RNG.h:72–86) — int32 form; the <short promotion is a no-op here. */
export function RAND(min = 0, max = 0x7ffffffe) {
	return getInstance().rand(min, max);
}

/**
 * Roll (Interface.cpp:2250–2265) — dice/size guards, the >100-dice shortcut,
 * then sum of RAND(1,size) — verified, unit-tested (rng.test.js).
 */
export function roll(dice, size, add) {
	if (dice < 1) return add;
	if (size < 1) return add;
	// Interface.cpp:2259 — int*int product wraps as signed int32 before the /2
	if (dice > 100) return add + Math.trunc(Math.imul(dice, size) / 2);
	// C++ accumulates into its by-value `add` param; a local keeps that law.
	let total = add;
	for (let i = 0; i < dice; i++) {
		total += RAND(1, size);
	}
	return total;
}

/** RandomPoint (RNG.h:82–88) — x draw first, then y (order matters). */
export function RandomPoint(xmin = 0, xmax = 0x7ffffffe, ymin = 0, ymax = 0x7ffffffe) {
	const x = RAND(xmin, xmax);
	const y = RAND(ymin, ymax);
	return { x, y };
}

/** RandomFlip (RNG.h:90–93) — rand(0,1). */
export function RandomFlip() {
	return getInstance().rand(0, 1);
}
