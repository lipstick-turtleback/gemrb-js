// SPDX-License-Identifier: GPL-2.0-or-later
// Wave 19, W19-S1-07 — ACM synthesis: pin the faithful limb and settle the geometry.
//
// The row claimed `synthesize` (ACMReader.js:141–172) generalised beyond the domain upstream
// survives, because a probe read `CSubbandDecoder::block_size` as the ACM block size
// ((1 << levels) * subblocks, ACMReader.cpp:49). The decoder's own `block_size` is
// `1 << lev_cnt` (decoder.h:19–20), so `decode_data`'s first pass is
// `block_size >> 1 == bands >> 1` columns × `blocks << 1 == 2 * subblocks` rows (decoder.cpp:21–31)
// and every later pass halves the columns and doubles the rows — the ladder the port runs, for
// every `subblocks` value. These pins therefore compare the shipped decoder against a
// transcription of `sub_4d3fcc`/`sub_4d420c` (decoder.cpp:45–175) for `subblocks == 1` (the
// fixture the row demands) *and* for `subblocks == 2` (the geometry it called divergent).
//
// The one deviation the port does carry is `amplitude`'s refusal: upstream's `buff_middle` is
// filled over `[-count, count-1]` (unpacker.cpp:113–123) and indexed unchecked, so a corrupt
// value reads stale heap; the port throws BinaryFormatError instead. The edge of that filled
// domain is pinned exactly, so the boundary cannot drift.
import assert from "node:assert/strict";
import test from "node:test";

import { BinaryFormatError } from "../src/core/errors.js";
import { decodeAcm } from "../src/plugins/ACMReader/ACMReader.js";

/**
 * A faithful transcription of CSubbandDecoder (decoder.cpp:21–175) for one stream: the memory
 * buffer persists across blocks, the first pass writes `short[2]` per column into one int, later
 * passes write `int[2]`.
 */
class OracleSubbandDecoder {
	constructor(levels) {
		this.levels = levels;
		this.blockSize = 1 << levels; // decoder.h:19–20
		const ints = Math.max(1, 3 * (this.blockSize >> 1) - 2) + 8; // init_decoder (:11–18)
		this.mem = new Int32Array(ints);
	}
	#short(v) {
		return (v << 16) >> 16;
	}
	#setShorts(index, a, b) {
		this.mem[index] = ((b & 0xffff) << 16) | (a & 0xffff);
	}
	#low(index) {
		return this.#short(this.mem[index] & 0xffff);
	}
	#high(index) {
		return this.#short((this.mem[index] >>> 16) & 0xffff);
	}
	decodeData(block, subblocks) {
		if (!this.levels) return [...block]; // no levels - no work (:22–24)
		const buf = Int32Array.from(block);
		const mem = this.mem;
		let memPtr = 0;
		let sb = this.blockSize >> 1;
		let blocks = subblocks << 1;
		// sub_4d3fcc (decoder.cpp:45–137)
		if (blocks === 2) {
			for (let i = 0; i < sb; i++) {
				const r0 = buf[i];
				const r1 = buf[i + sb];
				buf[i] = r0 + this.#low(memPtr + i) + 2 * this.#high(memPtr + i);
				buf[i + sb] = 2 * r0 - this.#high(memPtr + i) - r1;
				this.#setShorts(memPtr + i, r0, r1);
			}
		} else if (blocks === 4) {
			for (let i = 0; i < sb; i++) {
				const r0 = buf[i];
				const r1 = buf[i + sb];
				const r2 = buf[i + 2 * sb];
				const r3 = buf[i + 3 * sb];
				buf[i] = this.#low(memPtr + i) + 2 * this.#high(memPtr + i) + r0;
				buf[i + sb] = -this.#high(memPtr + i) + 2 * r0 - r1;
				buf[i + 2 * sb] = r0 + 2 * r1 + r2;
				buf[i + 3 * sb] = -r1 + 2 * r2 - r3;
				this.#setShorts(memPtr + i, r2, r3);
			}
		} else {
			for (let i = 0; i < sb; i++) {
				let p = i;
				let db0 = 0;
				let db1 = 0;
				let r0 = 0;
				let r1 = 0;
				let r2 = 0;
				let r3 = 0;
				if ((blocks >> 1) & 1) {
					r0 = buf[p];
					r1 = buf[p + sb];
					buf[p] = this.#low(memPtr + i) + 2 * this.#high(memPtr + i) + r0;
					buf[p + sb] = -this.#high(memPtr + i) + 2 * r0 - r1;
					p += 2 * sb;
					db0 = r0;
					db1 = r1;
				} else {
					db0 = this.#low(memPtr + i);
					db1 = this.#high(memPtr + i);
				}
				for (let j = 0; j < blocks >> 2; j++) {
					r0 = buf[p];
					buf[p] = db0 + 2 * db1 + r0;
					p += sb;
					r1 = buf[p];
					buf[p] = -db1 + 2 * r0 - r1;
					p += sb;
					r2 = buf[p];
					buf[p] = r0 + 2 * r1 + r2;
					p += sb;
					r3 = buf[p];
					buf[p] = -r1 + 2 * r2 - r3;
					p += sb;
					db0 = r2;
					db1 = r3;
				}
				this.#setShorts(memPtr + i, r2, r3);
			}
		}
		// `mem_ptr += sb_size;` then `for (i…) buff_ptr[i * sb_size]++` (:32–35)
		for (let i = 0; i < blocks; i++) buf[i * sb] += 1;
		memPtr += sb;
		sb >>= 1;
		blocks <<= 1;
		while (sb !== 0) {
			// sub_4d420c (decoder.cpp:138–175)
			if (blocks === 4) {
				for (let i = 0; i < sb; i++) {
					const r0 = buf[i];
					const r1 = buf[i + sb];
					const r2 = buf[i + 2 * sb];
					const r3 = buf[i + 3 * sb];
					buf[i] = mem[memPtr + i * 2] + 2 * mem[memPtr + i * 2 + 1] + r0;
					buf[i + sb] = -mem[memPtr + i * 2 + 1] + 2 * r0 - r1;
					buf[i + 2 * sb] = r0 + 2 * r1 + r2;
					buf[i + 3 * sb] = -r1 + 2 * r2 - r3;
					mem[memPtr + i * 2] = r2;
					mem[memPtr + i * 2 + 1] = r3;
				}
			} else {
				for (let i = 0; i < sb; i++) {
					let p = i;
					let db0 = mem[memPtr + i * 2];
					let db1 = mem[memPtr + i * 2 + 1];
					let r0 = 0;
					let r1 = 0;
					let r2 = 0;
					let r3 = 0;
					for (let j = 0; j < blocks >> 2; j++) {
						r0 = buf[p];
						buf[p] = db0 + 2 * db1 + r0;
						p += sb;
						r1 = buf[p];
						buf[p] = -db1 + 2 * r0 - r1;
						p += sb;
						r2 = buf[p];
						buf[p] = r0 + 2 * r1 + r2;
						p += sb;
						r3 = buf[p];
						buf[p] = -r1 + 2 * r2 - r3;
						p += sb;
						db0 = r2;
						db1 = r3;
					}
					mem[memPtr + i * 2] = db0;
					mem[memPtr + i * 2 + 1] = db1;
				}
			}
			memPtr += sb << 1;
			sb >>= 1;
			blocks <<= 1;
		}
		return [...buf];
	}
}

/**
 * A one-channel ACM stream whose bands use the plain `mode >= 3 && mode <= 16` limb only, so the
 * unpacked block is known exactly: `block[row * bands + band] = (short)(value * step)`.
 * @returns {{ bytes: Uint8Array, unpacked: number[][] }} the stream and its decoded blocks
 */
function acmStream({ levels, subblocks, blocks, quantizerPower = 15, step = 5 }) {
	const bands = 1 << levels;
	const bits = [];
	const put = (value, count) => {
		for (let i = 0; i < count; i++) bits.push((value >> i) & 1);
	};
	const unpacked = [];
	for (let n = 0; n < blocks; n++) {
		put(quantizerPower, 4); // get_one_block: pwr (:112)
		put(step, 16); // val
		const block = new Array(bands * subblocks).fill(0);
		for (let band = 0; band < bands; band++) {
			const mode = 3 + ((band + n) % 14); // 3..16, the `1 << (mode-1)` bias limb
			put(mode, 5);
			const bias = 1 << (mode - 1);
			// the limb reads one value per ROW (unpackBand: `for (row < rows) read(mode)`)
			for (let row = 0; row < subblocks; row++) {
				const raw = (band * 7 + n * 13 + row * 5 + 1) & ((1 << mode) - 1);
				put(raw, mode);
				block[row * bands + band] = (((raw - bias) * step) << 16) >> 16; // unpacker.cpp:113–123
			}
		}
		unpacked.push(block);
	}
	const bytes = new Uint8Array(14 + Math.ceil(bits.length / 8));
	const header = new DataView(bytes.buffer);
	header.setUint32(0, 0x01032897, true); // ACM signature
	header.setUint32(4, blocks * bands * subblocks, true); // samples
	header.setUint16(8, 1, true); // channels
	header.setUint16(10, 22050, true); // rate
	header.setUint16(12, (subblocks << 4) | levels, true); // geometry (:46–47)
	for (const [i, bit] of bits.entries()) bytes[14 + (i >> 3)] |= bit << (i & 7);
	return { bytes, unpacked };
}

/** read_samples: `(short)((*values) >> levels)` (ACMReader.cpp:92–94). */
function oracleSamples(unpacked, levels, subblocks) {
	const decoder = new OracleSubbandDecoder(levels);
	const out = [];
	for (const block of unpacked) {
		for (const value of decoder.decodeData(block, subblocks)) {
			out.push(((value >> levels) << 16) >> 16);
		}
	}
	return out;
}

test("subblocks == 1: the shipped ladder is sub_4d3fcc/sub_4d420c bit for bit (W19-S1-07)", () => {
	for (const levels of [1, 2, 3, 4]) {
		const { bytes, unpacked } = acmStream({ levels, subblocks: 1, blocks: 3 });
		const sound = decodeAcm({ bytes });
		assert.deepEqual(
			[...sound.samples],
			oracleSamples(unpacked, levels, 1),
			`levels=${levels} (bands=${1 << levels}): the oracle's own first pass is bands >> 1 wide`,
		);
	}
});

test("subblocks == 2: the geometry the row called divergent is identical too", () => {
	for (const levels of [1, 2, 3]) {
		const { bytes, unpacked } = acmStream({ levels, subblocks: 2, blocks: 3 });
		const sound = decodeAcm({ bytes });
		assert.deepEqual(
			[...sound.samples],
			oracleSamples(unpacked, levels, 2),
			`levels=${levels}: decode_data's blocks == 4 limb`,
		);
	}
});

test("subblocks == 3: the ring limb (blocks >> 2) is the same arithmetic", () => {
	const { bytes, unpacked } = acmStream({ levels: 2, subblocks: 3, blocks: 2 });
	assert.deepEqual([...decodeAcm({ bytes }).samples], oracleSamples(unpacked, 2, 3));
});

/** pwr = 1 → bound = 2, so the filled quantizer table holds exactly -2..1 (mode 3 reads 3 bits). */
function edgeStream(raws) {
	const bits = [];
	const put = (value, count) => {
		for (let i = 0; i < count; i++) bits.push((value >> i) & 1);
	};
	put(1, 4); // get_one_block: pwr = 1
	put(3, 16); // val = step 3
	for (const raw of raws) {
		put(3, 5); // mode 3 → bias 4
		put(raw, 3);
	}
	const bytes = new Uint8Array(14 + Math.ceil(bits.length / 8));
	const header = new DataView(bytes.buffer);
	header.setUint32(0, 0x01032897, true);
	header.setUint32(4, raws.length, true);
	header.setUint16(8, 1, true);
	header.setUint16(10, 22050, true);
	header.setUint16(12, 0x11, true); // levels 1, subblocks 1
	for (const [i, bit] of bits.entries()) bytes[14 + (i >> 3)] |= bit << (i & 7);
	return bytes;
}

test("the amplitude domain edge is upstream's filled [-count, count-1] (unpacker.cpp:113–123)", () => {
	// -bound (-2) and bound-1 (1) are both inside the table upstream fills, so both must decode.
	const edge = [2, 5].map((raw) => raw - 4); // -2 and 1
	const legal = edgeStream([2, 5]);
	assert.doesNotThrow(() => decodeAcm({ bytes: legal }));
	const unpacked = [edge.map((value) => ((value * 3) << 16) >> 16)];
	assert.deepEqual([...decodeAcm({ bytes: legal }).samples], oracleSamples(unpacked, 1, 1));

	// one past the edge is where upstream reads stale heap; the port refuses with its file context.
	assert.throws(
		() => decodeAcm({ bytes: edgeStream([6, 7]) }), // values 2 and 3
		(error) =>
			error instanceof BinaryFormatError && /outside the block quantizer/.test(error.message),
		"the port refuses what upstream would read as stale heap (marked deviation, rule 12)",
	);
});
