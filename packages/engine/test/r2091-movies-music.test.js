// SPDX-License-Identifier: GPL-2.0-or-later
// Round r2091 — movies and the two GUIScript movie/music bindings (first sweep of the area).
//
//  MOVIE-1  MVEPlayer.cpp:187/:419 — CopyFrame presents `gstData.back_buf1`, and RenderFrame
//           swaps the two halves on every delta frame, so the presented pixels must follow
//           the live half rather than a view pinned at byte 0.
//  MOVIE-2  GUIScript.cpp:4216–4220 — `GemRB.PlayMovie`'s played-once gate and its `flag`.
//  MOVIE-3  MoviePlayer.cpp:96–101 — Stop() clears the window manager's fade so an early skip
//           leaves no black screen (the port field is `fadeColor`, WindowManager.js:116).
//  M2       GUIScript.cpp:3841–3846 — `GemRB.SoftEndPL` is `MusicMgr::End()`.

import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { playMovieBinding } from "../src/core/Interface.js";
import { MoviePlayer } from "../src/core/MoviePlayer.js";
import { BufferFormat } from "../src/core/Video/Video.js";
import { installPythonBindings } from "../src/plugins/GUIScript/GUIScript.js";
import { GstMveDemuxStream } from "../src/plugins/MVEPlayer/gstmvedemux.js";
import { MVEPlayer } from "../src/plugins/MVEPlayer/MVEPlayer.js";

// --- MOVIE-1 ---------------------------------------------------------------

/** A video-back-buffer seam that records the pixel plane it was handed. */
function fakeVideoBuffer(w, h) {
	return {
		seen: [],
		size: () => ({ w, h }),
		copyPixels(region, pixels) {
			this.seen.push({ region, pixels });
		},
	};
}

/** A 16x8 MVE video setup: 2x1 blocks of 8x8, `format` 0 = RGBPAL8, >0 = RGB555. */
function setupVideo(player, format) {
	player.gstData.width = 16;
	player.gstData.height = 8;
	player.movieFormat = format;
	const backBufSize = 2 * 16 * 8 * (format === BufferFormat.RGB555 ? 2 : 1);
	player.videoBackBuffer = new Uint8Array(backBufSize);
	player.gstData.buffer = player.videoBackBuffer;
	player.gstData.back_buf1 = 0;
	player.gstData.back_buf2 = Math.trunc(backBufSize / 2 / 2);
}

test("MOVIE-1: copyFrame presents the half back_buf1 points at (MVEPlayer.cpp:187,419)", () => {
	const player = new MVEPlayer({ audioDriver: { createStreamable: () => null } });
	setupVideo(player, BufferFormat.RGBPAL8);
	const halfBytes = 16 * 8;
	// Mark each half with its own byte, as the decoders would.
	player.videoBackBuffer.fill(0xaa, 0, halfBytes);
	player.videoBackBuffer.fill(0xbb, halfBytes, halfBytes * 2);

	const target = fakeVideoBuffer(16, 8);
	player.copyFrame(target);
	assert.equal(target.seen.length, 1);
	assert.equal(target.seen[0].pixels[0], 0xaa, "first frame: half A");

	// RenderFrame's MVE_VIDEO_DELTA_FRAME arm swaps the halves (MVEPlayer.cpp:419–423).
	const temp = player.gstData.back_buf1;
	player.gstData.back_buf1 = player.gstData.back_buf2;
	player.gstData.back_buf2 = temp;
	player.copyFrame(target);
	assert.equal(target.seen.length, 2);
	assert.equal(target.seen[1].pixels[0], 0xbb, "after the swap: half B, not the stale half A");
});

test("MOVIE-1: the same law holds for the RGB555 plane (MVEPlayer.cpp:187)", () => {
	const player = new MVEPlayer({ audioDriver: { createStreamable: () => null } });
	setupVideo(player, BufferFormat.RGB555);
	const pixelsPerHalf = 16 * 8;
	const view = new Uint16Array(player.videoBackBuffer.buffer);
	view.fill(0x1111, 0, pixelsPerHalf);
	view.fill(0x2222, pixelsPerHalf, pixelsPerHalf * 2);

	const target = fakeVideoBuffer(16, 8);
	player.copyFrame(target);
	assert.equal(target.seen[0].pixels[0], 0x1111, "half A");

	player.gstData.back_buf1 = player.gstData.back_buf2;
	player.copyFrame(target);
	assert.equal(target.seen[1].pixels[0], 0x2222, "half B after the swap");
});

// --- MOVIE-2 ---------------------------------------------------------------

test("MOVIE-2: PlayMovie plays a marked movie once and honours the flag (GUIScript.cpp:4216–4220)", () => {
	const dict = new Map([["CREDITS", 1]]);
	const calls = [];
	const play = (ref) => {
		calls.push(ref);
		dict.set(ref, 1); // Interface.playMovie's marker (Interface.cpp:2244–2246)
		return 0;
	};
	const dictionary = { get: (name, fallback) => dict.get(name) ?? fallback };

	assert.equal(
		playMovieBinding(dictionary, "CREDITS", 0, play),
		1,
		"already seen → answers the marker",
	);
	assert.deepEqual(calls, [], "…and does not play");

	assert.equal(playMovieBinding(dictionary, "CREDITS", 1, play), 0, "flag forces one replay");
	assert.deepEqual(calls, ["CREDITS"]);

	assert.equal(playMovieBinding(dictionary, "CREDITS", 0, play), 1, "the replay re-marked it");
	assert.equal(playMovieBinding(dictionary, "INTRO", 0, play), 0, "an unmarked movie plays");
	assert.deepEqual(calls, ["CREDITS", "INTRO"]);
});

// --- MOVIE-3 ---------------------------------------------------------------

test("MOVIE-3: Stop clears the window manager's fade (MoviePlayer.cpp:96–101)", () => {
	const wm = { fadeColor: new Color(0, 0, 0, 0) };
	wm.fadeColor.a = 0xff; // a movie skipped while the screen was faded to black
	const player = new MoviePlayer({ windowManager: wm });
	player.isPlaying = true;
	player.stop();
	assert.equal(player.isPlaying, false);
	assert.equal(wm.fadeColor.a, 0, "the fade is cleared, not left black");

	// Without the seam the call is simply a no-op — it must not throw (a missing host seam).
	const bare = new MoviePlayer({});
	bare.isPlaying = true;
	assert.doesNotThrow(() => bare.stop());
	assert.equal(bare.isPlaying, false);
});

// --- M2 --------------------------------------------------------------------

test("M2: SoftEndPL reaches MusicMgr::End (GUIScript.cpp:3841–3846)", () => {
	const calls = [];
	const svc = { softEndPL: () => calls.push("end") };
	installPythonBindings(svc);
	assert.equal(typeof svc.SoftEndPL, "function", "the binding is installed from the alias table");
	svc.SoftEndPL();
	assert.deepEqual(calls, ["end"], "it calls the music seam, it is not a no-op");
});
