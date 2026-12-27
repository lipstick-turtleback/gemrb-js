// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/BIKPlayer.cpp plugins/BIKPlayer/BIKPlayer.h
// Purpose: BIKPlayer implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 8, wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/BIKPlayer.h + BIKPlayer.cpp
// (wave 13, row S1-08).
//
// Stage: the complete video decoder — ReadHeader (BIKPlayer.cpp:88–185), Import
// (:188–202), DecodeFrame (:205–236), Stop (:238–245), video_init (:384–419),
// EndVideo (:432–438), av_set_pts_info (:76–86), the nine bundle readers
// (:811–1075), read_dct_coeffs/read_residue (:630–809), get_vlc2 (:858–888),
// the Bink IDCT and pixel copies (:1078–1224) and DecodeVideoFrame
// (:1226–1440) — plus the audio half of the file (:261–628) verbatim, which only
// runs when the host supplies an audio stream (see "Audio" below).
//
// Audio (upstream BIKPlayer.cpp:261–628): sound_init/decode are ported, but
// `sound_init` needs an audio backend (`core->GetAudioDrv()`); the port takes the
// engine's own driver, or `services.audioDriver`, and follows upstream's own "no stream"
// path when the host has none: `if (!audioStream) return 0` (BIKPlayer.cpp:293),
// with the skip logged once (rule 12). The decoder then never touches an audio
// frame, exactly as upstream. DecodeBlock/DecodeAudioFrame/QueueBuffer are kept
// so an audio-capable host gets the real Bink audio path (dct.js/rdft.js/fft.js).
//
// Naming: BIKPlayer's members keep the upstream names (c_pic, v_gb, s_frame_len,
// read_dcs, get_vlc2, …). The two overridden MoviePlayer entry points use the JS
// contract's names — `decodeFrame` (core/MoviePlayer.js) and `stop` — and
// `import` keeps Import's name while also accepting the engine importer's
// `{ name, bytes }` form (boot.js calls `importer.import({ name, bytes })`).
//
// Deviations (C construct -> JS construct):
//  1. Pointers into a frame plane (`uint8_t* dst`, `prev`, `uint8_t* b->cur_dec`)
//     become an array plus an integer OFFSET; every pixel helper takes the offset.
//     Where upstream walks a pointer, the port advances the offset.
//  2. `b->cur_dec == NULL` is the "bundle exhausted" sentinel
//     (BIKPlayer.cpp:864–880). A byte offset of 0 is a valid position, so the JS
//     bundle keeps `cur_dec = null` for that state and numbers otherwise.
//  3. DCTELEM (`short`) blocks are Int16Array(64) and the IDCT's `int tblock[64]`
//     is Int32Array(64). The C `(t3 * 0xB50) >> 11` stays in JS numbers: the
//     product is exact in a double for int16 inputs, and JS's `>>` applies
//     ToInt32, i.e. the same mod-2^32 wrap C's `int` arithmetic produces on x86
//     if a pathological coefficient block ever pushed a product past 2^31.
//  4. `AVFrame::data[plane]` is a Uint8Array of linesize[plane] * height and
//     `release_buffer` also nulls the pointers (upstream leaves them dangling for
//     get_buffer to overwrite); a double release is then harmless instead of UB.
//  5. Out-of-bounds pixel/bundle accesses are refused and logged instead of
//     corrupting the neighbouring heap (rules 12/21). Upstream reads and writes
//     outside its buffers when a stream is corrupt; the port sets `videoError`,
//     logs once per frame and makes DecodeVideoFrame return -1, which DecodeFrame
//     turns into "stop the movie" — the same loud refusal upstream reaches by
//     crashing.
//  6. `str->Read` returning fewer bytes than asked is a decode failure here
//     (logged). MemoryStream never partially reads, so this only fires on a
//     truncated file.
//  7. MoviePlayer's timer/video-buffer plumbing is the base class's (see
//     core/MoviePlayer.js); the movie buffer is passed to decodeFrame and, when
//     absent, taken from `services.movieBuffer` — up to the host.
//
// Not exercised without a real .bik file: the Huffman bundle contents of a real
// stream (this port pins the bundle readers with hand-built bit streams and the
// frame loop with a synthetic all-SKIP frame), the audio path end to end, and the
// RUN/SCALED/PATTERN block painters beyond their arithmetic (see the test file's
// comments). Everything is implemented, none of it is stubbed out.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import {
	GEM_CURRENT_POS,
	GEM_STREAM_START,
	StreamError,
} from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { getAudioDrv, getAudioSettings } from "../../core/Interface.js";
import { MoviePlayer, registerMoviePlayerResource } from "../../core/MoviePlayer.js";
import { BufferFormat } from "../../core/Video/Video.js";
import {
	bink_inter_quant,
	bink_intra_quant,
	bink_patterns,
	bink_scan,
	bink_tree_bits,
	bink_tree_lens,
} from "./binkdata.js";
import { Tree } from "./common.js";
import { ff_dct_calc, ff_dct_end, ff_dct_init } from "./dct.js";
import {
	DCTContext,
	ff_init_scantable,
	RDFTContext,
	RDFTransformType,
	ScanTable,
} from "./dsputil.js";
import { GetBitContext, INIT_VLC_LE, VLC } from "./GetBitContext.js";
import { av_free, av_freep, av_malloc } from "./mem.js";
import { AVRational, av_reduce } from "./rational.js";
import { ff_rdft_calc, ff_rdft_end, ff_rdft_init } from "./rdft.js";

/** BIK_SIGNATURE_LEN (BIKPlayer.h:27). */
export const BIK_SIGNATURE_LEN = 4;
/** BIK_SIGNATURE_DATA (BIKPlayer.h:28). */
export const BIK_SIGNATURE_DATA = "BIKi";
/** MAX_CHANNELS (BIKPlayer.h:30). */
export const MAX_CHANNELS = 2;
/** BINK_BLOCK_MAX_SIZE (BIKPlayer.h:31) — MAX_CHANNELS << 11 samples. */
export const BINK_BLOCK_MAX_SIZE = MAX_CHANNELS << 11;

/** BinkAudFlags (BIKPlayer.h:58–62). */
export const BinkAudFlags = Object.freeze({
	BINK_AUD_16BITS: 0x4000, ///< prefer 16-bit output
	BINK_AUD_STEREO: 0x2000,
	BINK_AUD_USEDCT: 0x1000,
});

/** Sources (BIKPlayer.h:67–79) — the nine data bundles of a Bink frame. */
export const Sources = Object.freeze({
	BINK_SRC_BLOCK_TYPES: 0, ///< 8x8 block types
	BINK_SRC_SUB_BLOCK_TYPES: 1, ///< 16x16 block types (a subset of 8x8 block types)
	BINK_SRC_COLORS: 2, ///< pixel values used for different block types
	BINK_SRC_PATTERN: 3, ///< 8-bit values for 2-colour pattern fill
	BINK_SRC_X_OFF: 4, ///< X components of motion value
	BINK_SRC_Y_OFF: 5, ///< Y components of motion value
	BINK_SRC_INTRA_DC: 6, ///< DC values for intrablocks with DCT
	BINK_SRC_INTER_DC: 7, ///< DC values for interblocks with DCT
	BINK_SRC_RUN: 8, ///< run lengths for special fill block
	BINK_NB_SRC: 9,
});

/** BlockTypes (BIKPlayer.h:84–95). */
export const BlockTypes = Object.freeze({
	SKIP_BLOCK: 0, ///< skipped block
	SCALED_BLOCK: 1, ///< block has size 16x16
	MOTION_BLOCK: 2, ///< block is copied from previous frame with some offset
	RUN_BLOCK: 3, ///< block is composed from runs of colours with custom scan order
	RESIDUE_BLOCK: 4, ///< motion block with some difference added
	INTRA_BLOCK: 5, ///< intra DCT block
	FILL_BLOCK: 6, ///< block is filled with single colour
	INTER_BLOCK: 7, ///< motion block with DCT applied to the difference
	PATTERN_BLOCK: 8, ///< block is filled with two colours following custom pattern
	RAW_BLOCK: 9, ///< uncoded 8x8 block
});

/** binkheader (BIKPlayer.h:145–163) — the BIK/BIKi container header. */
export class BinkHeader {
	constructor() {
		this.signature = new Uint8Array(BIK_SIGNATURE_LEN); // BIKPlayer.h:146 — char[4]
		this.filesize = 0; // BIKPlayer.h:147 — ieDword
		this.framecount = 0; // BIKPlayer.h:148
		this.maxframesize = 0; // BIKPlayer.h:149
		this.width = 0; // BIKPlayer.h:151
		this.height = 0; // BIKPlayer.h:152
		this.fps = 0; // BIKPlayer.h:153 — declared, never read by the player
		this.divider = 0; // BIKPlayer.h:154 — declared, never read
		this.videoflag = 0; // BIKPlayer.h:155 — declared, never read
		this.tracks = 0; // BIKPlayer.h:156 — BinkAudFlags of the (single) track
		this.unknown2 = 0; // BIKPlayer.h:158 — ieWord, skipped
		this.channels = 0; // BIKPlayer.h:159 — ieWord, derived in sound_init
		this.samplerate = 0; // BIKPlayer.h:160 — ieWord
		this.audioflag = 0; // BIKPlayer.h:161 — ieWord
		this.unknown4 = 0; // BIKPlayer.h:162 — skipped
	}
}

/** binkframe (BIKPlayer.h:165–169) — one entry of the frame index table. */
export class BinkFrame {
	constructor() {
		this.keyframe = 0; // BIKPlayer.h:166
		this.pos = 0; // BIKPlayer.h:167 — strpos_t
		this.size = 0; // BIKPlayer.h:168 — strpos_t
	}
}

/**
 * Bundle (BIKPlayer.h:171–178) — one decoded data plane of a Bink frame.
 * `cur_dec`/`cur_ptr`/`data_end` are OFFSETS here (deviation 1); `cur_dec` is
 * null when the bundle is exhausted (deviation 2).
 */
export class Bundle {
	constructor() {
		this.len = 0; // BIKPlayer.h:172 — length of the number of entries (in bits)
		this.tree = new Tree(); // BIKPlayer.h:173
		this.data = null; // BIKPlayer.h:174 — Uint8Array
		this.data_end = 0; // BIKPlayer.h:175 — exclusive end offset
		this.cur_dec = 0; // BIKPlayer.h:176 — next undecoded byte offset (or null)
		this.cur_ptr = 0; // BIKPlayer.h:177 — next unread byte offset
	}
}

/**
 * AVFrame (BIKPlayer.h:97–143) — three 8-bit planes and their line sizes.
 * `data[plane]` is a Uint8Array of linesize[plane] * height (deviation 4).
 */
export class AVFrame {
	/** @param {number} [width] @param {number} [height] */
	constructor(width = 0, height = 0) {
		this.data = [null, null, null]; // BIKPlayer.h:104 — uint8_t* data[3]
		this.linesize = [0, 0, 0]; // BIKPlayer.h:105 — int linesize[3]
		if (width && height) this.get_buffer(width, height);
	}

	/** ff_fill_linesize (BIKPlayer.h:119–125). */
	ff_fill_linesize(width) {
		const w2 = (width + (1 << 1) - 1) >> 1;
		this.linesize[0] = width;
		this.linesize[1] = w2;
		this.linesize[2] = w2;
	}

	/** release_buffer (BIKPlayer.h:127–132) — see deviation 4. */
	release_buffer() {
		for (let i = 0; i < 3; i++) {
			av_freep(this.data, i);
		}
	}

	/** get_buffer (BIKPlayer.h:134–142). */
	get_buffer(width, height) {
		this.release_buffer();

		this.ff_fill_linesize(width);
		for (let plane = 0; plane < 3; plane++) {
			this.data[plane] = av_malloc(this.linesize[plane] * height);
			if (!this.data[plane]) {
				Log(
					LogLevel.ERROR,
					"BIKPlayer",
					`AVFrame::get_buffer: plane ${plane} (${this.linesize[plane]}x${height}) not allocated`,
				);
				return;
			}
		}
	}
}

/** rle_length_tab (BIKPlayer.cpp:439–441) — run lengths for the RLE block fills. */
const rle_length_tab = new Uint8Array([2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 32, 64]);

/** bink_rlelens (BIKPlayer.cpp:940) — block-type run lengths. */
const bink_rlelens = new Uint8Array([4, 8, 12, 32]);

/** ff_log2_tab (BIKPlayer.cpp:443–452). */
export const ff_log2_tab = new Uint8Array(256);
for (let i = 1; i < 256; i++) ff_log2_tab[i] = Math.floor(Math.log2(i));

/**
 * av_log2 (BIKPlayer.cpp:454–468) — position of the highest set bit.
 * @param {number} v unsigned 32-bit input
 * @returns {number}
 */
export function avLog2(v) {
	let n = 0;
	let x = v;
	if (x & 0xffff0000) {
		x >>= 16;
		n += 16;
	}
	if (x & 0xff00) {
		x >>= 8;
		n += 8;
	}
	return n + ff_log2_tab[x & 0xff];
}

/** float_to_int16_one (BIKPlayer.cpp:470–479) — clamp, then truncate toward zero. */
function float_to_int16_one(src, off) {
	const f = src[off];
	if (f > 32767.0) return 32767;
	if (f < -32768.0) return -32768;
	return Math.trunc(f) | 0;
}

/**
 * ff_float_to_int16_interleave_c (BIKPlayer.cpp:481–495) — interleave the
 * per-channel float coeff buffers into signed 16-bit samples.
 */
export function ff_float_to_int16_interleave_c(dst, dstOff, src, len, channels) {
	if (channels === 2) {
		for (let i = 0; i < len; i++) {
			dst[dstOff + 2 * i] = float_to_int16_one(src[0], i);
			dst[dstOff + 2 * i + 1] = float_to_int16_one(src[1], i);
		}
		return;
	}
	// one channel
	for (let i = 0; i < len; i++) dst[dstOff + i] = float_to_int16_one(src[0], i);
}

// --- pixel copies (BIKPlayer.cpp:1078–1136) -----------------------------------
//
// Every helper takes the plane as a Uint8Array plus a byte offset instead of a
// `uint8_t*` (deviation 1). Writes go through the typed array, so the C
// `pixels[i] += block[j]` uint8 wrap is JS's own ToUint8 store.

/** get_pixels (BIKPlayer.cpp:1078–1093). */
function get_pixels(block, pixels, off, line_size) {
	for (let i = 0; i < 8; i++) {
		const row = off + i * line_size;
		for (let j = 0; j < 8; j++) block[8 * i + j] = pixels[row + j];
	}
}

/** put_pixels_nonclamped (BIKPlayer.cpp:1095–1110). */
function put_pixels_nonclamped(block, pixels, off, line_size) {
	for (let i = 0; i < 8; i++) {
		const row = off + i * line_size;
		for (let j = 0; j < 8; j++) pixels[row + j] = block[8 * i + j];
	}
}

/** add_pixels_nonclamped (BIKPlayer.cpp:1112–1127). */
function add_pixels_nonclamped(block, pixels, off, line_size) {
	for (let i = 0; i < 8; i++) {
		const row = off + i * line_size;
		for (let j = 0; j < 8; j++) pixels[row + j] = pixels[row + j] + block[8 * i + j];
	}
}

/** copy_block (BIKPlayer.cpp:1129–1133). */
function copy_block(block, src, srcOff, dst, dstOff, stride) {
	get_pixels(block, src, srcOff, stride);
	put_pixels_nonclamped(block, dst, dstOff, stride);
}

/** clear_block (BIKPlayer.cpp:1135). */
function clear_block(block) {
	block.fill(0);
}

/** PUT2x2 (BIKPlayer.cpp:1072–1076) — the 16x16 (scaled) block pixel quad. */
function put2x2(pixels, off, stride, x, y, pix) {
	const base = off + x * 2 + y * 2 * stride;
	pixels[base] = pix;
	pixels[base + 1] = pix;
	pixels[base + stride] = pix;
	pixels[base + 1 + stride] = pix;
}

/**
 * bink_idct (BIKPlayer.cpp:1138–1212) — the Bink integer inverse DCT, replacing
 * the j_rev_dct module. `block` is the Int16Array of 64 coefficients (deviation 3).
 * @param {Int16Array} block
 */
export function binkIdct(block) {
	const tblock = new Int32Array(64);
	let t0, t1, t2, t3, t4, t5, t6, t7, t8, t9, tA, tB, tC;

	// columns
	for (let i = 0; i < 8; i++) {
		t0 = block[i + 0] + block[i + 32];
		t1 = block[i + 0] - block[i + 32];
		t2 = block[i + 16] + block[i + 48];
		t3 = block[i + 16] - block[i + 48];
		t3 = ((t3 * 0xb50) >> 11) - t2;

		t4 = t0 - t2;
		t5 = t0 + t2;
		t6 = t1 + t3;
		t7 = t1 - t3;

		t0 = block[i + 40] + block[i + 24];
		t1 = block[i + 40] - block[i + 24];
		t2 = block[i + 8] + block[i + 56];
		t3 = block[i + 8] - block[i + 56];

		t8 = t2 + t0;
		t9 = t3 + t1;
		t9 = (0xec8 * t9) >> 11;
		tA = ((-0x14e8 * t1) >> 11) + t9 - t8;
		tB = t2 - t0;
		tB = ((0xb50 * tB) >> 11) - tA;
		tC = ((0x8a9 * t3) >> 11) + tB - t9;

		tblock[i + 0] = t5 + t8;
		tblock[i + 56] = t5 - t8;
		tblock[i + 8] = t6 + tA;
		tblock[i + 48] = t6 - tA;
		tblock[i + 16] = t7 + tB;
		tblock[i + 40] = t7 - tB;
		tblock[i + 32] = t4 + tC;
		tblock[i + 24] = t4 - tC;
	}

	// rows
	for (let i = 0; i < 64; i += 8) {
		t0 = tblock[i + 0] + tblock[i + 4];
		t1 = tblock[i + 0] - tblock[i + 4];
		t2 = tblock[i + 2] + tblock[i + 6];
		t3 = tblock[i + 2] - tblock[i + 6];
		t3 = ((t3 * 0xb50) >> 11) - t2;

		t4 = t0 - t2;
		t5 = t0 + t2;
		t6 = t1 + t3;
		t7 = t1 - t3;

		t0 = tblock[i + 5] + tblock[i + 3];
		t1 = tblock[i + 5] - tblock[i + 3];
		t2 = tblock[i + 1] + tblock[i + 7];
		t3 = tblock[i + 1] - tblock[i + 7];

		t8 = t2 + t0;
		t9 = t3 + t1;
		t9 = (0xec8 * t9) >> 11;
		tA = ((-0x14e8 * t1) >> 11) + t9 - t8;
		tB = t2 - t0;
		tB = ((0xb50 * tB) >> 11) - tA;
		tC = ((0x8a9 * t3) >> 11) + tB - t9;

		block[i + 0] = (t5 + t8 + 0x7f) >> 8;
		block[i + 7] = (t5 - t8 + 0x7f) >> 8;
		block[i + 1] = (t6 + tA + 0x7f) >> 8;
		block[i + 6] = (t6 - tA + 0x7f) >> 8;
		block[i + 2] = (t7 + tB + 0x7f) >> 8;
		block[i + 5] = (t7 - tB + 0x7f) >> 8;
		block[i + 4] = (t4 + tC + 0x7f) >> 8;
		block[i + 3] = (t4 - tC + 0x7f) >> 8;
	}
}

/** idct_put (BIKPlayer.cpp:1214–1218). */
function idct_put(dest, destOff, line_size, block) {
	binkIdct(block);
	put_pixels_nonclamped(block, dest, destOff, line_size);
}

/** idct_add (BIKPlayer.cpp:1220–1224). */
function idct_add(dest, destOff, line_size, block) {
	binkIdct(block);
	add_pixels_nonclamped(block, dest, destOff, line_size);
}

/**
 * BIKPlayer (BIKPlayer.h:180–275) — the Bink video player plugin.
 * Extends the engine's MoviePlayer contract (core/MoviePlayer.js).
 *
 * Like upstream, the class declares no static ID of its own: `PLUGIN_RESOURCE
 * (BIKPlayer, "mve")` (BIKPlayer.cpp:1467) resolves `BIKPlayer::ID` through
 * inheritance to `MoviePlayer::ID`, and static inheritance does the same here, so
 * `BIKPlayer.ID` is the MoviePlayer resource type. `import(stream)` is the opener
 * the plugin factory calls (`new Res; Open(str) ? holder : nullptr`,
 * plugindef.h:108–118).
 */
export class BIKPlayer extends MoviePlayer {
	/** @param {object} [services] engine services (audio seam, clock, movie buffer) */
	constructor(services = {}) {
		super(services);
		this.movieFormat = BufferFormat.YV12; // BIKPlayer.cpp:68

		this.str = null; // MoviePlayer::str — the container stream (Import fills it)
		this.validVideo = false; // BIKPlayer.h:182
		this.header = new BinkHeader(); // BIKPlayer.h:183
		this.frames = []; // BIKPlayer.h:184 — std::vector<binkframe>
		this.inbuff = null; // BIKPlayer.h:185 — ieByte*

		// audio context (BIKPlayer.h:187–198)
		this.s_frame_len = 0;
		this.s_channels = 0;
		this.s_overlap_len = 0;
		this.s_block_size = 0;
		this.s_bands = null; // unsigned int* -> Uint32Array
		this.s_root = 0;
		this.s_num_bands = 0;
		this.s_first = 0;
		this.s_audio = false;
		this.audioStream = null; // Holder<SoundStreamSourceHandle> -> host seam object
		this.audioStreamFormat = { bits: 0, channels: 0, sampleRate: 0 };
		this.s_coeffs = new Float32Array(BINK_BLOCK_MAX_SIZE); // BIKPlayer.h:201
		this.s_previous = new Int16Array(BINK_BLOCK_MAX_SIZE / 16); // BIKPlayer.h:202
		this.s_coeffs_ptr = [null, null]; // BIKPlayer.h:205 — float*[MAX_CHANNELS]

		// union { RDFTContext rdft; DCTContext dct; } s_trans (BIKPlayer.h:207–210):
		// a JS object holding whichever the header selects.
		this.s_trans = { rdft: null, dct: null };
		this.s_gb = new GetBitContext(); // BIKPlayer.h:211

		// video context (BIKPlayer.h:213–215)
		this.v_timebase = new AVRational(0, 0);
		this.video_rendered_frame = false;

		// bink specific (BIKPlayer.h:217–230)
		this.c_scantable = new ScanTable();
		this.c_bundle = Array.from({ length: Sources.BINK_NB_SRC }, () => new Bundle());
		this.c_col_high = Array.from({ length: 16 }, () => new Tree());
		this.c_col_lastval = 0;
		this.bink_trees = Array.from({ length: 16 }, () => new VLC());
		// int16_t table[16 * 128][2] (BIKPlayer.h:225) — 128 rows per tree, 2 shorts
		this.table = new Int16Array(16 * 128 * 2);
		this.v_gb = new GetBitContext();

		this.c_frames = [null, null]; // BIKPlayer.h:228
		this.c_pic = null; // BIKPlayer.h:229
		this.c_last = null; // BIKPlayer.h:230

		// port additions: one-shot log flags for the loud-refusal paths
		this.videoError = false;
		this.noAudioSeamLogged = false;
		this.noVideoSinkLogged = false;
	}

	/**
	 * av_set_pts_info (BIKPlayer.cpp:76–86) — reduce the timebase and reject a
	 * degenerate result.
	 * @param {AVRational} timeBase
	 * @param {number} ptsNum
	 * @param {number} ptsDen
	 */
	av_set_pts_info(timeBase, ptsNum, ptsDen) {
		const r = av_reduce(ptsNum, ptsDen, 0x7fffffff); // INT_MAX
		timeBase.num = r.num;
		timeBase.den = r.den;
		if (!timeBase.num || !timeBase.den) {
			timeBase.num = 0;
			timeBase.den = 0;
		}
	}

	/**
	 * ReadHeader (BIKPlayer.cpp:88–185) — the BIKi container header and the frame
	 * index table.
	 * @returns {number} 0 on success, -1/-2 on failure
	 */
	ReadHeader() {
		const str = this.str;
		if (!str) {
			Log(LogLevel.ERROR, "BIKPlayer", "ReadHeader: no stream (Import first)");
			return -1;
		}
		let bad = false;
		/** ReadDword with a loud short-read flag. */
		const dw = (what) => {
			const v = str.readDword();
			if (v === StreamError) {
				Log(LogLevel.ERROR, "BIKPlayer", `ReadHeader: short read of ${what}`);
				bad = true;
				return 0;
			}
			return v;
		};
		/** ReadWord with the same flag. */
		const w = (what) => {
			const v = str.readWord();
			if (v === StreamError) {
				Log(LogLevel.ERROR, "BIKPlayer", `ReadHeader: short read of ${what}`);
				bad = true;
				return 0;
			}
			return v;
		};

		str.seek(0, GEM_STREAM_START);
		const sig = str.read(BIK_SIGNATURE_LEN);
		if (sig === StreamError) {
			Log(LogLevel.ERROR, "BIKPlayer", "ReadHeader: cannot read the signature");
			return -1;
		}
		this.header.signature.set(sig.subarray(0, BIK_SIGNATURE_LEN));

		this.header.filesize = dw("filesize") + 8; // BIKPlayer.cpp:91 `filesize += 8`
		this.header.framecount = dw("framecount");

		if (this.header.framecount > 1000000) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`ReadHeader: framecount ${this.header.framecount} exceeds the 1000000 limit`,
			);
			return -1;
		}

		this.header.maxframesize = dw("maxframesize");
		if (this.header.maxframesize > this.header.filesize) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`ReadHeader: maxframesize ${this.header.maxframesize} > filesize ${this.header.filesize}`,
			);
			return -1;
		}

		str.seek(4, GEM_CURRENT_POS);

		this.header.width = dw("width");
		this.header.height = dw("height");

		const fps_num = dw("fps_num");
		const fps_den = dw("fps_den");
		if (bad) return -1;

		if (fps_num === 0 || fps_den === 0) {
			// av_log(s, AV_LOG_ERROR, "invalid header: invalid fps (%d/%d)\n", ...)
			Log(LogLevel.ERROR, "BIKPlayer", `ReadHeader: invalid fps (${fps_num}/${fps_den})`);
			return -1;
		}
		// also sets pts_wrap_bits to 64
		this.av_set_pts_info(this.v_timebase, fps_den, fps_num);

		str.seek(4, GEM_CURRENT_POS);
		this.header.tracks = dw("tracks");
		if (bad) return -1;

		// we handle only single tracks, is this a problem with multi language iwd2?
		if (this.header.tracks > 1) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`ReadHeader: ${this.header.tracks} audio tracks unsupported`,
			);
			return -1;
		}

		if (this.header.tracks) {
			str.seek(4 * this.header.tracks, GEM_CURRENT_POS);
			// make sure we use one track, if more needed, rewrite this part
			this.header.samplerate = w("samplerate");
			this.header.audioflag = w("audioflag");
			if (bad) return -1;
			str.seek(4 * this.header.tracks, GEM_CURRENT_POS);
		}

		/* build frame index table */
		let pos = dw("first frame offset");
		let keyframe = pos & 1;
		pos &= ~1;
		if (bad) return -1;

		this.frames.length = 0;
		// framecount <= 1000000 (checked above) and every next_pos must be > pos,
		// so the table is strictly increasing and this loop is bounded.
		for (let i = 0; i < this.header.framecount; i++) {
			let next_pos;
			if (i === this.header.framecount - 1) {
				next_pos = this.header.filesize;
			} else {
				next_pos = dw(`frame ${i} offset`);
				if (bad) return -1;
			}
			if (next_pos <= pos) {
				Log(LogLevel.ERROR, "BIKPlayer", `ReadHeader: invalid frame index table at frame ${i}`);
				return -1;
			}
			const frame = new BinkFrame();

			// the order of instructions is important here!
			frame.pos = pos;
			frame.keyframe = keyframe;
			pos = next_pos & ~1;
			keyframe = next_pos & 1;
			frame.size = pos - frame.pos;
			// sanity hack, we might as well just go belly up and refuse playing
			if (frame.size > this.header.maxframesize) {
				frame.size = this.header.maxframesize;
			}

			this.frames.push(frame);
		}

		this.inbuff = av_malloc(this.header.maxframesize);
		if (!this.inbuff) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`ReadHeader: cannot allocate the ${this.header.maxframesize}-byte frame buffer`,
			);
			return -2;
		}

		str.seek(4, GEM_CURRENT_POS);

		return 0;
	}

	/**
	 * Import (BIKPlayer.cpp:188–202). Accepts a DataStream (upstream's signature)
	 * or the engine importer's `{ name, bytes }` shape.
	 * @param {object} stream
	 * @returns {boolean}
	 */
	import(stream) {
		let str = stream;
		if (stream && typeof stream.read !== "function") {
			if (!(stream.bytes instanceof Uint8Array)) {
				Log(
					LogLevel.ERROR,
					"BIKPlayer",
					"Import: object is neither a DataStream nor { name, bytes }",
				);
				return false;
			}
			str = new MemoryStream(stream.name ?? "", stream.bytes);
		}
		if (!str) {
			Log(LogLevel.ERROR, "BIKPlayer", "Import: no stream");
			return false;
		}
		this.str = str;

		const sig = str.read(BIK_SIGNATURE_LEN);
		if (sig === StreamError || sig.length < BIK_SIGNATURE_LEN) {
			Log(LogLevel.ERROR, "BIKPlayer", "Import: cannot read the 4-byte signature");
			return false;
		}
		this.header.signature.set(sig.subarray(0, BIK_SIGNATURE_LEN));

		let signatureMatches = true;
		for (let i = 0; i < BIK_SIGNATURE_LEN; i++) {
			if (this.header.signature[i] !== BIK_SIGNATURE_DATA.charCodeAt(i)) signatureMatches = false;
		}

		if (signatureMatches) {
			this.validVideo = this.ReadHeader() === 0;
			if (this.validVideo) {
				this.movieSize.w = this.header.width; // BIKPlayer.cpp:194
				this.movieSize.h = this.header.height;
				this.framePos = 0;
				this.sound_init();
				return this.video_init() === 0;
			}
			return false;
		}

		const text = String.fromCharCode(...this.header.signature);
		Log(
			LogLevel.ERROR,
			"BIKPlayer",
			`Import: not a BIK stream (signature "${text}" != "${BIK_SIGNATURE_DATA}")`,
		);
		return false;
	}

	/**
	 * DecodeFrame (BIKPlayer.cpp:205–236) — decode the next frame into `buf`.
	 * Renamed to the MoviePlayer contract's `decodeFrame`.
	 * @param {object|null} [buf] the YV12 target (services.movieBuffer if omitted)
	 * @returns {boolean} false on end-of-movie or a decode failure
	 */
	decodeFrame(buf = null) {
		if (!this.validVideo) {
			Log(LogLevel.WARNING, "BIKPlayer", "decodeFrame: not a valid BIK stream");
			return false;
		}

		if (this.lastTime > 0) {
			// quick hack, we should rather use the rational time base as ffmpeg
			const den = this.v_timebase.den;
			const frameWait = den > 0 ? Math.trunc((this.v_timebase.num * 1000000) / den) : 0;
			if (frameWait > 0) {
				this.timerWait(frameWait);
			} else {
				// A zero frame wait would spin MoviePlayer::timer_wait forever.
				Log(
					LogLevel.ERROR,
					"BIKPlayer",
					`decodeFrame: unusable timebase ${this.v_timebase.num}/${den}; not waiting`,
				);
			}
		}
		if (this.framePos >= this.header.framecount) {
			return false;
		}
		const frame = this.frames[this.framePos++];
		this.str.seek(frame.pos, GEM_STREAM_START);
		const audframesize = this.str.readDword();
		if (audframesize === StreamError) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`decodeFrame: frame at ${frame.pos} has no audio-size field`,
			);
			return false;
		}
		if (frame.size < 4) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`decodeFrame: frame size ${frame.size} is below the 4-byte header`,
			);
			return false;
		}
		const want = frame.size - 4;
		const bytes = this.str.read(want);
		if (bytes === StreamError || bytes.length !== want) {
			const got = bytes === StreamError ? 0 : bytes.length;
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`decodeFrame: short frame read (${got}/${want} bytes at ${frame.pos})`,
			);
			return false;
		}
		this.inbuff.set(bytes, 0);
		// frame.size = str->Read(inbuff, frame.size - 4) (BIKPlayer.cpp:221)
		const frameSize = bytes.length;

		if (this.audioStream && this.DecodeAudioFrame(this.inbuff, audframesize)) {
			// buggy frame, we stop immediately
			// return false;   (upstream ignores an audio failure on purpose)
		}
		if (audframesize > frameSize) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`decodeFrame: audio block (${audframesize}) larger than the frame (${frameSize})`,
			);
			return false;
		}
		const video = this.inbuff.subarray(audframesize, frameSize);
		if (this.DecodeVideoFrame(video, frameSize - audframesize, this.resolveVideoBuffer(buf))) {
			// buggy frame, we stop immediately
			return false;
		}
		if (this.lastTime === 0) {
			this.timerStart();
		}

		return true;
	}

	/**
	 * Resolve the YV12 target: the argument, else a host-provided
	 * `services.movieBuffer` (port addition, deviation 7). A missing sink is not a
	 * decode failure — the frame is still decoded (the host may read
	 * `c_pic.data`) — but it is logged once.
	 * @param {object|null} buf
	 * @returns {object|null}
	 */
	resolveVideoBuffer(buf) {
		if (buf) return buf;
		const fallback = this.services.movieBuffer;
		if (fallback) return fallback;
		if (!this.noVideoSinkLogged) {
			this.noVideoSinkLogged = true;
			Log(
				LogLevel.MESSAGE,
				"BIKPlayer",
				"no movie video buffer: frames are decoded but not presented (video seam)",
			);
		}
		return null;
	}

	/** Stop (BIKPlayer.cpp:238–245) — the MoviePlayer contract's `stop`. */
	stop() {
		if (this.audioStream) this.EndAudio();
		this.EndVideo();
		av_freep(this, "inbuff");
		// The AVFrame destructors (BIKPlayer.h:97–143) run here: JS classes have
		// no destructor, so the plane buffers are released explicitly.
		for (const frame of this.c_frames) frame?.release_buffer();

		super.stop();
	}

	/**
	 * fileRead (BIKPlayer.cpp:248–252) — positioned read helper.
	 * @param {number} pos
	 * @param {number} count
	 * @returns {Uint8Array|number}
	 */
	fileRead(pos, count) {
		this.str.seek(pos, GEM_STREAM_START);
		return this.str.read(count);
	}

	/** FreeAudioStream (BIKPlayer.cpp:254–259). */
	FreeAudioStream() {
		this.audioStream?.stop();
	}

	/**
	 * QueueBuffer (BIKPlayer.cpp:261–274) — hand decoded PCM to the audio stream.
	 * @param {number} bits
	 * @param {number} channels
	 * @param {Int16Array} memory
	 * @param {number} size bytes
	 * @param {number} samplerate
	 */
	QueueBuffer(bits, channels, memory, size, samplerate) {
		if (!this.audioStream) return;
		this.audioStreamFormat.bits = bits;
		this.audioStreamFormat.channels = channels;
		this.audioStreamFormat.sampleRate = samplerate;

		const fed = this.audioStream.feed(this.audioStreamFormat, memory, size);
		if (!fed) {
			Log(LogLevel.WARNING, "BIKPlayer", "Audio backend can't keep up.");
		}
	}

	/**
	 * sound_init (BIKPlayer.cpp:282–365) — Bink audio setup. Returns 0 when the
	 * host has no audio stream, which is upstream's own null-stream path
	 * (BIKPlayer.cpp:293) and the reason the port's audio half stays dormant.
	 * @returns {number} 0 on success/nothing to do, negative on failure
	 */
	sound_init() {
		let sample_rate = this.header.samplerate;
		let frame_len_bits;
		let ret;

		if (!this.audioStream) {
			// BIKPlayer.cpp:290 — core->GetAudioDrv()->CreateStreamable(ConfigPresetMovie()), as in MVEPlayer (BIKSOUND-1)
			const audioDriver = this.services.audioDriver ?? getAudioDrv();
			this.audioStream =
				audioDriver?.createStreamable?.(getAudioSettings()?.configPresetMovie?.()) ?? null;
			if (!this.audioStream) {
				if (!this.noAudioSeamLogged) {
					this.noAudioSeamLogged = true;
					Log(
						LogLevel.MESSAGE,
						"BIKPlayer",
						"no audio stream seam: Bink audio is skipped (video only)",
					);
				}
				return 0;
			}
		} else {
			return 0;
		}

		if (this.header.audioflag & BinkAudFlags.BINK_AUD_STEREO) {
			this.header.channels = 2;
		}

		/* determine frame length */
		if (sample_rate < 22050) {
			frame_len_bits = 9;
		} else if (sample_rate < 44100) {
			frame_len_bits = 10;
		} else {
			frame_len_bits = 11;
		}
		// audio frame length
		this.s_frame_len = 1 << frame_len_bits;

		if (this.header.channels > MAX_CHANNELS) {
			Log(LogLevel.ERROR, "BIKPlayer", `sound_init: too many channels: ${this.header.channels}`);
			return -1;
		}
		if (this.header.channels < 1) {
			// Upstream divides by header.channels below (BIKPlayer.cpp:334–343); with
			// a 0-channel track that is a division by zero. Refuse loudly instead.
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				"sound_init: header declares no audio channels; cannot size the bands",
			);
			return -1;
		}

		if (this.header.audioflag & BinkAudFlags.BINK_AUD_USEDCT) {
			this.s_channels = this.header.channels;
		} else {
			// audio is already interleaved for the RDFT format variant
			sample_rate *= this.header.channels;
			this.s_frame_len *= this.header.channels;
			this.s_channels = 1;
			if (this.header.channels === 2) frame_len_bits++;
		}

		this.s_overlap_len = this.s_frame_len / 16;
		this.s_block_size = (this.s_frame_len - this.s_overlap_len) * this.s_channels;
		const sample_rate_half = (sample_rate + 1) / 2;
		// (float) (2.0 / sqrt((float) s_frame_len)) (BIKPlayer.cpp:346)
		this.s_root = Math.fround(2.0 / Math.sqrt(this.s_frame_len));

		/* calculate number of bands */
		for (this.s_num_bands = 1; this.s_num_bands < 25; this.s_num_bands++) {
			if (sample_rate_half <= ff_wma_critical_freqs[this.s_num_bands - 1]) {
				break;
			}
		}

		this.s_bands = av_malloc(this.s_num_bands + 1, Uint32Array);
		if (!this.s_bands) {
			Log(LogLevel.ERROR, "BIKPlayer", `sound_init: cannot allocate ${this.s_num_bands + 1} bands`);
			return -2;
		}

		/* populate bands data */
		this.s_bands[0] = 1;
		for (let i = 1; i < this.s_num_bands; i++) {
			this.s_bands[i] = Math.trunc(
				(ff_wma_critical_freqs[i - 1] * (this.s_frame_len / 2)) / sample_rate_half,
			);
		}
		this.s_bands[this.s_num_bands] = this.s_frame_len / 2;

		this.s_first = 1;

		for (let i = 0; i < this.s_channels; i++) {
			// s_coeffs_ptr[i] = s_coeffs + i * s_frame_len (BIKPlayer.cpp:358)
			this.s_coeffs_ptr[i] = this.s_coeffs.subarray(i * this.s_frame_len);
		}

		if (this.header.audioflag & BinkAudFlags.BINK_AUD_USEDCT) {
			this.s_trans.dct = new DCTContext();
			ret = ff_dct_init(this.s_trans.dct, frame_len_bits, 1);
		} else {
			this.s_trans.rdft = new RDFTContext();
			ret = ff_rdft_init(this.s_trans.rdft, frame_len_bits, RDFTransformType.IRIDFT);
		}

		if (ret < 0) {
			Log(LogLevel.ERROR, "BIKPlayer", "sound_init: transform init failed");
		}
		return ret;
	}

	/**
	 * ff_init_scantable (BIKPlayer.cpp:367–382) — upstream duplicates dsputil's
	 * function as a member; the port delegates so there is one implementation.
	 * @param {ScanTable} st
	 * @param {Uint8Array} srcScantable
	 */
	ff_init_scantable(st, srcScantable) {
		ff_init_scantable(st, srcScantable);
	}

	/**
	 * video_init (BIKPlayer.cpp:384–419) — Huffman tables, frame planes, scan
	 * table and the nine bundle buffers.
	 * @returns {number} 0 on success, 1 on allocation failure
	 */
	video_init() {
		if (!this.bink_trees[15].table) {
			for (let i = 0; i < 16; i++) {
				const maxbits = bink_tree_lens[i][15];
				const tree = this.bink_trees[i];
				// bink_trees[i].table = table + i * 128 (BIKPlayer.cpp:389)
				tree.table = this.table.subarray(i * 128 * 2, (i + 1) * 128 * 2);
				tree.table_allocated = 1 << maxbits;
				const ok = tree.init_vlc(
					maxbits,
					16,
					bink_tree_lens[i],
					1,
					1,
					bink_tree_bits[i],
					1,
					1,
					INIT_VLC_LE,
				);
				if (ok !== 0) {
					Log(LogLevel.ERROR, "BIKPlayer", `video_init: VLC table ${i} failed to build`);
					return 1;
				}
			}
		}

		this.c_frames[0] = new AVFrame();
		this.c_frames[1] = new AVFrame();
		this.c_pic = this.c_frames[0];
		this.c_last = this.c_frames[1];

		this.c_pic.get_buffer(this.header.width, this.header.height);
		this.c_last.get_buffer(this.header.width, this.header.height);
		if (this.c_pic.data[0] === null || this.c_last.data[0] === null) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`video_init: cannot allocate ${this.header.width}x${this.header.height} frames`,
			);
			return 1;
		}

		this.ff_init_scantable(this.c_scantable, bink_scan);

		const bw = (this.header.width + 7) >> 3;
		const bh = (this.header.height + 7) >> 3;
		const blocks = bw * bh;

		for (const bundle of this.c_bundle) {
			bundle.data = av_malloc(blocks * 64);
			// not enough memory
			if (!bundle.data) {
				Log(LogLevel.ERROR, "BIKPlayer", `video_init: cannot allocate ${blocks * 64} bundle bytes`);
				return 1;
			}
			bundle.data_end = blocks * 64;
		}

		return 0;
	}

	/** EndAudio (BIKPlayer.cpp:421–430). */
	EndAudio() {
		this.FreeAudioStream();
		av_freep(this, "s_bands");
		if (this.header.audioflag & BinkAudFlags.BINK_AUD_USEDCT) {
			if (this.s_trans.dct) ff_dct_end(this.s_trans.dct);
			this.s_trans.dct = null;
		} else {
			if (this.s_trans.rdft) ff_rdft_end(this.s_trans.rdft);
			this.s_trans.rdft = null;
		}
		return 0;
	}

	/** EndVideo (BIKPlayer.cpp:432–438). */
	EndVideo() {
		for (const bundle of this.c_bundle) {
			av_freep(bundle, "data");
		}
		return 0;
	}

	/**
	 * DecodeBlock (BIKPlayer.cpp:500–585) — decode one Bink audio block into
	 * `out` starting at sample `outOff`.
	 * @param {Int16Array} out
	 * @param {number} outOff
	 */
	DecodeBlock(out, outOff) {
		const quant = new Float32Array(25); // BIKPlayer.cpp:503 `float quant[25]`

		if (this.header.audioflag & BinkAudFlags.BINK_AUD_USEDCT) {
			this.s_gb.skip_bits(2);
		}

		for (let ch = 0; ch < this.s_channels; ch++) {
			const coeffs = this.s_coeffs_ptr[ch];
			let q = 0.0;
			coeffs[0] = this.s_gb.get_float() * this.s_root;
			coeffs[1] = this.s_gb.get_float() * this.s_root;

			for (let i = 0; i < this.s_num_bands; i++) {
				const value = this.s_gb.get_bits(8);
				// (float) pow(10.0, min(value, 95) * 0.066399999) * s_root
				// (BIKPlayer.cpp:512): the cast rounds the pow before the multiply.
				quant[i] = Math.fround(10 ** (Math.min(value, 95) * 0.066399999)) * this.s_root;
			}

			// find band (k)
			let k = 0;
			for (; k < this.s_num_bands && this.s_bands[k] * 2 < 2; k++) {
				q = quant[k];
			}

			// parse coefficients
			let i = 2;
			// `j` is at least i + 8 on every pass, so i strictly increases: bounded.
			while (i < this.s_frame_len) {
				let j;
				if (this.s_gb.get_bits(1)) {
					j = i + rle_length_tab[this.s_gb.get_bits(4)] * 8;
				} else {
					j = i + 8;
				}

				if (j > this.s_frame_len) j = this.s_frame_len;

				const width = this.s_gb.get_bits(4);
				if (width === 0) {
					coeffs.fill(0, i, j);
					i = j;
					while (k < this.s_num_bands && this.s_bands[k] * 2 < i) q = quant[k++];
				} else {
					while (i < j) {
						if (k < this.s_num_bands && this.s_bands[k] * 2 === i) q = quant[k++];
						const coeff = this.s_gb.get_bits(width);
						if (coeff) {
							if (this.s_gb.get_bits(1)) coeffs[i] = -q * coeff;
							else coeffs[i] = q * coeff;
						} else {
							coeffs[i] = 0.0;
						}
						i++;
					}
				}
			}

			if (this.header.audioflag & BinkAudFlags.BINK_AUD_USEDCT) {
				coeffs[0] /= 0.5;
				ff_dct_calc(this.s_trans.dct, coeffs);
				for (let n = 0; n < this.s_frame_len; n++) coeffs[n] *= this.s_frame_len / 2;
			} else {
				ff_rdft_calc(this.s_trans.rdft, coeffs);
			}
		}

		ff_float_to_int16_interleave_c(
			out,
			outOff,
			this.s_coeffs_ptr,
			this.s_frame_len,
			this.s_channels,
		);

		if (!this.s_first) {
			const count = this.s_overlap_len * this.s_channels;
			const shift = avLog2(count);
			for (let i = 0; i < count; i++) {
				out[outOff + i] = (this.s_previous[i] * (count - i) + out[outOff + i] * i) >> shift;
			}
		}

		// memcpy(s_previous, out + s_block_size, s_overlap_len * s_channels * ...)
		const overlapCount = this.s_overlap_len * this.s_channels;
		for (let i = 0; i < overlapCount; i++) {
			this.s_previous[i] = out[outOff + this.s_block_size + i];
		}

		this.s_first = 0;
	}

	/**
	 * DecodeAudioFrame (BIKPlayer.cpp:587–628) — one frame's audio blocks.
	 * @param {Uint8Array} data
	 * @param {number} data_size
	 * @returns {number} 0 when the reported size matched, 1 on mismatch, -1 on OOM
	 */
	DecodeAudioFrame(data, data_size) {
		if (data_size === 0) return 0;
		if (!this.s_block_size) {
			// Without sound_init's geometry the decode loop below could never advance.
			Log(LogLevel.ERROR, "BIKPlayer", "DecodeAudioFrame: sound_init has not run");
			return -1;
		}

		const bits = data_size * 8;
		this.s_gb.init_get_bits(data, bits);

		const reported_size = this.s_gb.get_bits_long(32);
		const samples = av_malloc(reported_size + this.s_block_size, Int16Array);
		if (!samples) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`DecodeAudioFrame: cannot allocate ${reported_size} samples`,
			);
			return -1;
		}

		let outOff = 0;
		const samples_end = reported_size >> 1; // reported_size / sizeof(ieWordSigned)

		// s_block_size is in sample units, and outOff advances by it every pass, so
		// the loop terminates (guarded above against a zero block size).
		while (this.s_gb.get_bits_count() < bits && outOff + this.s_block_size <= samples_end) {
			this.DecodeBlock(samples, outOff);
			outOff += this.s_block_size;
			this.s_gb.get_bits_align32();
		}

		const ret = outOff * 2; // (uint8_t*) outbuf - (uint8_t*) samples

		// sample format is signed 16 bit integers
		// ret is a better value here as it provides almost perfect sound.
		// Original ffmpeg code produces worse results with reported_size.
		this.QueueBuffer(16, this.s_channels, samples, ret, this.header.samplerate);

		av_free(samples); // free(samples)

		return reported_size !== ret ? 1 : 0;
	}

	/**
	 * read_dct_coeffs (BIKPlayer.cpp:630–726) — read one 8x8 block of DCT
	 * coefficients (the nested mask/mode walk).
	 * @param {Int16Array} block
	 * @param {Uint8Array} scan
	 * @param {boolean} is_intra
	 * @returns {number}
	 */
	read_dct_coeffs(block, scan, is_intra) {
		const mode_list = new Int32Array(128);
		const coef_idx = new Int32Array(64);
		let list_start = 64;
		let list_end = 64;
		let coef_count = 0;

		mode_list[list_end++] = (4 << 2) | 0;
		mode_list[list_end++] = (24 << 2) | 0;
		mode_list[list_end++] = (44 << 2) | 0;
		mode_list[list_end++] = (1 << 2) | 3;
		mode_list[list_end++] = (2 << 2) | 3;
		mode_list[list_end++] = (3 << 2) | 3;

		let bits = this.v_gb.get_bits(4) - 1;
		// `bits` decrements every pass (BIKPlayer.cpp:652) and the inner walk
		// advances list_pos or rewrites an entry, so the walk terminates.
		while (bits >= 0) {
			const mask = 1 << bits;
			let list_pos = list_start;
			while (list_pos < list_end) {
				if (!mode_list[list_pos] || !this.v_gb.get_bits(1)) {
					list_pos++;
					continue;
				}
				let ccoef = mode_list[list_pos] >> 2;
				const mode = mode_list[list_pos] & 3;
				switch (mode) {
					case 0:
					case 2:
						if (!mode) {
							mode_list[list_pos] = ((ccoef + 4) << 2) | 1;
						} else {
							mode_list[list_pos++] = 0;
						}
						for (let i = 0; i < 4; i++, ccoef++) {
							if (this.v_gb.get_bits(1)) {
								if (list_start === 0) {
									Log(LogLevel.ERROR, "BIKPlayer", "read_dct_coeffs: mode list underflow");
									return -1;
								}
								mode_list[--list_start] = (ccoef << 2) | 3;
							} else {
								let t;
								if (!bits) {
									t = this.v_gb.get_bits(1) ? -1 : 1;
								} else {
									t = this.v_gb.get_bits(bits) | mask;
									if (this.v_gb.get_bits(1)) t = -t;
								}
								block[scan[ccoef]] = t;
								coef_idx[coef_count++] = ccoef;
							}
						}
						break;
					case 1:
						mode_list[list_pos] = (ccoef << 2) | 2;
						for (let i = 0; i < 3; i++) {
							ccoef += 4;
							if (list_end >= mode_list.length) {
								Log(LogLevel.ERROR, "BIKPlayer", "read_dct_coeffs: mode list overflow");
								return -1;
							}
							mode_list[list_end++] = (ccoef << 2) | 2;
						}
						break;
					case 3: {
						let t;
						if (!bits) {
							t = this.v_gb.get_bits(1) ? -1 : 1;
						} else {
							t = this.v_gb.get_bits(bits) | mask;
							if (this.v_gb.get_bits(1)) t = -t;
						}
						block[scan[ccoef]] = t;
						coef_idx[coef_count++] = ccoef;
						mode_list[list_pos++] = 0;
						break;
					}
				}
			}
			bits--;
		}

		const quant_idx = this.v_gb.get_bits(4);
		const quant = is_intra ? bink_intra_quant[quant_idx] : bink_inter_quant[quant_idx];
		block[0] = (block[0] * quant[0]) >> 11;
		for (let i = 0; i < coef_count; i++) {
			const idx = coef_idx[i];
			block[scan[idx]] = (block[scan[idx]] * quant[idx]) >> 11;
		}

		return 0;
	}

	/**
	 * read_residue (BIKPlayer.cpp:728–809) — the residue of a motion-compensated
	 * block.
	 * @param {Int16Array} block
	 * @param {number} masks_count
	 * @returns {number}
	 */
	read_residue(block, masks_count) {
		const mode_list = new Int32Array(128);
		const nz_coeff = new Int32Array(64);
		let nz_coeff_count = 0;
		let list_start = 64;
		let list_end = 64;
		let masks = masks_count;

		mode_list[list_end++] = (4 << 2) | 0;
		mode_list[list_end++] = (24 << 2) | 0;
		mode_list[list_end++] = (44 << 2) | 0;
		mode_list[list_end++] = (0 << 2) | 2;

		// mask halves every pass, so the outer loop runs at most 32 times.
		for (let mask = 1 << this.v_gb.get_bits(3); mask; mask >>= 1) {
			for (let i = 0; i < nz_coeff_count; i++) {
				if (!this.v_gb.get_bits(1)) continue;
				if (block[nz_coeff[i]] < 0) block[nz_coeff[i]] -= mask;
				else block[nz_coeff[i]] += mask;
				masks--;
				if (masks < 0) return 0;
			}
			let list_pos = list_start;
			while (list_pos < list_end) {
				if (!mode_list[list_pos] || !this.v_gb.get_bits(1)) {
					list_pos++;
					continue;
				}
				let ccoef = mode_list[list_pos] >> 2;
				const mode = mode_list[list_pos] & 3;
				switch (mode) {
					case 0:
					case 2:
						if (!mode) {
							mode_list[list_pos] = ((ccoef + 4) << 2) | 1;
						} else {
							mode_list[list_pos++] = 0;
						}
						for (let i = 0; i < 4; i++, ccoef++) {
							if (this.v_gb.get_bits(1)) {
								if (list_start === 0) {
									Log(LogLevel.ERROR, "BIKPlayer", "read_residue: mode list underflow");
									return -1;
								}
								mode_list[--list_start] = (ccoef << 2) | 3;
							} else {
								nz_coeff[nz_coeff_count++] = bink_scan[ccoef];
								block[bink_scan[ccoef]] = this.v_gb.get_bits(1) ? -mask : mask;
								masks--;
								if (masks < 0) return 0;
							}
						}
						break;
					case 1:
						mode_list[list_pos] = (ccoef << 2) | 2;
						for (let i = 0; i < 3; i++) {
							ccoef += 4;
							if (list_end >= mode_list.length) {
								Log(LogLevel.ERROR, "BIKPlayer", "read_residue: mode list overflow");
								return -1;
							}
							mode_list[list_end++] = (ccoef << 2) | 2;
						}
						break;
					case 3:
						nz_coeff[nz_coeff_count++] = bink_scan[ccoef];
						block[bink_scan[ccoef]] = this.v_gb.get_bits(1) ? -mask : mask;
						mode_list[list_pos++] = 0;
						masks--;
						if (masks < 0) return 0;
						break;
				}
			}
		}

		return 0;
	}

	/**
	 * read_bundle (BIKPlayer.cpp:811–824) — read the Huffman tree(s) of one bundle
	 * and rewind its decode cursor.
	 * @param {number} bundle_num
	 */
	read_bundle(bundle_num) {
		if (bundle_num === Sources.BINK_SRC_COLORS) {
			for (let i = 0; i < 16; i++) this.v_gb.read_tree(this.c_col_high[i]);
			this.c_col_lastval = 0;
		}
		if (bundle_num !== Sources.BINK_SRC_INTRA_DC && bundle_num !== Sources.BINK_SRC_INTER_DC) {
			this.v_gb.read_tree(this.c_bundle[bundle_num].tree);
		}
		const b = this.c_bundle[bundle_num];
		b.cur_dec = 0;
		b.cur_ptr = 0;
	}

	/**
	 * init_lengths (BIKPlayer.cpp:831–856) — the entry-count bit width of every
	 * bundle for this plane.
	 * @param {number} width plane width
	 * @param {number} bw plane width in 8x8 blocks
	 */
	init_lengths(width, bw) {
		const B = Sources;

		this.c_bundle[B.BINK_SRC_BLOCK_TYPES].len = avLog2((width >> 3) + 511) + 1;

		this.c_bundle[B.BINK_SRC_SUB_BLOCK_TYPES].len = avLog2((width >> 4) + 511) + 1;

		this.c_bundle[B.BINK_SRC_COLORS].len = avLog2((width >> 3) * 64 + 511) + 1;

		this.c_bundle[B.BINK_SRC_INTRA_DC].len =
			this.c_bundle[B.BINK_SRC_INTER_DC].len =
			this.c_bundle[B.BINK_SRC_X_OFF].len =
			this.c_bundle[B.BINK_SRC_Y_OFF].len =
				avLog2((width >> 3) + 511) + 1;

		this.c_bundle[B.BINK_SRC_PATTERN].len = avLog2((bw << 3) + 511) + 1;

		this.c_bundle[B.BINK_SRC_RUN].len = avLog2((width >> 3) * 48 + 511) + 1;
	}

	/**
	 * get_vlc2 (BIKPlayer.cpp:858–888) — walk the VLC table(s) for one symbol.
	 * The C parameter is `int16_t (*table)[2]`; here it is the tree's Int16Array
	 * slice with row `index` at `table[2 * index]` / `table[2 * index + 1]`
	 * (GetBitContext.js deviation 6).
	 * @param {Int16Array} table
	 * @param {number} bits
	 * @param {number} max_depth
	 * @returns {number}
	 */
	get_vlc2(table, bits, max_depth) {
		const rows = table.length >> 1;
		let index = this.v_gb.peek_bits(bits);
		if (index < 0 || index >= rows) {
			Log(LogLevel.ERROR, "BIKPlayer", `get_vlc2: index ${index} outside the ${rows}-row table`);
			this.videoError = true;
			return 0;
		}
		let code = table[2 * index];
		let n = table[2 * index + 1];

		if (max_depth > 1 && n < 0) {
			this.v_gb.skip_bits(bits);

			const nb_bits = -n;

			index = this.v_gb.peek_bits(nb_bits) + code;
			if (index < 0 || index >= rows) {
				Log(LogLevel.ERROR, "BIKPlayer", `get_vlc2: sub-table index ${index} out of range`);
				this.videoError = true;
				return 0;
			}
			code = table[2 * index];
			n = table[2 * index + 1];
			if (max_depth > 2 && n < 0) {
				this.v_gb.skip_bits(nb_bits);

				const nb_bits2 = -n;

				index = this.v_gb.get_bits(nb_bits2) + code;
				if (index < 0 || index >= rows) {
					Log(LogLevel.ERROR, "BIKPlayer", `get_vlc2: sub-table index ${index} out of range`);
					this.videoError = true;
					return 0;
				}
				code = table[2 * index];
				n = table[2 * index + 1];
			}
		}
		this.v_gb.skip_bits(n);
		return code;
	}

	/** GET_HUFF (BIKPlayer.cpp:890–892) — decode one symbol through a bundle tree. */
	huff(tree) {
		const v = this.bink_trees[tree.vlc_num];
		return tree.syms[this.get_vlc2(v.table, v.bits, 1)];
	}

	/**
	 * CHECK_READ_VAL (BIKPlayer.cpp:856–863) — start a bundle refill: read the
	 * entry count, or report the bundle exhausted.
	 * `cur_dec === null` is C's `!b->cur_dec` (deviation 2).
	 * @param {Bundle} b
	 * @returns {number} the entry count, or 0 when there is nothing to do
	 */
	checkReadVal(b) {
		if (b.cur_dec === null || b.cur_dec > b.cur_ptr) return 0;
		const t = this.v_gb.get_bits(b.len);
		if (!t) {
			b.cur_dec = null;
			return 0;
		}
		return t;
	}

	/**
	 * The `*b->cur_dec++ = v` store of the bundle readers, with the bounds check
	 * upstream does not do (deviation 5).
	 * @param {Bundle} b
	 * @param {number} value
	 * @returns {boolean} false when the bundle is full
	 */
	putByte(b, value) {
		if (b.cur_dec === null || b.cur_dec < 0 || b.cur_dec >= b.data_end) {
			Log(LogLevel.ERROR, "BIKPlayer", "bundle overflow: more entries than the plane holds");
			this.videoError = true;
			return false;
		}
		b.data[b.cur_dec++] = value;
		return true;
	}

	/**
	 * The `memset(b->cur_dec, v, t)` fill of the bundle readers with the same
	 * bounds check.
	 * @param {Bundle} b
	 * @param {number} value
	 * @param {number} t entries
	 * @returns {boolean}
	 */
	fillBundle(b, value, t) {
		if (b.cur_dec === null || b.cur_dec < 0 || b.cur_dec + t > b.data_end) {
			Log(LogLevel.ERROR, "BIKPlayer", `bundle overflow: fill of ${t} entries exceeds the plane`);
			this.videoError = true;
			return false;
		}
		b.data.fill(value & 0xff, b.cur_dec, b.cur_dec + t);
		b.cur_dec += t;
		return true;
	}

	/**
	 * read_runs (BIKPlayer.cpp:893–912) — run lengths for RUN_BLOCK.
	 * @param {Bundle} b
	 * @returns {number}
	 */
	read_runs(b) {
		const t = this.checkReadVal(b);
		if (!t) return 0;
		if (this.v_gb.get_bits(1)) {
			const v = this.v_gb.get_bits(4);
			if (b.cur_dec === null || b.cur_dec + t > b.data_end) {
				Log(LogLevel.ERROR, "BIKPlayer", "read_runs: run longer than the bundle plane");
				this.videoError = true;
				return -1;
			}
			b.data.fill(v, b.cur_dec, b.cur_dec + t);
			b.cur_dec += t;
		} else {
			for (let i = 0; i < t; i++) {
				const v = this.huff(b.tree);
				if (!this.putByte(b, v)) return -1;
			}
		}
		return 0;
	}

	/**
	 * read_motion_values (BIKPlayer.cpp:914–939) — the X/Y motion components.
	 * @param {Bundle} b
	 * @returns {number}
	 */
	read_motion_values(b) {
		const t = this.checkReadVal(b);
		if (!t) return 0;
		if (this.v_gb.get_bits(1)) {
			let v = this.v_gb.get_bits(4);
			if (v && this.v_gb.get_bits(1)) {
				v = -v;
			}
			if (b.cur_dec === null || b.cur_dec + t > b.data_end) {
				Log(LogLevel.ERROR, "BIKPlayer", "read_motion_values: run longer than the plane");
				this.videoError = true;
				return -1;
			}
			b.data.fill(v & 0xff, b.cur_dec, b.cur_dec + t);
			b.cur_dec += t;
		} else {
			for (let i = 0; i < t; i++) {
				let v = this.huff(b.tree);
				if (v && this.v_gb.get_bits(1)) {
					v = -v;
				}
				if (!this.putByte(b, v)) return -1;
			}
		}
		return 0;
	}

	/**
	 * read_block_types (BIKPlayer.cpp:943–969) — the 8x8/16x16 block type stream.
	 * @param {Bundle} b
	 * @returns {number}
	 */
	read_block_types(b) {
		let lastV = 0;
		const t = this.checkReadVal(b);
		if (!t) return 0;
		if (this.v_gb.get_bits(1)) {
			const v = this.v_gb.get_bits(4);
			if (!this.fillBundle(b, v, t)) return -1;
		} else {
			// `i += run - 1` with run >= 4 (bink_rlelens) makes i advance, so this
			// loop terminates.
			for (let i = 0; i < t; i++) {
				const v = this.huff(b.tree);
				if (v < 12) {
					lastV = v;
					if (!this.putByte(b, v)) return -1;
				} else {
					const run = bink_rlelens[v - 12];

					if (b.cur_dec === null || b.cur_dec + run > b.data_end) {
						Log(LogLevel.ERROR, "BIKPlayer", "read_block_types: run longer than the plane");
						this.videoError = true;
						return -1;
					}
					b.data.fill(lastV, b.cur_dec, b.cur_dec + run);
					b.cur_dec += run;
					i += run - 1;
				}
			}
		}
		return 0;
	}

	/**
	 * read_patterns (BIKPlayer.cpp:971–983) — the 2-colour fill patterns.
	 * @param {Bundle} b
	 * @returns {number}
	 */
	read_patterns(b) {
		const t = this.checkReadVal(b);
		if (!t) return 0;
		for (let i = 0; i < t; i++) {
			let v = this.huff(b.tree);
			v |= this.huff(b.tree) << 4;
			if (!this.putByte(b, v)) return -1;
		}

		return 0;
	}

	/**
	 * read_colors (BIKPlayer.cpp:985–1010) — pixel values, high nibble first.
	 * @param {Bundle} b
	 * @returns {number}
	 */
	read_colors(b) {
		const t = this.checkReadVal(b);
		if (!t) return 0;
		if (this.v_gb.get_bits(1)) {
			const v2 = this.huff(this.c_col_high[this.c_col_lastval]);
			this.c_col_lastval = v2;
			let v = this.huff(b.tree);
			v = (v2 << 4) | v;
			if (!this.fillBundle(b, v, t)) return -1;
		} else {
			for (let i = 0; i < t; i++) {
				const v2 = this.huff(this.c_col_high[this.c_col_lastval]);
				this.c_col_lastval = v2;
				let v = this.huff(b.tree);
				v = (v2 << 4) | v;
				if (!this.putByte(b, v)) return -1;
			}
		}
		return 0;
	}

	/**
	 * read_dcs (BIKPlayer.cpp:1012–1054) — the DC values of the intra/inter DCT
	 * bundles, written as signed 16-bit deltas.
	 * @param {Bundle} b
	 * @param {number} start_bits
	 * @param {number} has_sign
	 * @returns {number}
	 */
	read_dcs(b, start_bits, has_sign) {
		const len0 = this.checkReadVal(b);
		if (!len0) return 0;
		let dst = b.cur_dec;
		let v;
		if (has_sign) {
			v = this.v_gb.get_bits(start_bits - 1);
			if (v && this.v_gb.get_bits(1)) v = -v;
		} else {
			v = this.v_gb.get_bits(start_bits);
		}
		if (!this.setIntValue(b, dst, v)) return -1;
		dst += 2;

		const len = len0 - 1;
		for (let i = 0; i < len; i += 8) {
			const len2 = Math.min(len - i, 8);
			const bsize = this.v_gb.get_bits(4);
			if (bsize) {
				for (let j = 0; j < len2; j++) {
					let v2 = this.v_gb.get_bits(bsize);
					if (v2 && this.v_gb.get_bits(1)) {
						v2 = -v2;
					}
					v += v2;
					if (!this.setIntValue(b, dst, v)) return -1;
					dst += 2;

					if (v < -32768 || v > 32767) {
						Log(LogLevel.ERROR, "BIKPlayer", `read_dcs: DC value ${v} outside the 16-bit range`);
						return -1;
					}
				}
			} else {
				for (let j = 0; j < len2; j++) {
					if (!this.setIntValue(b, dst, v)) return -1;
					dst += 2;
				}
			}
		}

		b.cur_dec = dst;
		return 0;
	}

	/**
	 * SET_INT_VALUE (BIKPlayer.h:35–43, `*(int16_t*) ptr = value`) — a signed 16-bit
	 * little-endian store at `dst`, with the bounds check upstream lacks.
	 * @param {Bundle} b
	 * @param {number|null} dst
	 * @param {number} value
	 * @returns {boolean}
	 */
	setIntValue(b, dst, value) {
		if (dst === null || dst < 0 || dst + 2 > b.data_end) {
			Log(LogLevel.ERROR, "BIKPlayer", "read_dcs: DC bundle overflow");
			this.videoError = true;
			return false;
		}
		const v = value & 0xffff;
		b.data[dst] = v & 0xff;
		b.data[dst + 1] = (v >> 8) & 0xff;
		return true;
	}

	/**
	 * get_value (BIKPlayer.cpp:1056–1076) — next decoded value of a bundle.
	 * @param {number} bundle
	 * @returns {number}
	 */
	get_value(bundle) {
		const b = this.c_bundle[bundle];
		if (b.cur_ptr < 0 || b.cur_ptr >= b.data_end) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`get_value: bundle ${bundle} exhausted (pointer ${b.cur_ptr} of ${b.data_end})`,
			);
			this.videoError = true;
			return 0;
		}
		if (bundle < Sources.BINK_SRC_X_OFF || bundle === Sources.BINK_SRC_RUN) {
			return b.data[b.cur_ptr++];
		}
		if (bundle === Sources.BINK_SRC_X_OFF || bundle === Sources.BINK_SRC_Y_OFF) {
			// `return (int8_t) *c_bundle[bundle].cur_ptr++`
			const v = b.data[b.cur_ptr++];
			return (v << 24) >> 24;
		}
		// GET_INT_VALUE (BIKPlayer.h:47–55, `value = *(int16_t*) ptr; ptr += 2`)
		if (b.cur_ptr + 2 > b.data_end) {
			Log(LogLevel.ERROR, "BIKPlayer", `get_value: bundle ${bundle} DC read past the plane`);
			this.videoError = true;
			return 0;
		}
		const lo = b.data[b.cur_ptr++];
		const hi = b.data[b.cur_ptr++];
		return ((lo | (hi << 8)) << 16) >> 16;
	}

	/**
	 * Is an `rows x cols` byte window at `off` inside the plane? The port's
	 * substitute for upstream's unchecked pointer walks (deviation 5).
	 * @param {Uint8Array} pixels
	 * @param {number} off
	 * @param {number} stride
	 * @param {number} rows
	 * @param {number} cols
	 * @returns {boolean}
	 */
	planeWindowOk(pixels, off, stride, rows, cols) {
		if (off >= 0 && off + (rows - 1) * stride + cols <= pixels.length) return true;
		Log(
			LogLevel.ERROR,
			"BIKPlayer",
			`plane access outside the ${pixels.length}-byte plane (offset ${off}, ${rows}x${cols})`,
		);
		this.videoError = true;
		return false;
	}

	/** Guarded scan-order pop for the RUN block painters (deviation 5). */
	nextScanPos(scan, scanPos, i) {
		if (scanPos >= scan.length) {
			Log(LogLevel.ERROR, "BIKPlayer", `RUN_BLOCK: scan order exhausted at pixel ${i}`);
			this.videoError = true;
			return false;
		}
		return true;
	}

	/** `dst[(pos & 7) + (pos >> 3) * stride] = v` of RUN_BLOCK. */
	putRunPixel(pixels, off, stride, pos, value) {
		const idx = off + (pos & 7) + (pos >> 3) * stride;
		if (idx < 0 || idx >= pixels.length) {
			Log(LogLevel.ERROR, "BIKPlayer", `RUN_BLOCK: pixel ${idx} outside the plane`);
			this.videoError = true;
			return false;
		}
		pixels[idx] = value;
		return true;
	}

	/** PUT2x2 of the SCALED_BLOCK painter with a bounds check. */
	put2x2At(pixels, off, stride, pos, value) {
		const quadrant = off + (pos & 7) * 2 + (pos >> 3) * 2 * stride;
		if (!this.planeWindowOk(pixels, quadrant, stride, 2, 2)) return false;
		put2x2(pixels, off, stride, pos & 7, pos >> 3, value);
		return true;
	}

	/**
	 * DecodeVideoFrame (BIKPlayer.cpp:1226–1440) — decode one BIKi video frame
	 * (YUV planes, 8x8 block grid).
	 * @param {Uint8Array} data frame bytes after the audio block
	 * @param {number} data_size
	 * @param {object|null} buf the YV12 target (VideoBuffer) or null
	 * @returns {number} 0 on success, -1 on a corrupt frame
	 */
	DecodeVideoFrame(data, data_size, buf) {
		this.videoError = false;
		const block = new Int16Array(64);

		this.v_gb.init_get_bits(data, data_size * 8);
		// this is compatible only with the BIKi version
		this.v_gb.skip_bits(32);

		// plane order is YUV
		for (let plane = 0; plane < 3; plane++) {
			const stride = this.c_pic.linesize[plane];

			const bw = plane ? (this.header.width + 15) >> 4 : (this.header.width + 7) >> 3;
			const bh = plane ? (this.header.height + 15) >> 4 : (this.header.height + 7) >> 3;
			if (plane) {
				this.init_lengths(this.header.width >> 1, bw);
			} else {
				this.init_lengths(this.header.width, bw);
			}

			for (let i = 0; i < Sources.BINK_NB_SRC; i++) {
				this.read_bundle(i);
			}

			const pic = this.c_pic.data[plane];
			const last = this.c_last.data[plane];
			for (let by = 0; by < bh; by++) {
				if (this.read_block_types(this.c_bundle[Sources.BINK_SRC_BLOCK_TYPES]) < 0) return -1;
				if (this.read_block_types(this.c_bundle[Sources.BINK_SRC_SUB_BLOCK_TYPES]) < 0) return -1;
				if (this.read_colors(this.c_bundle[Sources.BINK_SRC_COLORS]) < 0) return -1;
				if (this.read_patterns(this.c_bundle[Sources.BINK_SRC_PATTERN]) < 0) return -1;
				if (this.read_motion_values(this.c_bundle[Sources.BINK_SRC_X_OFF]) < 0) return -1;
				if (this.read_motion_values(this.c_bundle[Sources.BINK_SRC_Y_OFF]) < 0) return -1;
				if (this.read_dcs(this.c_bundle[Sources.BINK_SRC_INTRA_DC], DC_START_BITS, 0) < 0) {
					return -1;
				}
				if (this.read_dcs(this.c_bundle[Sources.BINK_SRC_INTER_DC], DC_START_BITS, 1) < 0) {
					return -1;
				}
				if (this.read_runs(this.c_bundle[Sources.BINK_SRC_RUN]) < 0) return -1;
				if (this.videoError) return -1;

				let dstOff = 8 * by * stride;
				let prevOff = 8 * by * stride;
				for (let bx = 0; bx < bw; bx++, dstOff += 8, prevOff += 8) {
					const blk = this.get_value(Sources.BINK_SRC_BLOCK_TYPES);
					if (by & 1 && blk === BlockTypes.SCALED_BLOCK) {
						bx++;
						dstOff += 8;
						prevOff += 8;
						continue;
					}
					switch (blk) {
						case BlockTypes.SKIP_BLOCK:
							if (
								!this.planeWindowOk(last, prevOff, stride, 8, 8) ||
								!this.planeWindowOk(pic, dstOff, stride, 8, 8)
							) {
								return -1;
							}
							copy_block(block, last, prevOff, pic, dstOff, stride);
							break;
						case BlockTypes.SCALED_BLOCK: {
							const sub = this.get_value(Sources.BINK_SRC_SUB_BLOCK_TYPES);
							switch (sub) {
								case BlockTypes.RUN_BLOCK: {
									const scan = bink_patterns[this.v_gb.get_bits(4)];
									let scanPos = 0;
									let i = 0;
									// run >= 1, so i advances and the loop exits at i >= 63.
									do {
										const run = this.get_value(Sources.BINK_SRC_RUN) + 1;
										if (this.v_gb.get_bits(1)) {
											const v = this.get_value(Sources.BINK_SRC_COLORS);
											for (let j = 0; j < run; j++) {
												if (!this.nextScanPos(scan, scanPos, i + j)) return -1;
												const pos = scan[scanPos++];
												if (!this.put2x2At(pic, dstOff, stride, pos, v)) return -1;
											}
										} else {
											for (let j = 0; j < run; j++) {
												if (!this.nextScanPos(scan, scanPos, i + j)) return -1;
												const pos = scan[scanPos++];
												const v = this.get_value(Sources.BINK_SRC_COLORS);
												if (!this.put2x2At(pic, dstOff, stride, pos, v)) return -1;
											}
										}
										i += run;
									} while (i < 63);
									if (i === 63) {
										if (!this.nextScanPos(scan, scanPos, i)) return -1;
										const pos = scan[scanPos++];
										const v = this.get_value(Sources.BINK_SRC_COLORS);
										if (!this.put2x2At(pic, dstOff, stride, pos, v)) return -1;
									}
									break;
								}
								case BlockTypes.INTRA_BLOCK: {
									clear_block(block);
									block[0] = this.get_value(Sources.BINK_SRC_INTRA_DC);
									if (this.read_dct_coeffs(block, this.c_scantable.permutated, true) < 0) {
										return -1;
									}
									binkIdct(block);
									if (!this.planeWindowOk(pic, dstOff, stride, 16, 16)) return -1;
									for (let j = 0; j < 8; j++) {
										for (let i = 0; i < 8; i++) {
											put2x2(pic, dstOff, stride, i, j, block[i + j * 8]);
										}
									}
									break;
								}
								case BlockTypes.FILL_BLOCK: {
									const v = this.get_value(Sources.BINK_SRC_COLORS);
									if (!this.planeWindowOk(pic, dstOff, stride, 16, 16)) return -1;
									for (let j = 0; j < 16; j++) {
										pic.fill(v, dstOff + j * stride, dstOff + j * stride + 16);
									}
									break;
								}
								case BlockTypes.PATTERN_BLOCK: {
									const c1 = this.get_value(Sources.BINK_SRC_COLORS);
									const c2 = this.get_value(Sources.BINK_SRC_COLORS);
									if (!this.planeWindowOk(pic, dstOff, stride, 16, 16)) return -1;
									for (let i = 0; i < 8; i++) {
										let v = this.get_value(Sources.BINK_SRC_PATTERN);
										for (let j = 0; j < 8; j++, v >>= 1) {
											put2x2(pic, dstOff, stride, j, i, v & 1 ? c2 : c1);
										}
									}
									break;
								}
								case BlockTypes.RAW_BLOCK: {
									if (!this.planeWindowOk(pic, dstOff, stride, 16, 16)) return -1;
									for (let j = 0; j < 8; j++) {
										for (let i = 0; i < 8; i++) {
											put2x2(pic, dstOff, stride, i, j, this.get_value(Sources.BINK_SRC_COLORS));
										}
									}
									break;
								}
								default:
									Log(LogLevel.ERROR, "BIKPlayer", "Incorrect 16x16 block type!");
									return -1;
							}
							bx++;
							dstOff += 8;
							prevOff += 8;
							break;
						}
						case BlockTypes.MOTION_BLOCK: {
							const xoff = this.get_value(Sources.BINK_SRC_X_OFF);
							const yoff = this.get_value(Sources.BINK_SRC_Y_OFF);
							if (
								!this.planeWindowOk(last, prevOff + xoff + yoff * stride, stride, 8, 8) ||
								!this.planeWindowOk(pic, dstOff, stride, 8, 8)
							) {
								return -1;
							}
							copy_block(block, last, prevOff + xoff + yoff * stride, pic, dstOff, stride);
							break;
						}
						case BlockTypes.RUN_BLOCK: {
							const scan = bink_patterns[this.v_gb.get_bits(4)];
							let scanPos = 0;
							let i = 0;
							do {
								const run = this.get_value(Sources.BINK_SRC_RUN) + 1;
								if (this.v_gb.get_bits(1)) {
									const v = this.get_value(Sources.BINK_SRC_COLORS);
									for (let j = 0; j < run; j++) {
										if (!this.nextScanPos(scan, scanPos, i + j)) return -1;
										const pos = scan[scanPos++];
										if (!this.putRunPixel(pic, dstOff, stride, pos, v)) return -1;
									}
								} else {
									for (let j = 0; j < run; j++) {
										if (!this.nextScanPos(scan, scanPos, i + j)) return -1;
										const pos = scan[scanPos++];
										const v = this.get_value(Sources.BINK_SRC_COLORS);
										if (!this.putRunPixel(pic, dstOff, stride, pos, v)) return -1;
									}
								}
								i += run;
							} while (i < 63);
							if (i === 63) {
								if (!this.nextScanPos(scan, scanPos, i)) return -1;
								const pos = scan[scanPos++];
								const v = this.get_value(Sources.BINK_SRC_COLORS);
								if (!this.putRunPixel(pic, dstOff, stride, pos, v)) return -1;
							}
							break;
						}
						case BlockTypes.RESIDUE_BLOCK: {
							const xoff = this.get_value(Sources.BINK_SRC_X_OFF);
							const yoff = this.get_value(Sources.BINK_SRC_Y_OFF);
							if (
								!this.planeWindowOk(last, prevOff + xoff + yoff * stride, stride, 8, 8) ||
								!this.planeWindowOk(pic, dstOff, stride, 8, 8)
							) {
								return -1;
							}
							copy_block(block, last, prevOff + xoff + yoff * stride, pic, dstOff, stride);
							clear_block(block);
							const v = this.v_gb.get_bits(7);
							if (this.read_residue(block, v) < 0) return -1;
							add_pixels_nonclamped(block, pic, dstOff, stride);
							break;
						}
						case BlockTypes.INTRA_BLOCK: {
							clear_block(block);
							block[0] = this.get_value(Sources.BINK_SRC_INTRA_DC);
							if (this.read_dct_coeffs(block, this.c_scantable.permutated, true) < 0) {
								return -1;
							}
							if (!this.planeWindowOk(pic, dstOff, stride, 8, 8)) return -1;
							idct_put(pic, dstOff, stride, block);
							break;
						}
						case BlockTypes.FILL_BLOCK: {
							const v = this.get_value(Sources.BINK_SRC_COLORS);
							if (!this.planeWindowOk(pic, dstOff, stride, 8, 8)) return -1;
							for (let i = 0; i < 8; i++) {
								pic.fill(v, dstOff + i * stride, dstOff + i * stride + 8);
							}
							break;
						}
						case BlockTypes.INTER_BLOCK: {
							const xoff = this.get_value(Sources.BINK_SRC_X_OFF);
							const yoff = this.get_value(Sources.BINK_SRC_Y_OFF);
							if (
								!this.planeWindowOk(last, prevOff + xoff + yoff * stride, stride, 8, 8) ||
								!this.planeWindowOk(pic, dstOff, stride, 8, 8)
							) {
								return -1;
							}
							copy_block(block, last, prevOff + xoff + yoff * stride, pic, dstOff, stride);
							clear_block(block);
							block[0] = this.get_value(Sources.BINK_SRC_INTER_DC);
							if (this.read_dct_coeffs(block, this.c_scantable.permutated, false) < 0) {
								return -1;
							}
							idct_add(pic, dstOff, stride, block);
							break;
						}
						case BlockTypes.PATTERN_BLOCK: {
							const c1 = this.get_value(Sources.BINK_SRC_COLORS);
							const c2 = this.get_value(Sources.BINK_SRC_COLORS);
							if (!this.planeWindowOk(pic, dstOff, stride, 8, 8)) return -1;
							for (let i = 0; i < 8; i++) {
								let v = this.get_value(Sources.BINK_SRC_PATTERN);
								for (let j = 0; j < 8; j++, v >>= 1) {
									pic[dstOff + i * stride + j] = v & 1 ? c2 : c1;
								}
							}
							break;
						}
						case BlockTypes.RAW_BLOCK: {
							const colors = this.c_bundle[Sources.BINK_SRC_COLORS];
							if (colors.cur_ptr < 0 || colors.cur_ptr + 64 > colors.data_end) {
								Log(LogLevel.ERROR, "BIKPlayer", "RAW_BLOCK: colour bundle exhausted");
								this.videoError = true;
								return -1;
							}
							if (!this.planeWindowOk(pic, dstOff, stride, 8, 8)) return -1;
							// memcpy(dst + i * stride, cur_ptr + i * 8, 8) (BIKPlayer.cpp:1425)
							for (let i = 0; i < 8; i++) {
								const from = colors.cur_ptr + i * 8;
								pic.set(colors.data.subarray(from, from + 8), dstOff + i * stride);
							}
							colors.cur_ptr += 64;
							break;
						}
						default:
							Log(LogLevel.ERROR, "BIKPlayer", `Unknown block type ${blk}!`);
							return -1;
					}
					if (this.videoError) return -1;
				}
			}
			this.v_gb.get_bits_align32();
		}

		if (this.video_frameskip) {
			this.video_frameskip--;
			this.video_skippedframes++;
		} else if (buf) {
			const bufsize = buf.size();
			// int dest_x = unsigned(bufsize.w - header.width) >> 1
			const dest_x = (bufsize.w - this.header.width) >>> 1;
			const dest_y = (bufsize.h - this.header.height) >>> 1;

			// CopyPixels(Region, Y, &linesize[0], U, &linesize[1], V, &linesize[2])
			buf.copyPixels(
				new Region(dest_x, dest_y, this.header.width, this.header.height),
				this.c_pic.data[0],
				this.c_pic.linesize[0],
				this.c_pic.data[1],
				this.c_pic.linesize[1],
				this.c_pic.data[2],
				this.c_pic.linesize[2],
			);
			this.video_rendered_frame = true;
		} else if (!this.noVideoSinkLogged) {
			this.noVideoSinkLogged = true;
			Log(
				LogLevel.MESSAGE,
				"BIKPlayer",
				"DecodeVideoFrame: no video buffer to present the frame (video seam)",
			);
		}

		// std::swap(c_pic, c_last)
		const pic = this.c_pic;
		this.c_pic = this.c_last;
		this.c_last = pic;
		return 0;
	}
}

/** DC_START_BITS (BIKPlayer.cpp:1010) — bits used to store the first DC value. */
const DC_START_BITS = 11;

/**
 * ff_wma_critical_freqs (BIKPlayer.cpp:44–70) — the 25 band edges of the Bink
 * audio critical-band table.
 */
const ff_wma_critical_freqs = [
	100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700,
	4400, 5300, 6400, 7700, 9500, 12000, 15500, 24500,
];

/**
 * GEMRB_PLUGIN(0x316E2EDE, "BIK Video Player") / PLUGIN_RESOURCE(BIKPlayer, "mve")
 * (BIKPlayer.cpp:1464–1468) — the plugin identity, for the plugin host to wire.
 * The "mve" resource extension is not a typo: IWD2 ships Bink streams with the
 * MVE extension ("IWD2 contains Bink video files with MVE file extension",
 * NearInfinity: src/org/infinity/resource/video/MveDecoder.java:28), which is why
 * the Bink plugin claims that extension rather than "bik".
 */
export const BIK_PLUGIN_ID = 0x316e2ede;
export const BIK_PLUGIN_NAME = "BIK Video Player";
export const BIK_RESOURCE_EXTENSION = "mve";

// ── plugin registration (BIKPlayer.cpp:1464–1468) ───────────────────────────────────────────
// PLUGIN_RESOURCE(BIKPlayer, "mve") — the Bink decoder claims the MVE extension (IWD2 ships
// Bink streams under it, see BIK_PLUGIN_ID above). Importing the module declares it.
registerMoviePlayerResource(BIKPlayer, BIK_RESOURCE_EXTENSION);
// PORT ADDITION: also claim "bik", the extension Bink files actually carry outside IWD2 and
// the one GUIScript.cpp:4195 names. ResourceManager::GetResource falls through the candidates
// of a type in registration order (ResourceManager.cpp:192–212), so an MVE stream still lands
// on the native MVE decoder first and a Bink one falls through to here.
registerMoviePlayerResource(BIKPlayer, "bik");
