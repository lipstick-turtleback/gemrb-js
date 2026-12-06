// Batch 47 MoviePlayer (round 423, partial): the playback state machine,
// subtitle toggling, frame timer (frameskip), and key controls. The blocking
// Play loop / DecodeFrame codec / buffer rendering are the host video seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { MoviePlayer, MoviePlayerControls, SubtitleSet } from "../src/index.js";

test("subtitle state (MoviePlayer.cpp:13–26)", () => {
	const mp = new MoviePlayer();
	assert.equal(mp.subtitlesEnabled(), false);
	mp.setSubtitles({ renderInBuffer: () => {} });
	assert.equal(mp.subtitlesEnabled(), false, "not enabled yet");
	mp.enableSubtitles(true);
	assert.equal(mp.subtitlesEnabled(), true);
	mp.enableSubtitles(false);
	assert.equal(mp.subtitlesEnabled(), false);
});

test("Stop clears playing + fade (MoviePlayer.cpp:94–99)", () => {
	const wm = { FadeColor: { a: 255 } };
	const mp = new MoviePlayer({ windowManager: wm });
	mp.isPlaying = true;
	mp.stop();
	assert.equal(mp.isPlayingNow(), false);
	assert.equal(wm.FadeColor.a, 0);
});

test("timer_wait frameskip accounting (MoviePlayer.cpp:110–121)", () => {
	let slept = null;
	const mp = new MoviePlayer({ getMicroseconds: () => 100, sleep: (us) => (slept = us) });
	mp.lastTime = 0;
	mp.timerWait(30);
	assert.equal(mp.video_frameskip, 3, "100us / 30us frame → 3 skips");
	assert.equal(slept, 20, "remaining 20us");
	assert.equal(mp.lastTime, 100, "timer restarted");
});

test("Play loop decodes until end (MoviePlayer.cpp:33–92)", () => {
	let frames = 0;
	const mp = new MoviePlayer({ video: { swapBuffers: () => true } });
	mp.decodeFrame = () => {
		frames++;
		return frames < 3; // end on the 3rd
	};
	mp.play({});
	assert.equal(frames, 3);
	assert.equal(mp.isPlayingNow(), false, "stopped at end");
});

test("MoviePlayerControls key handling (MoviePlayer.cpp:122–136)", () => {
	const mp = new MoviePlayer();
	mp.setSubtitles({});
	const controls = new MoviePlayerControls(mp);
	controls.onKeyPress({ keycode: 115 }); // 's' → toggle subtitles
	assert.equal(mp.subtitlesEnabled(), true);
	mp.isPlaying = true;
	controls.onKeyPress({ keycode: 27 }); // other → stop
	assert.equal(mp.isPlayingNow(), false);
});

// ── SubtitleSet ─────────────────────────────────────────────────────────────

test("SubtitleSet RenderInBuffer renders at/after the next frame (MoviePlayer.h:50–56)", () => {
	const printed = [];
	const font = { print: (_rect, str, flags, _colors) => printed.push([str, flags]) };
	const subs = new SubtitleSet(font);
	subs.nextSubtitleFrame = () => 10;
	subs.subtitleAtFrame = (f) => `line ${f}`;
	let cleared = 0;
	const buffer = { clear: () => cleared++, size: () => ({ w: 100, h: 50 }) };
	subs.renderInBuffer(buffer, 5);
	assert.equal(cleared, 0, "before next frame → no render");
	subs.renderInBuffer(buffer, 10);
	assert.equal(cleared, 1);
	assert.equal(printed[0][0], "line 10");
	assert.equal(printed[0][1], 0x01 | 0x20, "center|middle align");
});
