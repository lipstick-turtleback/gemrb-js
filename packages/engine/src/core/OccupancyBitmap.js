// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/OccupancyBitmap.h
// Purpose: OccupancyBitmap declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/OccupancyBitmap.h (round 397, wave 8). A
// three-level hierarchical occupancy bitmap: l1 holds one bit per slot, l2 one
// bit per l1 word, l3 one bit per l2 word — so NextSetFrom skips empty ranges
// in O(levels) instead of scanning. Words are 64-bit.
//
// Deviations: the C++ template <SLOTS> becomes a constructor argument; the
// uint64_t words become BigInt (masked to 64 bits). CountTrailingZeros uses the
// upstream de Bruijn fallback (the hardware intrinsics are platform-specific).
// Upstream guards this header with _MSC_VER; the behavior is ported regardless.

const WORD_BITS = 64;
const WORD_SHIFT = 6;
const WORD_MASK = WORD_BITS - 1;
const MASK64 = (1n << 64n) - 1n;

// de Bruijn B(2,6) constant + inverse index (OccupancyBitmap.h:166–173).
const deBruijn = 0x03f79d71b4cb0a89n;
const ctzIndex = [
	0, 1, 48, 2, 57, 49, 28, 3, 61, 58, 50, 42, 38, 29, 17, 4, 62, 55, 59, 36, 53, 51, 43, 22, 45, 39,
	33, 30, 24, 18, 12, 5, 63, 47, 56, 27, 60, 41, 37, 16, 54, 35, 52, 21, 44, 32, 23, 11, 46, 26, 40,
	15, 34, 20, 31, 10, 25, 14, 19, 9, 13, 8, 7, 6,
];

/** Bit (OccupancyBitmap.h:121–121). */
function bit(n) {
	return 1n << BigInt(n);
}

/** MaskFrom (OccupancyBitmap.h:124–128) — bits at or above p (64-bit). */
function maskFrom(p) {
	return p >= WORD_BITS ? 0n : (MASK64 << BigInt(p)) & MASK64;
}

/** CountTrailingZeros (OccupancyBitmap.h:141–177) — de Bruijn fallback. */
function countTrailingZeros(v) {
	const isolated = v & -v; // lowest set bit
	const key = Number(((isolated * deBruijn) & MASK64) >> BigInt(WORD_BITS - WORD_SHIFT));
	return ctzIndex[key];
}

/** OccupancyBitmap (OccupancyBitmap.h:28–179). */
export class OccupancyBitmap {
	constructor(slots) {
		this.SLOTS = slots;
		this.L1_WORDS = Math.ceil(slots / WORD_BITS);
		this.L2_WORDS = Math.ceil(this.L1_WORDS / WORD_BITS);
		this.l1 = new Array(this.L1_WORDS).fill(0n);
		this.l2 = new Array(this.L2_WORDS).fill(0n);
		this.l3 = 0n;
	}

	/** Clear (OccupancyBitmap.h:41–46). */
	clear() {
		this.l1.fill(0n);
		this.l2.fill(0n);
		this.l3 = 0n;
	}

	/** ClearRange (OccupancyBitmap.h:58–66). */
	clearRange(lo, hi) {
		const loWord = lo >> WORD_SHIFT;
		const hiWord = hi >> WORD_SHIFT;
		for (let w = loWord; w <= hiWord; w++) this.l1[w] = 0n;
		for (let w = loWord >> WORD_SHIFT; w <= hiWord >> WORD_SHIFT; w++) this.l2[w] = 0n;
		this.l3 = 0n;
	}

	/** Set (OccupancyBitmap.h:68–75). */
	set(slot) {
		const w1 = slot >> WORD_SHIFT;
		this.l1[w1] |= bit(slot & WORD_MASK);
		this.l2[w1 >> WORD_SHIFT] |= bit(w1 & WORD_MASK);
		this.l3 |= bit(w1 >> WORD_SHIFT);
	}

	/** Reset (OccupancyBitmap.h:77–89). */
	reset(slot) {
		const w1 = slot >> WORD_SHIFT;
		this.l1[w1] &= ~bit(slot & WORD_MASK);
		if (this.l1[w1] !== 0n) return;
		const w2 = w1 >> WORD_SHIFT;
		this.l2[w2] &= ~bit(w1 & WORD_MASK);
		if (this.l2[w2] !== 0n) return;
		this.l3 &= ~bit(w2);
	}

	/** Test (OccupancyBitmap.h:91–95). */
	test(slot) {
		return (this.l1[slot >> WORD_SHIFT] & bit(slot & WORD_MASK)) !== 0n;
	}

	/** NextSetFrom (OccupancyBitmap.h:98–118). */
	nextSetFrom(from) {
		if (from >= this.SLOTS) return this.SLOTS;
		const w1 = from >> WORD_SHIFT;
		const here = this.l1[w1] & maskFrom(from & WORD_MASK);
		if (here !== 0n) return (w1 << WORD_SHIFT) | countTrailingZeros(here);

		// nothing left in from's own l1 word; find the next non-empty one.
		let w2 = w1 >> WORD_SHIFT;
		let cand = this.l2[w2] & maskFrom((w1 & WORD_MASK) + 1);
		if (cand === 0n) {
			const upper = this.l3 & maskFrom(w2 + 1);
			if (upper === 0n) return this.SLOTS;
			w2 = countTrailingZeros(upper);
			cand = this.l2[w2];
		}
		const nextW1 = (w2 << WORD_SHIFT) | countTrailingZeros(cand);
		return (nextW1 << WORD_SHIFT) | countTrailingZeros(this.l1[nextW1]);
	}
}
