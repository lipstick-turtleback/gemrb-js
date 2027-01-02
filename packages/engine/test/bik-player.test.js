// SPDX-License-Identifier: GPL-2.0-or-later

// Headless pins for the Bink player port (wave 13, row S1-08).
//
// Every fixture here is SYNTHETIC and built in the test — no game data. The
// three groups:
//   * the codec limbs with hand-computed expectations (bit reader, IDCT, FFT,
//     RDFT, DCT, rational helpers, the bundle/Huffman decoders);
//   * a hand-built BIKi container (header + frame index table + two frames) that
//     the player must parse and decode end to end;
//   * the loud-refusal paths (a non-BIK stream, a bit-reader overrun).
//
// What a synthetic frame can and cannot cover: a frame whose nine bundles are
// all empty decodes to SKIP blocks, which exercise DecodeVideoFrame's plane/row/
// block walk, the motion copy and the YV12 hand-off — but not the DCT/run/pattern
// painters with real coefficients. Those limbs are pinned at function level
// (binkIdct, read_dcs, read_block_types, read_motion_values, read_colors,
// read_patterns) instead of through a whole frame.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { BufferFormat } from "../src/core/Video/Video.js";
import {
	AVFrame,
	avLog2,
	BIK_SIGNATURE_DATA,
	BIKPlayer,
	BlockTypes,
	binkIdct,
	ff_float_to_int16_interleave_c,
	Sources,
} from "../src/plugins/BIKPlayer/BIKPlayer.js";
import { Tree } from "../src/plugins/BIKPlayer/common.js";
import { ff_dct_calc, ff_dct_end, ff_dct_init } from "../src/plugins/BIKPlayer/dct.js";
import {
	DCTContext,
	FFTContext,
	ff_fft_calc,
	ff_fft_permute,
	RDFTContext,
	RDFTransformType,
} from "../src/plugins/BIKPlayer/dsputil.js";
import { ff_fft_end, ff_fft_init } from "../src/plugins/BIKPlayer/fft.js";
import { GetBitContext, VLC } from "../src/plugins/BIKPlayer/GetBitContext.js";
import { av_malloc, avMemReset, avMemStats } from "../src/plugins/BIKPlayer/mem.js";
import {
	AVRational,
	av_cmp_q,
	av_gcd,
	av_q2d,
	av_reduce,
} from "../src/plugins/BIKPlayer/rational.js";
import { ff_rdft_calc, ff_rdft_end, ff_rdft_init } from "../src/plugins/BIKPlayer/rdft.js";

// --- fixtures ---------------------------------------------------------------

/** LSB-first bit writer matching GetBitContext::get_bits' bit order. */
class BitWriter {
	constructor() {
		this.bytes = [];
		this.bitCount = 0;
	}

	putBit(bit) {
		if ((this.bitCount & 7) === 0) this.bytes.push(0);
		if (bit) this.bytes[this.bytes.length - 1] |= 1 << (this.bitCount & 7);
		this.bitCount++;
	}

	put(value, count) {
		for (let i = 0; i < count; i++) this.putBit((value >> i) & 1);
	}

	align32() {
		while (this.bitCount & 31) this.putBit(0);
	}

	/** The reader's buffer: AV_RL32 pads with zeros, so 4 slack bytes are added. */
	toBytes() {
		const out = new Uint8Array(this.bytes.length + 4);
		out.set(this.bytes);
		return out;
	}
}

/** Independent av_log2 (BIKPlayer.cpp:454–468) for the fixture bit widths. */
const log2 = (v) => 31 - Math.clz32(v);

const FIX_W = 32;
const FIX_H = 24;
/** Offset of frame 0: 44 header bytes + 2 table words + ReadHeader's trailing seek(4). */
const FIX_HEADER_END = 56;

/**
 * One BIKi video frame whose nine bundles carry no entries: every block type
 * decodes as SKIP_BLOCK (bundle bytes stay 0), so the frame is a pure motion copy
 * of the previous one. Mirrors what DecodeVideoFrame reads, in its order:
 * 32 skipped header bits, then per plane 9 bundle trees (the DC bundles have
 * none, COLORS has sixteen) and one 9-reader refill per block row.
 */
function buildSkipFrameBytes(width = FIX_W, height = FIX_H) {
	const bwY = (width + 7) >> 3;
	const bhY = (height + 7) >> 3;
	const bwC = (width + 15) >> 4;
	const bhC = (height + 15) >> 4;
	const bw = new BitWriter();
	bw.put(0, 32); // v_gb.skip_bits(32)

	for (let plane = 0; plane < 3; plane++) {
		const planeWidth = plane ? width >> 1 : width;
		const blockW = plane ? bwC : bwY;
		const blockH = plane ? bhC : bhY;

		// read_bundle for sources 0..8; vlc_num 0 means "syms = 0..15".
		for (let i = 0; i < Sources.BINK_NB_SRC; i++) {
			if (i === Sources.BINK_SRC_COLORS)
				bw.put(0, 16 * 4); // 16 colour trees
			else if (i === Sources.BINK_SRC_INTRA_DC || i === Sources.BINK_SRC_INTER_DC) continue;
			else bw.put(0, 4);
		}

		const lenBlock = log2((planeWidth >> 3) + 511) + 1;
		const lenSub = log2((planeWidth >> 4) + 511) + 1;
		const lenColors = log2((planeWidth >> 3) * 64 + 511) + 1;
		const lenPattern = log2((blockW << 3) + 511) + 1;
		const lenRun = log2((planeWidth >> 3) * 48 + 511) + 1;

		for (let y = 0; y < blockH; y++) {
			// init_lengths (BIKPlayer.cpp:832–857) widths; all counts are 0.
			bw.put(0, lenBlock); // BLOCK_TYPES
			bw.put(0, lenSub); // SUB_BLOCK_TYPES
			bw.put(0, lenColors); // COLORS
			bw.put(0, lenPattern); // PATTERN
			bw.put(0, lenBlock); // X_OFF
			bw.put(0, lenBlock); // Y_OFF
			bw.put(0, lenBlock); // INTRA_DC
			bw.put(0, lenBlock); // INTER_DC
			bw.put(0, lenRun); // RUN
		}
		bw.align32();
	}
	return bw.toBytes();
}

/**
 * A two-frame BIKi file with a known geometry and frame table:
 * "BIKi", 32x24, 15/1 fps, no audio tracks, both frames at known offsets.
 */
function buildMovie() {
	const video = buildSkipFrameBytes();
	const frame = new Uint8Array(4 + video.length);
	frame.set(video, 4); // audframesize = 0, then the video bitstream

	const frame0 = FIX_HEADER_END;
	const frame1 = frame0 + frame.length;
	const total = frame1 + frame.length;

	const bytes = new Uint8Array(total);
	const view = new DataView(bytes.buffer);
	bytes.set(
		[...BIK_SIGNATURE_DATA].map((c) => c.charCodeAt(0)),
		0,
	);
	view.setUint32(4, total - 8, true); // filesize (ReadHeader adds 8 back)
	view.setUint32(8, 2, true); // framecount
	view.setUint32(12, 256, true); // maxframesize
	view.setUint32(16, 0, true); // skipped dword
	view.setUint32(20, FIX_W, true);
	view.setUint32(24, FIX_H, true);
	view.setUint32(28, 15, true); // fps numerator
	view.setUint32(32, 1, true); // fps denominator
	view.setUint32(36, 0, true); // skipped dword
	view.setUint32(40, 0, true); // tracks
	view.setUint32(44, frame0 | 1, true); // frame 0 offset + keyframe bit
	view.setUint32(48, frame1, true); // frame 1 offset
	// 52..55: the dword ReadHeader skips after the table.
	bytes.set(frame, frame0);
	bytes.set(frame, frame1);
	return { bytes, frame, frame0, frame1 };
}

/** A player with the VLC tables, frame planes and bundle buffers but no stream. */
function playerWithVideoInit() {
	const player = new BIKPlayer({});
	player.header.width = FIX_W;
	player.header.height = FIX_H;
	assert.equal(player.video_init(), 0);
	return player;
}

/** An identity tree exactly as read_tree(vlc_num = 0) builds it. */
function identityTree() {
	const tree = new Tree();
	const bw = new BitWriter();
	bw.put(0, 4); // vlc_num 0
	const gb = new GetBitContext();
	gb.init_get_bits(bw.toBytes(), 4);
	gb.read_tree(tree);
	return tree;
}

/** Run `fn` with the engine log captured at every level. */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(`${m.level}:${m.owner}:${m.message}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		removeLogWriter(writer);
		setMainLogLevel(previous);
	}
}

// --- 1. the bit reader ------------------------------------------------------

test("GetBitContext reads 32-bit words LSB-first, peeks, and aligns", () => {
	const bytes = Uint8Array.from([0b1010_1100, 0b0000_0011, 0, 0]);
	const gb = new GetBitContext();
	gb.init_get_bits(bytes, bytes.length * 8);

	// bit 0 is the first bit of the stream: 0xAC = 1010_1100 -> 0,0,1,1,0,1,0,1
	assert.equal(gb.get_bits(1), 0);
	assert.equal(gb.get_bits(1), 0);
	assert.equal(gb.get_bits(1), 1);
	assert.equal(gb.get_bits(1), 1);
	// remaining high nibble of the first byte is 0xA
	assert.equal(gb.get_bits(4), 0xa);

	// peek does not consume; crossing a byte boundary uses the next byte's bits
	assert.equal(gb.peek_bits(8), 0b0000_0011);
	assert.equal(gb.get_bits_count(), 8);
	assert.equal(gb.get_bits(8), 0b0000_0011);
	assert.equal(gb.get_bits_count(), 16);

	// get_bits_long splits at 16 bits for n > 17
	gb.init_get_bits(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0xff]), 40);
	assert.equal(gb.get_bits_long(23), 0x7fffff);
	assert.equal(gb.peek_bits(1), 1);

	// get_bits_align32 rounds the cursor up to the next 32-bit boundary
	gb.init_get_bits(new Uint8Array(8), 64);
	gb.skip_bits(5);
	gb.get_bits_align32();
	assert.equal(gb.get_bits_count(), 32);
	gb.skip_bits(1);
	gb.get_bits_align32();
	assert.equal(gb.get_bits_count(), 64);
});

test("GetBitContext logs a bit-reader overrun once and reads zeros past the end", () => {
	const gb = new GetBitContext();
	const bytes = Uint8Array.from([0xff, 0xff]);
	gb.init_get_bits(bytes, 16);

	const { lines } = captureLogs(() => {
		assert.equal(gb.get_bits(16), 0xffff);
		// past the end of the stream: the four bytes C would read out of FFmpeg's
		// zero padding are 0, and the overrun is reported (GetBitContext.js dev. 2)
		assert.equal(gb.get_bits(8), 0);
		assert.equal(gb.get_bits(8), 0);
		return gb.get_bits(8);
	});
	const overruns = lines.filter((l) => l.includes("bit reader overrun"));
	assert.equal(overruns.length, 1, `expected one overrun log, got ${lines.join(" | ")}`);

	// init_get_bits refuses a negative size loudly (GetBitContext.cpp:66–70)
	const { lines: badLines, result } = captureLogs(() => {
		const g = new GetBitContext();
		g.init_get_bits(bytes, -8);
		return g.size_in_bits;
	});
	assert.equal(result, 0);
	assert.ok(badLines.some((l) => l.includes("invalid bit size")));
});

test("read_tree builds the identity tree and the explicit-symbol form", () => {
	// vlc_num 0 -> syms become 0..15 (GetBitContext.cpp:88–92)
	const identity = identityTree();
	assert.equal(identity.vlc_num, 0);
	assert.deepEqual([...identity.syms], [...Array(16).keys()]);

	// branch 1 (GetBitContext.cpp:94–105): 4-bit vlc_num = 3, flag 1,
	// len 1 -> symbols 5, 9, then the unused values 0,1,2,3,4,6,7 in order.
	const bw = new BitWriter();
	bw.put(3, 4);
	bw.put(1, 1);
	bw.put(1, 3); // len = 1
	bw.put(5, 4);
	bw.put(9, 4);
	const gb = new GetBitContext();
	gb.init_get_bits(bw.toBytes(), bw.bitCount);
	const tree = new Tree();
	gb.read_tree(tree);
	assert.equal(tree.vlc_num, 3);
	assert.deepEqual([...tree.syms], [5, 9, 0, 1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14, 15]);
});

test("VLC builds a lookup table and init_vlc refuses a table it cannot fit", () => {
	// tree 0 of binkdata.h: 16 codes of 4 bits, LE order -> table[i] = symbol i
	const vlc = new VLC();
	vlc.table = new Int16Array(2 * 16);
	vlc.table_allocated = 16;
	const lens = Uint8Array.from({ length: 16 }, () => 4);
	const bits = Uint8Array.from({ length: 16 }, (_, i) => i);
	assert.equal(vlc.init_vlc(4, 16, lens, 1, 1, bits, 1, 1, 2 /* INIT_VLC_LE */), 0);
	for (let i = 0; i < 16; i++) {
		assert.equal(vlc.table[2 * i], i);
		assert.equal(vlc.table[2 * i + 1], 4);
	}

	// a table that needs more rows than allocated fails loudly
	const tooSmall = new VLC();
	tooSmall.table = new Int16Array(2 * 2);
	tooSmall.table_allocated = 2;
	const { lines, result } = captureLogs(() => tooSmall.init_vlc(4, 16, lens, 1, 1, bits, 1, 1, 2));
	assert.equal(result, -1);
	assert.ok(lines.some((l) => l.includes("alloc_table")));
});

// --- 2. the Bink IDCT -------------------------------------------------------

test("bink_idct turns a DC-only block into a flat (DC + 127) >> 8 plane", () => {
	// Hand-computed from BIKPlayer.cpp:1139–1213: with only block[0] = X set, the
	// column pass leaves column 0 of tblock = X (t5 = t4 = t6 = t7 on that column)
	// and the row pass writes (X + 0x7f) >> 8 into all 64 samples.
	for (const [dc, want] of [
		[8192, 32], // (8192 + 127) >> 8
		[1000, 4], // (1127) >> 8
		[0, 0],
		[-255, 0], // (-128) >> 8 is -1 in C's arithmetic shift, so check the sign case below
	]) {
		const block = new Int16Array(64);
		block[0] = dc;
		binkIdct(block);
		if (dc === -255) {
			// C's `>>` on a negative int is an arithmetic shift: (-255+127) >> 8 = -1,
			// truncated into the int16 block.
			assert.equal(block[0], -1);
		} else {
			assert.ok(
				[...block].every((v) => v === want),
				`DC ${dc}: expected all ${want}, got ${[...block].slice(0, 8)}`,
			);
		}
	}
});

test("bink_idct keeps the column/row orientation of a two-coefficient block", () => {
	// block[0] = A, block[32] = B (both in column 0 of the coefficient block).
	// Column pass: t0 = A+B, t1 = A-B, every other term 0, so
	//   tblock[0] = tblock[56] = tblock[32] = tblock[24] = A+B
	//   tblock[8] = tblock[48] = tblock[16] = tblock[40] = A-B
	// Row pass: only column 0 is non-zero, so each output row is constant and
	// equals (tblock[row] + 0x7f) >> 8.
	const A = 1024;
	const B = 512;
	const block = new Int16Array(64);
	block[0] = A;
	block[32] = B;
	binkIdct(block);

	const hi = (A + B + 0x7f) >> 8; // 6
	const lo = (A - B + 0x7f) >> 8; // 2
	const wantRows = [hi, lo, lo, hi, hi, lo, lo, hi];
	assert.deepEqual(wantRows, [6, 2, 2, 6, 6, 2, 2, 6]);
	for (let y = 0; y < 8; y++) {
		const row = [...block.subarray(y * 8, y * 8 + 8)];
		assert.deepEqual(row, Array(8).fill(wantRows[y]), `row ${y}`);
	}
});

// --- 3. FFT / RDFT / DCT ----------------------------------------------------

test("ff_fft_calc matches a reference DFT and inverts under the opposite sign", () => {
	const nbits = 4;
	const n = 1 << nbits;
	const x = Array.from({ length: n }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 1.9));

	const s = new FFTContext();
	assert.equal(ff_fft_init(s, nbits, 0), 0);
	const z = new Float32Array(2 * n);
	for (let i = 0; i < n; i++) z[2 * i] = x[i];
	ff_fft_permute(s, z);
	ff_fft_calc(s, z);

	// forward transform = sum x[t] e^{-2*pi*i*k*t/n}
	for (let k = 0; k < n; k++) {
		let re = 0;
		let im = 0;
		for (let t = 0; t < n; t++) {
			const a = (-2 * Math.PI * k * t) / n;
			re += x[t] * Math.cos(a);
			im += x[t] * Math.sin(a);
		}
		assert.ok(Math.abs(re - z[2 * k]) < 1e-4, `re[${k}] ${z[2 * k]} vs ${re}`);
		assert.ok(Math.abs(im - z[2 * k + 1]) < 1e-4, `im[${k}] ${z[2 * k + 1]} vs ${im}`);
	}
	ff_fft_end(s);

	// ff_fft_init refuses a size outside 2..16 (fft.cpp:99–100) and says so
	const { lines, result } = captureLogs(() => {
		const bad = new FFTContext();
		return ff_fft_init(bad, 17, 0);
	});
	assert.equal(result, -1);
	assert.ok(lines.some((l) => l.includes("nbits 17")));
});

test("BIKNOISE-1: transforms as large as the films use match a reference, not only small ones", () => {
	// A transform of 128 and more is put together of parts that are put together themselves (fft.cpp:277–280).
	for (const nbits of [6, 7, 8, 10]) {
		const n = 1 << nbits;
		const s = new DCTContext();
		assert.equal(ff_dct_init(s, nbits, 1), 0);
		const given = Float32Array.from({ length: n }, (_, i) => (Math.sin(i * i + 1) * 100) / (i + 1));
		const got = given.slice();
		ff_dct_calc(s, got);
		for (let i = 0; i < n; i++) {
			let want = given[0];
			for (let k = 1; k < n; k++) want += 2 * given[k] * Math.cos((Math.PI / n) * (i + 0.5) * k);
			assert.ok(
				Math.abs(want / n - got[i]) < 1e-4,
				`${n} values, [${i}]: ${got[i]} instead of ${want / n}`,
			);
		}
		ff_dct_end(s);
	}
});

test("ff_rdft_calc matches a reference DFT and pairs with its inverse", () => {
	const n = 16;
	const x = Array.from({ length: n }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 1.9));

	const fwd = new RDFTContext();
	assert.equal(ff_rdft_init(fwd, 4, RDFTransformType.RDFT), 0);
	const data = new Float32Array(n);
	data.set(x);
	ff_rdft_calc(fwd, data);

	// packing: data[0] = Re X0, data[1] = Re X(n/2), then (re, im) pairs
	for (let k = 0; k <= n / 2; k++) {
		let re = 0;
		let im = 0;
		for (let t = 0; t < n; t++) {
			const a = (-2 * Math.PI * k * t) / n;
			re += x[t] * Math.cos(a);
			im += x[t] * Math.sin(a);
		}
		if (k === 0) assert.ok(Math.abs(re - data[0]) < 1e-4);
		else if (k === n / 2) assert.ok(Math.abs(re - data[1]) < 1e-4);
		else {
			assert.ok(Math.abs(re - data[2 * k]) < 1e-4, `re[${k}]`);
			assert.ok(Math.abs(im - data[2 * k + 1]) < 1e-4, `im[${k}]`);
		}
	}

	// the matching inverse pair (RDFT/IRDFT, RIDFT/IRIDFT) reconstructs n/2 * x
	const inv = new RDFTContext();
	assert.equal(ff_rdft_init(inv, 4, RDFTransformType.IRDFT), 0);
	ff_rdft_calc(inv, data);
	for (let i = 0; i < n; i++) {
		assert.ok(Math.abs(data[i] - (n / 2) * x[i]) < 1e-4, `roundtrip[${i}] ${data[i]}`);
	}
	ff_rdft_end(fwd);
	ff_rdft_end(inv);
});

test("ff_dct_calc matches the hand-computed DCT of a delta and its inverse", () => {
	const n = 16;
	const s = new DCTContext();
	assert.equal(ff_dct_init(s, 4, 0), 0);
	const data = new Float32Array(n);
	data[0] = 1;
	ff_dct_calc(s, data);
	// forward DCT of delta[0] is cos(pi*k/(2n)) (dct.cpp:50–63)
	for (let k = 0; k < n; k++) {
		assert.ok(Math.abs(data[k] - Math.cos((Math.PI * k) / (2 * n))) < 1e-4, `k=${k}`);
	}
	ff_dct_end(s);

	// inverse DCT of {2n, 0, ...} is the constant 2 (dct.cpp:35–48, 59–60)
	const inv = new DCTContext();
	assert.equal(ff_dct_init(inv, 4, 1), 0);
	const spec = new Float32Array(n);
	spec[0] = 2 * n;
	ff_dct_calc(inv, spec);
	for (let i = 0; i < n; i++) assert.ok(Math.abs(spec[i] - 2) < 1e-4, `i=${i}`);
	ff_dct_end(inv);
});

// --- 4. rational + mem helpers ---------------------------------------------

test("av_reduce / av_cmp_q / av_q2d / av_gcd follow avutil's laws", () => {
	const exact = av_reduce(30000, 1001, 0x7fffffff);
	assert.deepEqual(exact, { num: 30000, den: 1001, exact: true });

	const reduced = av_reduce(640, 480, 0x7fffffff);
	assert.deepEqual(reduced, { num: 4, den: 3, exact: true });

	const negative = av_reduce(-25, 100, 0x7fffffff);
	assert.deepEqual(negative, { num: -1, den: 4, exact: true });

	// A max below the true denominator forces the continued-fraction fallback
	// (rational.cpp:50–58). For 30000/1001 = 29.97 the convergents are 29/1, 30/1
	// and 989/33; 989 > 255, and the tie-break test (rational.cpp:53) rejects the
	// x = 7 truncation of a1, so upstream returns 30/1 and reports "not exact".
	const capped = av_reduce(30000, 1001, 255);
	assert.deepEqual(capped, { num: 30, den: 1, exact: false });

	assert.equal(av_gcd(30000, 1001), 1);
	assert.equal(av_gcd(640, 480), 160);
	assert.equal(av_gcd(0, 7), 7);

	assert.equal(av_cmp_q(new AVRational(1, 2), new AVRational(1, 3)), 1);
	assert.equal(av_cmp_q(new AVRational(1, 3), new AVRational(1, 2)), -1);
	assert.equal(av_cmp_q(new AVRational(2, 4), new AVRational(1, 2)), 0);
	assert.equal(av_q2d(new AVRational(15, 1)), 15);
});

test("av_malloc refuses the sizes mem.cpp refuses and the ledger stays balanced", () => {
	const { lines, result } = captureLogs(() => {
		const a = av_malloc(0);
		const b = av_malloc(0x7fffffff);
		return [a, b];
	});
	assert.deepEqual(result, [null, null]);
	assert.ok(lines.some((l) => l.includes("zero-sized")));
	assert.ok(lines.some((l) => l.includes("INT_MAX - 16")));

	avMemReset();
	const ptr = av_malloc(64);
	assert.equal(ptr.length, 64);
	assert.deepEqual(avMemStats(), { liveCount: 1, liveBytes: 64, totalAllocs: 1, totalFrees: 0 });
	avMemStats();
	assert.equal(avMemStats().liveBytes, 64);
});

// --- 5. the container -------------------------------------------------------

test("BIKPlayer parses a BIKi header, frame table and timebase", () => {
	const { bytes, frame, frame0, frame1 } = buildMovie();
	const player = new BIKPlayer({});
	const { lines } = captureLogs(() => {
		assert.equal(player.import(new MemoryStream("synthetic.bik", bytes)), true);
	});

	assert.deepEqual(player.dimensions(), { w: FIX_W, h: FIX_H });
	assert.equal(player.frames.length, 2);
	assert.deepEqual(
		player.frames.map((f) => ({ pos: f.pos, size: f.size, keyframe: f.keyframe })),
		[
			{ pos: frame0, size: frame.length, keyframe: 1 },
			{ pos: frame1, size: frame.length, keyframe: 0 },
		],
	);
	// av_set_pts_info(fps_den, fps_num) reduced 1/15
	assert.deepEqual(player.v_timebase, new AVRational(1, 15));
	assert.equal(player.header.framecount, 2);
	assert.equal(player.header.maxframesize, 256);
	// the audio seam is absent: sound_init follows upstream's null-stream path and
	// says so once (BIKPlayer.cpp:293)
	assert.equal(player.s_audio, false);
	// BIKPlayer.cpp:68 — the movie buffer format the host must create
	assert.equal(player.movieFormat, BufferFormat.YV12);
	assert.ok(lines.some((l) => l.includes("audio stream seam")));
	player.stop();
});

test("the sound of a Bink film goes to the engine's own audio driver (BIKPlayer.cpp:290; BIKSOUND-1)", () => {
	const { bytes } = buildMovie();
	let stopped = 0;
	const stream = { feed: () => true, stop: () => stopped++ };
	const player = new BIKPlayer({ audioDriver: { createStreamable: () => stream } });
	assert.equal(player.import(new MemoryStream("synthetic.bik", bytes)), true);
	assert.equal(player.audioStream, stream);
	player.FreeAudioStream();
	assert.equal(stopped, 1);
});

test("GetBitContext may look ahead past the end; only bits that are used count as overrun (BIKSOUND-1)", () => {
	const gb = new GetBitContext();
	gb.init_get_bits(Uint8Array.from([0xff, 0xff]), 16);
	const { lines } = captureLogs(() => assert.equal(gb.get_bits(16), 0xffff));
	assert.deepEqual(lines, []);
});

test("BIKPlayer refuses a non-BIK stream loudly", () => {
	const bytes = new Uint8Array(64);
	bytes.set([0x4d, 0x56, 0x45, 0x31]); // "MVE1"
	const player = new BIKPlayer({});
	const { lines, result } = captureLogs(() => player.import(new MemoryStream("notbik.mve", bytes)));
	assert.equal(result, false);
	assert.equal(player.validVideo, false);
	assert.ok(
		lines.some((l) => l.includes("not a BIK stream")),
		lines.join(" | "),
	);

	// and decoding before a successful import is refused, not silently ignored
	const { lines: decodeLines, result: decoded } = captureLogs(() => player.decodeFrame());
	assert.equal(decoded, false);
	assert.ok(decodeLines.some((l) => l.includes("not a valid BIK stream")));
});

// --- 6. the bundle (Huffman) decoders --------------------------------------

test("read_block_types decodes the run fill and the Huffman/RLE forms", () => {
	// run form (BIKPlayer.cpp:949–953): t=3, flag 1, value 5 -> three 5s
	{
		const player = playerWithVideoInit();
		const b = player.c_bundle[Sources.BINK_SRC_BLOCK_TYPES];
		b.len = 4;
		b.cur_dec = 0;
		b.cur_ptr = 0;
		const bw = new BitWriter();
		bw.put(3, 4);
		bw.put(1, 1);
		bw.put(5, 4);
		player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
		assert.equal(player.read_block_types(b), 0);
		assert.equal(b.cur_dec, 3);
		assert.deepEqual([...b.data.subarray(0, 3)], [5, 5, 5]);
		player.stop();
	}

	// Huffman form with tree 0 (identity syms): type 7, then symbol 13 which is
	// an RLE run of 8 copies of the last value (bink_rlelens[1] = 8)
	{
		const player = playerWithVideoInit();
		const b = player.c_bundle[Sources.BINK_SRC_SUB_BLOCK_TYPES];
		b.len = 4;
		b.tree = identityTree();
		b.cur_dec = 0;
		b.cur_ptr = 0;
		const bw = new BitWriter();
		bw.put(2, 4); // t = 2
		bw.put(0, 1); // Huffman form
		bw.put(7, 4); // symbol 7
		bw.put(13, 4); // symbol 13 -> run of 8
		player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
		assert.equal(player.read_block_types(b), 0);
		assert.equal(b.cur_dec, 9);
		assert.deepEqual([...b.data.subarray(0, 9)], Array(9).fill(7));
		player.stop();
	}
});

test("read_runs decodes both the constant fill and the Huffman run list", () => {
	// fill form (BIKPlayer.cpp:897–903): t=4, flag 1, value 0xB -> four 0x0B runs
	{
		const player = playerWithVideoInit();
		const b = player.c_bundle[Sources.BINK_SRC_RUN];
		b.len = 4;
		b.cur_dec = 0;
		b.cur_ptr = 0;
		const bw = new BitWriter();
		bw.put(4, 4);
		bw.put(1, 1);
		bw.put(0xb, 4);
		player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
		assert.equal(player.read_runs(b), 0);
		assert.equal(b.cur_dec, 4);
		assert.deepEqual([...b.data.subarray(0, 4)], [0xb, 0xb, 0xb, 0xb]);
		player.stop();
	}

	// Huffman form: three run lengths straight from tree 0 (identity syms)
	{
		const player = playerWithVideoInit();
		const b = player.c_bundle[Sources.BINK_SRC_RUN];
		b.len = 4;
		b.tree = identityTree();
		b.cur_dec = 0;
		b.cur_ptr = 0;
		const bw = new BitWriter();
		bw.put(3, 4); // t = 3
		bw.put(0, 1); // Huffman form
		bw.put(1, 4);
		bw.put(7, 4);
		bw.put(0, 4);
		player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
		assert.equal(player.read_runs(b), 0);
		assert.deepEqual([...b.data.subarray(0, 3)], [1, 7, 0]);
		// get_value for the RUN bundle is a plain byte read
		b.cur_ptr = 0;
		assert.deepEqual(
			[
				player.get_value(Sources.BINK_SRC_RUN),
				player.get_value(Sources.BINK_SRC_RUN),
				player.get_value(Sources.BINK_SRC_RUN),
			],
			[1, 7, 0],
		);
		player.stop();
	}
});

test("read_dct_coeffs applies the intra quantizer to the DC value", () => {
	const player = playerWithVideoInit();
	const block = new Int16Array(64);
	block[0] = 10;

	// A 4-bit mask count of 0 ends the mode walk before any coefficient is read
	// (BIKPlayer.cpp:651–653 `bits = get_bits(4) - 1`), then a 4-bit quantizer
	// index selects bink_intra_quant[0], whose [0] entry is 0x10000 (binkdata.h):
	//   block[0] = (10 * 0x10000) >> 11 = 320
	const bw = new BitWriter();
	bw.put(0, 4); // no coefficient masks
	bw.put(0, 4); // quantizer table 0
	player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
	assert.equal(player.read_dct_coeffs(block, player.c_scantable.permutated, true), 0);
	assert.equal(block[0], 320);
	assert.equal(
		[...block].slice(1).every((v) => v === 0),
		true,
	);
	player.stop();
});

test("read_motion_values sign-extends, read_colors chases the high nibble, read_patterns packs nibbles", () => {
	{
		// motion: symbol 3 with a sign bit -> -3 as int8 (253), then +2
		const player = playerWithVideoInit();
		const b = player.c_bundle[Sources.BINK_SRC_X_OFF];
		b.len = 4;
		b.tree = identityTree();
		b.cur_dec = 0;
		b.cur_ptr = 0;
		const bw = new BitWriter();
		bw.put(2, 4);
		bw.put(0, 1);
		bw.put(3, 4);
		bw.put(1, 1); // negative
		bw.put(2, 4);
		bw.put(0, 1); // positive
		player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
		assert.equal(player.read_motion_values(b), 0);
		assert.deepEqual([...b.data.subarray(0, 2)], [253, 2]);
		// get_value sign-extends the int8 for the motion bundles (BIKPlayer.cpp:1069)
		b.cur_ptr = 0;
		assert.equal(player.get_value(Sources.BINK_SRC_X_OFF), -3);
		assert.equal(player.get_value(Sources.BINK_SRC_X_OFF), 2);
		player.stop();
	}

	{
		// colours: high nibble through c_col_high[lastval], low nibble through the
		// bundle tree; 0x12 then 0x23 (the high-nibble tree index chases itself)
		const player = playerWithVideoInit();
		const b = player.c_bundle[Sources.BINK_SRC_COLORS];
		b.len = 4;
		b.tree = identityTree();
		for (let i = 0; i < 16; i++) player.c_col_high[i] = identityTree();
		b.cur_dec = 0;
		b.cur_ptr = 0;
		const bw = new BitWriter();
		bw.put(2, 4); // t = 2
		bw.put(0, 1); // non-run
		bw.put(1, 4); // high = 1
		bw.put(2, 4); // low = 2
		bw.put(2, 4); // high = 2
		bw.put(3, 4); // low = 3
		player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
		assert.equal(player.read_colors(b), 0);
		assert.deepEqual([...b.data.subarray(0, 2)], [0x12, 0x23]);
		assert.equal(player.c_col_lastval, 2);
		player.stop();
	}

	{
		// patterns: low nibble first, then the high nibble (BIKPlayer.cpp:976–981);
		// no run flag in this reader.
		const player = playerWithVideoInit();
		const b = player.c_bundle[Sources.BINK_SRC_PATTERN];
		b.len = 4;
		b.tree = identityTree();
		b.cur_dec = 0;
		b.cur_ptr = 0;
		const bw = new BitWriter();
		bw.put(1, 4); // t = 1
		bw.put(10, 4); // first symbol -> low nibble
		bw.put(4, 4); // second symbol -> high nibble
		player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);
		assert.equal(player.read_patterns(b), 0);
		assert.equal(b.data[0], 0x4a);
		player.stop();
	}
});

test("read_dcs writes signed 16-bit DC deltas and get_value reads them back", () => {
	const player = playerWithVideoInit();
	const b = player.c_bundle[Sources.BINK_SRC_INTRA_DC];
	b.len = 4;
	b.cur_dec = 0;
	b.cur_ptr = 0;

	// len 3, first DC 100, then a 2-bit delta group: -3, then +1
	const bw = new BitWriter();
	bw.put(3, 4);
	bw.put(100, 11);
	bw.put(2, 4); // bsize
	bw.put(3, 2);
	bw.put(1, 1); // signed -> -3
	bw.put(1, 2);
	bw.put(0, 1); // +1
	player.v_gb.init_get_bits(bw.toBytes(), bw.bitCount);

	assert.equal(player.read_dcs(b, 11, 0), 0);
	assert.equal(b.cur_dec, 6);
	b.cur_ptr = 0;
	assert.deepEqual(
		[
			player.get_value(Sources.BINK_SRC_INTRA_DC),
			player.get_value(Sources.BINK_SRC_INTRA_DC),
			player.get_value(Sources.BINK_SRC_INTRA_DC),
		],
		[100, 97, 98],
	);

	// Running past the plane is a loud refusal, not a silent wrap: shrink the
	// inter-DC plane to two entries so the 15-entry decode below overruns it (the
	// real plane is 768 bytes, and upstream would write straight past its end).
	const small = playerWithVideoInit();
	const sb = small.c_bundle[Sources.BINK_SRC_INTER_DC];
	sb.len = 4;
	sb.data_end = 4;
	sb.cur_dec = 0;
	sb.cur_ptr = 0;
	const wide = new BitWriter();
	wide.put(15, 4); // 15 entries
	wide.put(0, 11);
	wide.put(0, 4); // no delta bits -> 15 stops of v = 0
	small.v_gb.init_get_bits(wide.toBytes(), wide.bitCount);
	const { lines, result } = captureLogs(() => small.read_dcs(sb, 11, 1));
	assert.equal(result, -1);
	assert.ok(lines.some((l) => l.includes("DC bundle overflow")));
	player.stop();
	small.stop();
});

// --- 7. the whole video path ------------------------------------------------

test("BIKPlayer decodes real synthetic frames, presents YV12 and frees everything", () => {
	const { bytes } = buildMovie();
	avMemReset();

	const presented = [];
	const buffer = {
		size: () => ({ w: 64, h: 48 }),
		copyPixels: (...args) => presented.push(args),
	};

	const player = new BIKPlayer({});
	assert.equal(player.import(new MemoryStream("synthetic.bik", bytes)), true);

	// A test spied on player state: the first frame is a motion copy of the zero
	// second plane, so the Y plane decodes to black.
	assert.equal(player.decodeFrame(buffer), true);
	assert.equal(presented.length, 1);
	const [region, y, yPitch, u, uPitch, v, vPitch] = presented[0];
	// CopyPixels(Region, Y, &linesize[0], U, &linesize[1], V, &linesize[2])
	// (BIKPlayer.cpp:1433–1437) centred by unsigned(bufsize - movie) >> 1
	assert.deepEqual([region.x, region.y, region.w, region.h], [16, 12, FIX_W, FIX_H]);
	// DecodeVideoFrame swaps c_pic/c_last *after* presenting (BIKPlayer.cpp:1439),
	// so the presented planes now live in c_last.
	assert.equal(y, player.c_last.data[0]);
	assert.equal(yPitch, FIX_W);
	assert.equal(u, player.c_last.data[1]);
	assert.equal(uPitch, (FIX_W + 1) >> 1);
	assert.equal(v, player.c_last.data[2]);
	assert.equal(vPitch, (FIX_W + 1) >> 1);
	assert.ok(player.c_last.data[0].every((p) => p === 0));

	// Second frame copies the previous one: paint it first, then prove the motion
	// path carried it into the new picture.
	player.c_last.data[0].fill(0x5a);
	assert.equal(player.decodeFrame(buffer), true);
	assert.equal(presented.length, 2);
	assert.ok(player.c_pic.data[0].every((p) => p === 0x5a));

	// end of the movie
	assert.equal(player.decodeFrame(buffer), false);
	assert.equal(presented.length, 2);

	// the decoder's allocations are bounded and all released (rules 21/22)
	const live = avMemStats();
	assert.ok(live.liveBytes > 0);
	player.stop();
	const freed = avMemStats();
	assert.equal(freed.liveCount, 0, `leaked ${freed.liveCount} buffers`);
	assert.equal(freed.liveBytes, 0);
	assert.equal(freed.totalAllocs, freed.totalFrees);
});

test("BIKPlayer presents nothing and says so once when the host has no video buffer", () => {
	const { bytes } = buildMovie();
	const player = new BIKPlayer({});
	assert.equal(player.import(new MemoryStream("synthetic.bik", bytes)), true);
	const { lines } = captureLogs(() => {
		assert.equal(player.decodeFrame(), true);
		assert.equal(player.decodeFrame(), true);
	});
	const sink = lines.filter((l) => l.includes("no movie video buffer"));
	assert.equal(sink.length, 1, `expected one sink log, got ${lines.join(" | ")}`);
	assert.equal(player.decodeFrame(), false);
	player.stop();
});

test("AVFrame allocates three planes with avutil's line sizes and releases them", () => {
	avMemReset();
	const frame = new AVFrame(FIX_W, FIX_H);
	assert.equal(frame.linesize[0], FIX_W);
	assert.equal(frame.linesize[1], FIX_W >> 1);
	assert.equal(frame.linesize[2], FIX_W >> 1);
	for (let plane = 0; plane < 3; plane++) {
		assert.equal(frame.data[plane].length, frame.linesize[plane] * FIX_H);
	}
	assert.equal(avMemStats().liveCount, 3);
	frame.release_buffer();
	assert.deepEqual(frame.data, [null, null, null]);
	assert.equal(avMemStats().liveCount, 0);

	// the audio interleave clamps to int16 and truncates toward zero (BIKPlayer.cpp:470–495)
	const dst = new Int16Array(4);
	const left = Float32Array.from([1.9, 40000]);
	const right = Float32Array.from([-2.9, -40000]);
	ff_float_to_int16_interleave_c(dst, 0, [left, right], 2, 2);
	assert.deepEqual([...dst], [1, -2, 32767, -32768]);

	// avLog2 guard for the fixture widths
	assert.equal(avLog2(511), 8);
	assert.equal(avLog2(512), 9);
	assert.equal(avLog2(1), 0);
	// the block type enum the fixtures rely on
	assert.equal(BlockTypes.SKIP_BLOCK, 0);
});
