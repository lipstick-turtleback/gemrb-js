// SPDX-License-Identifier: GPL-2.0-or-later
// Pins presentation/movies.md §4–5: the MVE container walk (MVEPlayer.cpp:203–244),
// the segment table (:237–278), the create-timer duration (:280–294), the video-mode
// size (:296–307) and DecodeFrame's pacing (:55–96) on a synthetic 26-byte-signature
// buffer — three blocks plus one frame. Every number is hand-computed below.
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryStream } from "../../../packages/engine/src/core/Streams/MemoryStream.js";
import {
	computeWaitUsec,
	FrameResult,
	MVEPlayer,
} from "../../../packages/engine/src/plugins/MVEPlayer/MVEPlayer.js";
import {
	MVE_OC_CREATE_TIMER,
	MVE_OC_END_OF_CHUNK,
	MVE_OC_END_OF_STREAM,
	MVE_OC_PLAY_VIDEO,
	MVE_OC_VIDEO_MODE,
} from "../../../packages/engine/src/plugins/MVEPlayer/mve.js";

// "Interplay MVE File" + 0x1a 0x00 0x1a 0x00 0x00 0x01 0x11 0x33 — 18 + 8 = 26 bytes.
const SIGNATURE = [
	...Array.from("Interplay MVE File", (c) => c.charCodeAt(0)),
	0x1a,
	0x00,
	0x1a,
	0x00,
	0x00,
	0x01,
	0x11,
	0x33,
];
const u16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const u32 = (v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
const segment = (type, payload = [], version = 0) => [
	...u16(payload.length),
	type,
	version,
	...payload,
];
/** A chunk header is FOUR bytes: a uint16 segment-byte count, then two ignored bytes. */
const chunk = (...segments) => {
	const body = segments.flat();
	return [...u16(body.length), 0xaa, 0xbb, ...body];
};
const file = (...chunks) => Uint8Array.from([...SIGNATURE, ...chunks.flat()]);
const timer = (rate, subdiv) => [...u32(rate), ...u16(subdiv)];
const videoMode = (w, h) => [...u16(w), ...u16(h), 0x00, 0x00];

const makePlayer = (services = {}) =>
	new MVEPlayer({
		audioDriver: { createStreamable: () => ({ feed() {} }) },
		...services,
	});

test("the container signature is 26 bytes, so a 20-byte prefix is refused", () => {
	const setup = chunk(segment(MVE_OC_END_OF_CHUNK));
	const player = makePlayer();
	assert.equal(player.import(file(setup, setup)), true);
	const short = makePlayer();
	assert.equal(short.import(Uint8Array.from(SIGNATURE.slice(0, 20))), false);
	const wrong = makePlayer();
	const bytes = file(setup, setup);
	bytes[0] = 0x00;
	assert.equal(wrong.import(bytes), false);
	// Two setup chunks are required: a signature alone is not a movie.
	assert.equal(makePlayer().import(Uint8Array.from(SIGNATURE)), false);
});

test("a chunk walks its segments by 4 + size and ignores the header's two pad bytes", () => {
	const player = makePlayer();
	// Three blocks: the timer (6 payload bytes), the video mode (6), the chunk end (0).
	const movie = file(
		chunk(
			segment(MVE_OC_CREATE_TIMER, timer(1000, 20)),
			segment(MVE_OC_VIDEO_MODE, videoMode(8, 8)),
			segment(MVE_OC_END_OF_CHUNK),
		),
		chunk(segment(MVE_OC_END_OF_CHUNK)),
	);
	assert.equal(player.import(movie), true);
	assert.equal(player.duration, 20000); // 1000 * 20 microseconds
	assert.deepEqual({ w: player.movieSize.w, h: player.movieSize.h }, { w: 8, h: 8 });
	// A segment whose size exceeds MAX_SEGMENTSIZE (65 000, MVEPlayer.cpp:27) is refused.
	const oversized = file(
		chunk([...u16(65001), MVE_OC_CREATE_TIMER, 0x00]),
		chunk(segment(MVE_OC_END_OF_CHUNK)),
	);
	assert.equal(makePlayer().import(oversized), false);
});

test("the segment table: 0x02 timer, 0x0a video mode, 0x00 movie end, 0x07 frame end", () => {
	const dispatch = (payload, size, type, version = 0) => {
		const player = makePlayer();
		player.str = new MemoryStream("segment", Uint8Array.from(payload));
		return { player, result: player.processSegment(size, type, version) };
	};
	assert.equal(dispatch([], 0, MVE_OC_END_OF_STREAM).result, FrameResult.END_OF_MOVIE);
	assert.equal(dispatch([], 0, MVE_OC_PLAY_VIDEO).result, FrameResult.END_OF_FRAME);
	const timerCase = dispatch(timer(250, 8), 6, MVE_OC_CREATE_TIMER);
	assert.equal(timerCase.result, FrameResult.OK);
	assert.equal(timerCase.player.duration, 2000);
	const modeCase = dispatch(videoMode(640, 480), 6, MVE_OC_VIDEO_MODE);
	assert.equal(modeCase.result, FrameResult.OK);
	assert.deepEqual(
		{ w: modeCase.player.movieSize.w, h: modeCase.player.movieSize.h },
		{
			w: 640,
			h: 480,
		},
	);
	// Ignored types consume their payload and report OK: 0x01 chunk end, 0x13, unknown 0x99.
	for (const type of [MVE_OC_END_OF_CHUNK, 0x13, 0x99]) {
		const skipped = dispatch([1, 2, 3, 4], 4, type);
		assert.equal(skipped.result, FrameResult.OK, `type 0x${type.toString(16)}`);
		assert.equal(skipped.player.str.Pos, 4);
	}
	// A timer segment shorter than its six-byte body cannot be read.
	assert.equal(
		dispatch(timer(7, 13).slice(0, 5), 5, MVE_OC_CREATE_TIMER).result,
		FrameResult.ERROR,
	);
});

test("the frame duration is timerRate times timerSubdiv", () => {
	for (const [rate, subdiv] of [
		[1000, 20],
		[7, 13],
		[0, 20],
	]) {
		const player = makePlayer();
		player.str = new MemoryStream("timer", Uint8Array.from(timer(rate, subdiv)));
		assert.equal(player.processSegment(6, MVE_OC_CREATE_TIMER, 0), FrameResult.OK);
		assert.equal(player.duration, rate * subdiv);
	}
});

test("DecodeFrame presents the ready frame, pulls the next, sleeps the remainder, then ends", () => {
	// Clocks: t0 copy start, t1 copy end (3 µs), t2 decode start, t3 decode end (4 µs).
	const times = [0, 3, 10, 14];
	const slept = [];
	const copied = [];
	const player = makePlayer({
		getMicroseconds: () => times.shift() ?? 14,
		sleep: (us) => slept.push(us),
	});
	const buffer = { size: () => ({ w: 8, h: 8 }), copyPixels: () => copied.push(1) };
	const movie = file(
		chunk(segment(MVE_OC_CREATE_TIMER, timer(1000, 20)), segment(MVE_OC_END_OF_CHUNK)),
		chunk(segment(MVE_OC_END_OF_CHUNK)),
		chunk(segment(MVE_OC_PLAY_VIDEO)),
		chunk(segment(MVE_OC_END_OF_STREAM)),
	);
	assert.equal(player.import(movie), true);
	assert.equal(player.decodeFrame(buffer), true);
	assert.equal(copied.length, 1);
	assert.deepEqual(slept, [19993]); // 20000 - (14 - 10) - (3 - 0)
	assert.equal(computeWaitUsec(20000, 4, 3), 19993);
	assert.equal(player.framePos, 1);
	// END_OF_STREAM was read while decoding frame 2, so the next call ends before sleeping.
	assert.equal(player.decodeFrame(buffer), false);
	assert.equal(copied.length, 2);
	assert.deepEqual(slept, [19993]);
});

test("a zero-duration frame asks for no sleep at all", () => {
	const player = makePlayer({
		getMicroseconds: () => 0,
		sleep: (us) => assert.fail(`slept ${us}`),
	});
	const movie = file(
		chunk(segment(MVE_OC_CREATE_TIMER, timer(0, 20)), segment(MVE_OC_END_OF_CHUNK)),
		chunk(segment(MVE_OC_END_OF_CHUNK)),
		chunk(segment(MVE_OC_PLAY_VIDEO)),
		chunk(segment(MVE_OC_END_OF_STREAM)),
	);
	assert.equal(player.import(movie), true);
	assert.equal(player.decodeFrame(), true); // wait() refuses a non-positive duration
	assert.equal(player.decodeFrame(), false);
});
