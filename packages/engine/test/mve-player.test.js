// SPDX-License-Identifier: GPL-2.0-or-later
// MVE (Interplay movie) player, wave-13 S1-08 — headless pins on synthetic
// fixtures only (no game data). Each test names the upstream lines it pins:
//   plugins/MVEPlayer/MVEPlayer.cpp, mvevideodec8.cpp, mvevideodec16.cpp,
//   mveaudiodec.cpp, gstmvedemux.h.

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
import { GstMveCursor, GstMveDemuxStream } from "../src/plugins/MVEPlayer/gstmvedemux.js";
import { computeWaitUsec, FrameResult, MVEPlayer } from "../src/plugins/MVEPlayer/MVEPlayer.js";
import { ipaudio_uncompress } from "../src/plugins/MVEPlayer/mveaudiodec.js";
import { ipvideo_decode_frame8 } from "../src/plugins/MVEPlayer/mvevideodec8.js";
import { ipvideo_decode_frame16 } from "../src/plugins/MVEPlayer/mvevideodec16.js";

// --- synthetic MVE bytes ---------------------------------------------------

/** The 26-byte container signature (MVEPlayer.cpp:18,47). */
const SIGNATURE = [
	0x49, 0x6e, 0x74, 0x65, 0x72, 0x70, 0x6c, 0x61, 0x79, 0x20, 0x4d, 0x56, 0x45, 0x20, 0x46, 0x69,
	0x6c, 0x65, 0x1a, 0x00, 0x1a, 0x00, 0x00, 0x01, 0x11, 0x33,
];

const u16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const u32 = (v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];

/** One segment: 4-byte header (size, type, version) + payload (MVEPlayer.cpp:216–223). */
const segment = (type, version, payload = []) => [
	...u16(payload.length),
	type,
	version,
	...payload,
];

/**
 * One chunk: the 4-byte header ProcessChunk reads (MVEPlayer.cpp:206–212) plus the
 * segments; the size field counts the segment bytes, which is what the
 * `offset += 4 + segmentSize` loop walks (:233).
 */
const chunk = (segments) => {
	const body = segments.flat();
	return [...u16(body.length), 0x00, 0x00, ...body];
};

const streamOf = (bytes) => new MemoryStream("synthetic.mve", Uint8Array.from(bytes));

// --- log capture (rule 12 pins) -------------------------------------------

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(msg) {
			lines.push(msg);
		},
		flush() {},
	};
	const previous = getMainLogLevel();
	toggleLogging(true);
	addLogWriter(writer);
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

const hasLog = (lines, level, fragment) =>
	lines.some((m) => m.level === level && m.message.includes(fragment));

/** A player whose audio seam is a fake stream handle that records Feed calls. */
function makePlayer(services = {}) {
	const fed = [];
	const audioDriver = {
		createStreamable: () => ({
			feed: (format, memory, size) =>
				fed.push({ format, bytes: Uint8Array.from(memory.subarray(0, size)) }),
		}),
	};
	const player = new MVEPlayer({ audioDriver, ...services });
	return { player, fed };
}

// --- 1. container header + the two A/V setup chunks ------------------------

test("Import reads the MVE signature and the two A/V setup chunks (MVEPlayer.cpp:38–62)", () => {
	const audioChunk = chunk([
		// MVE_OC_AUDIO_BUFFERS, version 1: 2 skipped bytes then 8 payload bytes
		segment(0x03, 1, [0x00, 0x00, ...u16(0x0003), ...u16(22050), ...u32(4096)]),
	]);
	const videoChunk = chunk([
		// MVE_OC_VIDEO_BUFFERS, version 2: 2x1 blocks of 8x8, format word 0 (paletted)
		segment(0x05, 2, [...u16(2), ...u16(1), ...u16(0), ...u16(0)]),
	]);
	const stream = streamOf([...SIGNATURE, ...audioChunk, ...videoChunk]);

	const { player } = makePlayer();
	assert.equal(player.import(stream), true, "a well-formed header and setup chunks import");

	assert.equal(player.gstData.width, 16, "2 blocks * 8 (MVEPlayer.cpp:156)");
	assert.equal(player.gstData.height, 8, "1 block * 8 (MVEPlayer.cpp:157)");
	assert.equal(player.movieFormat, 2, "BufferFormat.RGBPAL8 for format 0 (MVEPlayer.cpp:154)");
	assert.equal(player.audioFormat.channels, 2, "MVE_AUDIO_STEREO + 1 (MVEPlayer.cpp:125)");
	assert.equal(player.audioFormat.bits, 16, "MVE_AUDIO_16BIT (mve.h:39)");
	assert.equal(player.audioFormat.sampleRate, 22050, "(MVEPlayer.cpp:128)");
	assert.equal(player.audioLoadBuffer.length, 4096, "(MVEPlayer.cpp:138–140)");
	assert.equal(player.gstData.back_buf2, 64, "second half of 2*16*8 bytes, in guint16 units");
	assert.equal(
		player.videoBackBuffer.length,
		2 * 16 * 8,
		"2 * width * height * 1 for the paletted format (MVEPlayer.cpp:159)",
	);
	assert.equal(stream.Pos, stream.size, "both chunks were consumed");
});

// --- 2. a bad header is a loud refusal ------------------------------------

test("a bad or short header is refused and logged (MVEPlayer.cpp:40–49)", () => {
	const captured = captureLogs(() => {
		const { player } = makePlayer();
		const bad = new Uint8Array(26).fill(0x41);
		const wrong = player.import(streamOf(bad));
		const short = player.import(streamOf([...SIGNATURE.slice(0, 10)]));
		const missing = player.import(undefined);
		return { wrong, short, missing };
	});

	assert.equal(captured.result.wrong, false, "the signature mismatch returns false");
	assert.equal(captured.result.short, false, "a short read returns false");
	assert.equal(captured.result.missing, false, "no stream at all returns false");
	assert.ok(
		hasLog(captured.lines, LogLevel.ERROR, "not an Interplay MVE"),
		"the mismatch names the offending byte (rule 12 port addition)",
	);
	assert.ok(
		hasLog(captured.lines, LogLevel.ERROR, "shorter than 26 bytes"),
		"the short read is logged",
	);
	assert.ok(hasLog(captured.lines, LogLevel.ERROR, "no stream"), "the missing stream is logged");
});

// --- 3. chunk header parse + the opcode dispatch switch --------------------

test("ProcessSegment dispatches opcodes 0x02/0x0a/0x0c and skips 0x99 (MVEPlayer.cpp:246–301)", () => {
	const timer = segment(0x02, 0, [...u32(1000), ...u16(42)]); // 1000 * 42 us per frame
	const videoMode = segment(0x0a, 0, [...u16(320), ...u16(200), ...u16(0)]);
	const palette = segment(0x0c, 0, [...u16(5), ...u16(2), 1, 2, 3, 10, 20, 30]);
	const unknown = segment(0x99, 0, [0xde, 0xad, 0xbe]);
	const playVideo = segment(0x07, 0, []);
	const stream = streamOf(chunk([timer, videoMode, palette, unknown, playVideo]));

	const captured = captureLogs(() => {
		const { player } = makePlayer();
		player.str = stream;
		const result = player.processChunk();
		return { result, player };
	});
	const { result, player } = captured.result;

	assert.equal(result, FrameResult.END_OF_FRAME, "MVE_OC_PLAY_VIDEO ends the frame (:270–272)");
	assert.equal(player.duration, 42_000, "timerRate * timerSubdiv (:316)");
	assert.deepEqual({ w: player.movieSize.w, h: player.movieSize.h }, { w: 320, h: 200 });
	const p5 = player.palette.getColorAt(5);
	const p6 = player.palette.getColorAt(6);
	assert.deepEqual([p5.r, p5.g, p5.b, p5.a], [4, 8, 12, 0xff], "entries are << 2 (:359–362)");
	assert.deepEqual([p6.r, p6.g, p6.b], [40, 80, 120], "the run is an offset range (:364)");
	assert.ok(
		hasLog(captured.lines, LogLevel.WARNING, "Skipping unknown segment type 0x99"),
		"an unknown segment type is logged, not swallowed (:282–284)",
	);
	assert.equal(stream.Pos, stream.size, "every segment was consumed, including 0x99");

	// the same switch's END_OF_STREAM arm skips its payload and ends the movie (:267–269)
	const endStream = streamOf(chunk([segment(0x00, 0, [0x01, 0x02])]));
	const { player: endPlayer } = makePlayer();
	endPlayer.str = endStream;
	assert.equal(endPlayer.processChunk(), FrameResult.END_OF_MOVIE);
	assert.equal(endStream.Pos, endStream.size, "the 2 payload bytes were skipped");
});

// --- 3b. the whole MoviePlayer contract over a three-frame movie ---------

test("decodeFrame presents frame N, decodes frame N+1, then ends (MVEPlayer.cpp:65–88)", () => {
	const setupAudio = chunk([
		segment(0x03, 1, [0x00, 0x00, ...u16(0x0001), ...u16(11025), ...u32(64)]),
	]);
	const setupVideo = chunk([segment(0x05, 2, [...u16(1), ...u16(1), ...u16(0), ...u16(0)])]);
	// frame 0: one 8x8 block, opcode 0x0e (solid 0x11)
	const frame0 = chunk([
		segment(0x0f, 0, [0x0e]),
		segment(0x11, 0, [...new Array(12).fill(0), ...u16(0), 0x11]),
		segment(0x07, 0, []),
	]);
	// frame 1: one 8x8 block, opcode 0x0c (sixteen 2x2 blocks, values 0..15)
	const frame1 = chunk([
		segment(0x0f, 0, [0x0c]),
		segment(0x11, 0, [
			...new Array(12).fill(0),
			...u16(0),
			...Array.from({ length: 16 }, (_, i) => i),
		]),
		segment(0x07, 0, []),
	]);
	const end = chunk([segment(0x00, 0, [])]);

	const stream = streamOf([
		...SIGNATURE,
		...setupAudio,
		...setupVideo,
		...frame0,
		...frame1,
		...end,
	]);
	const presented = [];
	const videoBuffer = {
		size: () => ({ w: 16, h: 16 }),
		copyPixels(region, pixels) {
			presented.push({
				x: region.x,
				y: region.y,
				w: region.w,
				h: region.h,
				pixels: Uint8Array.from(pixels.subarray(0, region.w * region.h)),
			});
		},
	};

	const slept = [];
	const { player } = makePlayer({
		getMicroseconds: () => 0,
		sleep: (us) => slept.push(us),
	});
	assert.equal(player.import(stream), true, "the two setup chunks import");
	player.duration = 33_000;

	assert.equal(player.decodeFrame(videoBuffer), true, "frame 0 is presented");
	assert.equal(presented.length, 1);
	assert.deepEqual(
		{ x: presented[0].x, y: presented[0].y, w: presented[0].w, h: presented[0].h },
		{ x: 4, y: 4, w: 8, h: 8 },
		"an 8x8 movie is centred in the 16x16 target (MVEPlayer.cpp:201–203)",
	);
	assert.deepEqual([...presented[0].pixels], new Array(64).fill(0x11), "frame 0 is solid");

	assert.equal(player.decodeFrame(videoBuffer), true, "frame 1 is presented");
	assert.equal(presented[1].pixels[0], 0, "frame 1 starts with the first 2x2 block");
	assert.equal(presented[1].pixels[1], 0);
	assert.equal(presented[1].pixels[16], 4, "row pair 1 carries the next four bytes");
	assert.equal(presented[1].pixels[63], 15, "the last 2x2 block");
	assert.deepEqual(slept, [33_000, 33_000], "each frame sleeps its own duration");

	assert.equal(player.decodeFrame(videoBuffer), false, "END_OF_MOVIE ends after one more frame");
	assert.equal(presented.length, 3, "the last frame is copied before the loop stops");
});

// --- 4. the 8-bit decoder -------------------------------------------------

test("8-bit frame decode: code-map nibble order and opcodes 0x0b–0x0f (mvevideodec8.cpp:665–752)", () => {
	const s = new GstMveDemuxStream();
	s.width = 16;
	s.height = 16;
	s.buffer = new Uint8Array(2 * 16 * 16);
	s.back_buf1 = 0;
	s.back_buf2 = 128; // (guint16*) data + backBufSize/2, i.e. byte 256
	s.max_block_offset = ((s.height - 7) * s.width - 8) >>> 0;
	// block 0 → 0x0b, block 1 → 0x0c, block 2 → 0x0e, block 3 → 0x0f
	s.code_map = Uint8Array.from([0xcb, 0xfe]);

	const data = Uint8Array.from([
		...Array.from({ length: 64 }, (_, i) => 0x80 + i), // 0x0b: 64 literal pixels
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		10,
		11,
		12,
		13,
		14,
		15, // 0x0c: 2x2 blocks
		0x2a, // 0x0e: one solid colour
		0x11,
		0x22, // 0x0f: dither pair
	]);

	assert.equal(ipvideo_decode_frame8(s, data, data.length), 0);

	const px = (x, y) => s.buffer[y * 16 + x];
	assert.equal(px(0, 0), 0x80, "top nibble is the second block; block 0 gets the low nibble");
	assert.equal(px(7, 7), 0xbf, "the 64-colour block is row-major (:559–565)");
	assert.equal(px(8, 0), 0x00, "0x0c paints a 2x2 block from one byte (:577–588)");
	assert.equal(px(9, 1), 0x00, "…all four pixels");
	assert.equal(px(8, 2), 0x04, "row pair 1 takes the next four bytes of the group");
	assert.equal(px(15, 7), 0x0f, "the 16th 2x2 block is the last byte of the group");
	assert.equal(px(0, 8), 0x2a, "0x0e fills the whole block (:626–639)");
	assert.equal(px(7, 15), 0x2a);
	assert.equal(px(8, 8), 0x11, "0x0f starts with P[y & 1] (:642–661)");
	assert.equal(px(9, 8), 0x22, "…then P[(y & 1) ^ 1]");
	assert.equal(px(8, 9), 0x22, "odd rows swap the pair");
	assert.equal(px(15, 15), 0x11);
	assert.equal(s.buffer[256], 0x00, "only the first back buffer was written");
});

// --- 5. the 16-bit decoder ------------------------------------------------

test("16-bit frame decode: the second-stream offset header plus opcodes 0x0b–0x0f (mvevideodec16.cpp:702–799)", () => {
	const s = new GstMveDemuxStream();
	s.width = 16;
	s.height = 16;
	s.buffer = new Uint8Array(2 * 16 * 16 * 2);
	s.back_buf1 = 0;
	s.back_buf2 = 256; // (guint16*) data + backBufSize/2 → 512 bytes → 256 pixels
	s.max_block_offset = ((s.height - 7) * s.width - 8) >>> 0;
	s.code_map = Uint8Array.from([0xcb, 0xfe]);

	const pixels = (base, count) =>
		Array.from({ length: count }, (_, i) => [...u16(base + i)]).flat();
	const data = Uint8Array.from([
		0x02,
		0x00, // the data2/len2 offset (mvevideodec16.cpp:709–714)
		...pixels(0x1000, 64), // 0x0b: 64 literal uint16 pixels
		...pixels(0x2000, 16), // 0x0c: sixteen 2x2 blocks
		...u16(0x3000), // 0x0e: one solid colour
		...u16(0x4001),
		...u16(0x4002), // 0x0f: dither pair
	]);

	assert.equal(ipvideo_decode_frame16(s, data, data.length), 0);

	const fbuf = new Uint16Array(s.buffer.buffer, 0, s.buffer.length >>> 1);
	const px = (x, y) => fbuf[y * 16 + x];
	assert.equal(px(0, 0), 0x1000, "PIXEL() reads little-endian uint16 (mvevideodec16.cpp:13)");
	assert.equal(px(7, 7), 0x103f);
	assert.equal(px(8, 0), 0x2000, "0x0c is one uint16 per 2x2 block (:595–615)");
	assert.equal(px(9, 1), 0x2000);
	assert.equal(px(8, 2), 0x2004);
	assert.equal(px(15, 7), 0x200f);
	assert.equal(px(0, 8), 0x3000, "0x0e is one solid uint16 (:655–673)");
	assert.equal(px(7, 15), 0x3000);
	assert.equal(px(8, 8), 0x4001, "0x0f dither (:677–698)");
	assert.equal(px(9, 8), 0x4002);
	assert.equal(px(8, 9), 0x4002);
	assert.equal(px(15, 15), 0x4001);
	assert.equal(fbuf[256], 0x0000, "only the first back buffer (pixels 0..255) was written");
});

// --- 6. motion-vector blocks and the offset guard -------------------------

test("ipvideo_copy_block strides by width and refuses bad offsets (mvevideodec8.cpp:24–46)", () => {
	const makeStream = () => {
		const s = new GstMveDemuxStream();
		s.width = 16;
		s.height = 16;
		s.buffer = new Uint8Array(2 * 16 * 16);
		s.back_buf1 = 0;
		s.back_buf2 = 128;
		s.max_block_offset = ((s.height - 7) * s.width - 8) >>> 0; // 136
		return s;
	};

	// opcode 0x02 with B = 0 → x = 8, y = 0 → copy the block 8 columns to the right.
	// The other three blocks are 0x0e (one solid colour) so only block 0 moves pixels.
	const copy = makeStream();
	copy.buffer.fill(0xab, 8, 16);
	copy.code_map = Uint8Array.from([0x02, 0xee]);
	assert.equal(ipvideo_decode_frame8(copy, Uint8Array.from([0x00, 0, 0, 0]), 4), 0);
	assert.equal(copy.buffer[0], 0xab, "row 0 was copied from frame + 8");
	assert.equal(copy.buffer[7], 0xab);
	assert.equal(copy.buffer[16], 0x00, "row 1 keeps its own data (stride = width)");

	const negative = captureLogs(() => {
		// opcode 0x03 with B = 0 → x = -8 → frame_offset < 0.
		const s = makeStream();
		s.code_map = Uint8Array.from([0x03]);
		return ipvideo_decode_frame8(s, Uint8Array.from([0x00]), 1);
	});
	assert.equal(negative.result, -1, "a negative block offset is refused");
	assert.ok(hasLog(negative.lines, LogLevel.ERROR, "frame offset < 0"));

	const above = captureLogs(() => {
		// opcode 0x05 with x = y = 127 → far past max_block_offset.
		const s = makeStream();
		s.code_map = Uint8Array.from([0x05]);
		return ipvideo_decode_frame8(s, Uint8Array.from([0x7f, 0x7f]), 2);
	});
	assert.equal(above.result, -1, "an offset past the limit is refused");
	assert.ok(hasLog(above.lines, LogLevel.ERROR, "frame offset above limit"));
});

// --- 7. the audio decoder and the audio chunk -----------------------------

test("ipaudio_uncompress: predictor, delta table, clamp and channel toggle (mveaudiodec.cpp:37–65)", () => {
	const mono = new Int16Array(4);
	assert.equal(
		ipaudio_uncompress(mono, 8, Uint8Array.from([0x00, 0x01, 0x20, 0x00, 0x20]), 1),
		4,
		"buf_len is in bytes and halved (:52–53)",
	);
	// predictor 0x0100 = 256, then +32, +0, +32 (delta_table indices 0x20, 0x00, 0x20)
	assert.deepEqual([...mono], [256, 288, 288, 320]);

	const stereo = new Int16Array(4);
	ipaudio_uncompress(stereo, 8, Uint8Array.from([0x00, 0x80, 0xff, 0x7f, 0xff, 0x00]), 2);
	// left -32768, right 32767, then left += delta_table[0xff] = -1 → clamped (:56–59)
	assert.deepEqual([...stereo], [-32768, 32767, -32768, 32767]);
});

test("InitializeAudio/QueueAudio: format parse, silence fill, audioSize bytes fed (MVEPlayer.cpp:112–141,346–393)", () => {
	const { player, fed } = makePlayer();
	player.str = streamOf([0x00, 0x00, ...u16(0x0003), ...u16(11025), ...u32(1024)]);
	assert.equal(player.initializeAudio(1), FrameResult.OK);
	assert.equal(player.audioFormat.channels, 2);
	assert.equal(player.audioFormat.bits, 16);
	assert.equal(player.audioFormat.sampleRate, 11025);
	assert.equal(player.audioCompressed, false, "MVE_AUDIO_COMPRESSED is not set");
	assert.equal(player.audioLoadBuffer.length, 1024);

	// audio-silence segment: 6 header bytes, streamMask has the default stream,
	// audioSize 8, and no payload (dataSize = 0).
	player.str = streamOf([0x00, 0x00, ...u16(0x0001), ...u16(8)]);
	assert.equal(player.queueAudio(true, 6), FrameResult.OK);
	assert.equal(fed.length, 1, "the stream handle was fed once (:390)");
	assert.equal(fed[0].bytes.length, 8, "audioSize bytes, not dataSize");
	assert.deepEqual([...fed[0].bytes], [0, 0, 0, 0, 0, 0, 0, 0], "silence is a zero fill (:369)");
	assert.equal(fed[0].format.sampleRate, 11025, "the parsed format travels with the data");
});

// --- 8. timing / pacing ---------------------------------------------------

test("pacing: computeWaitUsec and the DecodeFrame sleep (MVEPlayer.cpp:65–110)", () => {
	assert.equal(computeWaitUsec(42_000, 5_000, 2_000), 35_000);
	assert.equal(computeWaitUsec(1_000, 5_000, 2_000), -6_000, "an overrun stays negative");

	const slept = [];
	const clock = [1_000, 1_500, 2_000, 3_000]; // copy 500 us, decode 1000 us
	const { player } = makePlayer({
		getMicroseconds: () => clock.shift() ?? 4_000,
		sleep: (us) => slept.push(us),
	});
	player.duration = 40_000;
	player.framePos = 1; // skip the first ProcessChunksForFrame (:67)
	player.str = streamOf(chunk([segment(0x07, 0, [])])); // MVE_OC_PLAY_VIDEO → END_OF_FRAME

	const captured = captureLogs(() => player.decodeFrame(undefined));
	assert.equal(captured.result, true, "the frame is presented");
	assert.equal(player.framePos, 2, "framePos advances per presented frame (:82)");
	assert.deepEqual(slept, [38_500], "duration − decode − copy (MVEPlayer.cpp:94–96)");
	assert.ok(
		hasLog(captured.lines, LogLevel.WARNING, "no video buffer seam"),
		"a headless run says the frame was not presented (rule 12)",
	);
});

// --- 9. bounded loops: the guards refuse instead of running away ----------

test("malformed input is refused, never looped over (rule 21 guards)", () => {
	const captured = captureLogs(() => {
		const results = {};

		// A code map too short for the frame: 2 blocks need 1 byte, give 0.
		const short = new GstMveDemuxStream();
		short.width = 16;
		short.height = 16;
		short.buffer = new Uint8Array(2 * 16 * 16);
		short.code_map = new Uint8Array(0);
		results.codeMap8 = ipvideo_decode_frame8(short, Uint8Array.from([0]), 1);
		results.codeMap16 = ipvideo_decode_frame16(short, Uint8Array.from([0x02, 0x00]), 2);

		// A second-stream offset past the payload (16-bit only).
		const off = new GstMveDemuxStream();
		off.width = 8;
		off.height = 8;
		off.buffer = new Uint8Array(2 * 8 * 8 * 2);
		off.code_map = Uint8Array.from([0x0e]);
		results.badOffset = ipvideo_decode_frame16(off, Uint8Array.from([0xff, 0x00]), 2);

		// A segment bigger than MAX_SEGMENTSIZE.
		const { player } = makePlayer();
		player.str = streamOf([...u16(4 + 8), 0x00, 0x00, ...u16(65_001), 0x0c, 0x00]);
		results.segment = player.processChunk();

		// A chunk header whose segments run past the end of the stream.
		const truncated = makePlayer().player;
		truncated.str = streamOf([...u16(40), 0x00, 0x00, ...u16(20), 0x0c, 0x00]);
		results.truncated = truncated.processChunk();

		// An audio segment whose audioSize does not fit the load buffer.
		const audio = makePlayer().player;
		audio.str = streamOf([0x00, 0x00, ...u16(0x0001), ...u16(9000)]);
		results.audioTooBig = audio.queueAudio(true, 6);

		return results;
	});

	assert.equal(captured.result.codeMap8, -1);
	assert.equal(captured.result.codeMap16, -1);
	assert.equal(captured.result.badOffset, -1);
	assert.equal(captured.result.segment, FrameResult.ERROR);
	assert.equal(captured.result.truncated, FrameResult.ERROR);
	assert.equal(captured.result.audioTooBig, FrameResult.ERROR);

	assert.ok(hasLog(captured.lines, LogLevel.ERROR, "code map exhausted"), "both decoders say so");
	assert.ok(hasLog(captured.lines, LogLevel.ERROR, "second stream offset"));
	assert.ok(hasLog(captured.lines, LogLevel.ERROR, "exceeds 65000"));
	assert.ok(hasLog(captured.lines, LogLevel.ERROR, "do not fit the"));
});

// --- 10. the optional host seams must not be silent ----------------------

test("a missing sleep/video seam logs once instead of vanishing (rule 12)", () => {
	const captured = captureLogs(() => {
		const { player } = makePlayer({ getMicroseconds: () => 0 });
		player.wait(10_000); // no services.sleep
		player.wait(10_000); // log once, not per frame
		player.copyFrame(undefined); // no video buffer
		player.copyFrame(undefined);
		return player;
	});
	const warnings = captured.lines.filter((m) => m.level === LogLevel.WARNING);
	assert.equal(
		warnings.filter((m) => m.message.includes("no sleep seam")).length,
		1,
		"the missing sleep seam is logged exactly once",
	);
	assert.equal(
		warnings.filter((m) => m.message.includes("no video buffer seam")).length,
		1,
		"the missing video seam is logged exactly once",
	);
});
