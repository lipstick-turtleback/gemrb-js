// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-14 batch B3 — the two gameplay P2s of docs/engine/archive/audits/audit-parity-wave14-2026-12-05.md:
//   S2-02: MoviePlayer::Play never installed the MoviePlayerControls overlay it builds
//          (MoviePlayer.cpp:41–45,73,94 + MoviePlayer.h:104–122), so a running movie
//          could not be skipped: no key and no click reached OnKeyPress/OnMouseDown.
//   S6-01: ActionsWindow's shift-cast handed PrepareSpontaneousCast the spell's book-type
//          *mask* instead of its *index* (GUIScript.cpp:11148–11172 shifts it itself;
//          ActionsWindow.py:1117 passes Spell['BookType'], the unshifted index).

import assert from "node:assert/strict";
import test from "node:test";
import {
	addLogWriter,
	removeLogWriter,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { EventType, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { Window } from "../src/core/GUI/Window.js";
import { MoviePlayer, MoviePlayerControls } from "../src/core/MoviePlayer.js";

/** A decoder that plays `total` frames and then reports the end (:81). */
class CountingMovie extends MoviePlayer {
	constructor(services, total = 2) {
		super(services);
		this.total = total;
		this.frames = 0;
	}
	decodeFrame(buffer) {
		this.frames++;
		assert.ok(buffer !== undefined, "the pushed drawing buffer is handed to the decoder (:80)");
		return this.frames < this.total;
	}
}

function key(kc) {
	return { type: EventType.KeyDown, keycode: kc };
}

test("MoviePlayer::Play installs the control overlay and removes it afterwards (MoviePlayer.cpp:41–45,94)", () => {
	const win = new Window(new Region(0, 0, 640, 480));
	const seen = [];
	const mp = new CountingMovie({ video: { drawingBuffer: {} } }, 2);
	mp.services.video.swapBuffers = () => {
		// Window is a ScrollView: Window::AddSubviewInFrontOfView forwards to the
		// content view (ScrollView.js:279–281), so the overlay lands there.
		const overlay = win.contentView.subViews.find((v) => v instanceof MoviePlayerControls);
		seen.push({
			overlay,
			focused: win.focusedView(),
			frame: overlay ? { w: overlay.frame.w, h: overlay.frame.h } : null,
		});
		return seen.length < 2 ? 0 : -1;
	};
	mp.play(win);

	assert.equal(seen.length, 2, "two frames played");
	assert.ok(seen[0].overlay, "the MoviePlayerControls view is a subview of the movie window");
	assert.deepEqual(seen[0].frame, { w: 640, h: 480 }, "SetFrameSize(win->Dimensions()) (:44)");
	assert.equal(
		seen[0].focused,
		seen[0].overlay,
		"SubviewAdded focuses the first subview — the comment says MoviePlayer relies on it (Window.cpp:88–89)",
	);
	assert.equal(
		win.contentView.subViews.includes(seen[0].overlay),
		false,
		"the overlay is removed when Play returns (:94)",
	);
	assert.equal(win.focusedView(), null, "removing the focused subtree clears the window focus");
});

test("'s' toggles the subtitles and any other key stops the movie from inside Play (MoviePlayer.cpp:41–94)", () => {
	const win = new Window(new Region(0, 0, 320, 200));
	const mp = new CountingMovie({ video: { drawingBuffer: {} } }, 99);
	mp.setSubtitles({}); // SubtitlesEnabled() also needs SetSubtitles (MoviePlayer.cpp:21)
	let stillPlaying = null;
	mp.services.video.swapBuffers = () => {
		if (mp.frames === 1) win.dispatchEvent(key(115)); // 's'
		stillPlaying = mp.isPlayingNow();
		return -1; // GEM_ERROR: one frame is enough to prove the arm
	};
	mp.play(win);
	assert.equal(mp.subtitlesEnabled(), true, "the controls' key handler re-enabled the subtitles");
	assert.equal(stillPlaying, true, "a subtitle toggle does not stop playback");

	// Any other key stops: the loop ends through the overlay, not through the decoder.
	const win2 = new Window(new Region(0, 0, 320, 200));
	const mp2 = new CountingMovie({ video: { drawingBuffer: {} } }, 99);
	let dispatched = false;
	mp2.services.video.swapBuffers = () => {
		if (!dispatched) {
			dispatched = true;
			win2.dispatchEvent(key(27)); // ESC/anything else
		}
		return 0; // GEM_OK
	};
	mp2.play(win2);
	assert.equal(dispatched, true);
	assert.equal(mp2.isPlayingNow(), false, "a non-'s' key stopped the movie (MoviePlayer.cpp:137)");
	assert.equal(
		mp2.frames,
		1,
		"playback ended on the frame the key arrived, not by decoding to the end",
	);
});

test("a mouse press over the movie stops it (MoviePlayer.h:116–120)", () => {
	const win = new Window(new Region(0, 0, 320, 200));
	const mp = new CountingMovie({ video: { drawingBuffer: {} } }, 99);
	let dispatched = false;
	mp.services.video.swapBuffers = () => {
		if (!dispatched) {
			dispatched = true;
			win.dispatchEvent({
				type: EventType.MouseDown,
				pos: new Point(10, 10),
				button: GEM_MB.ACTION,
			});
		}
		return 0; // GEM_OK
	};
	mp.play(win);
	assert.equal(dispatched, true);
	assert.equal(
		mp.isPlayingNow(),
		false,
		"the click was absorbed by the controls and stopped playback",
	);
	assert.equal(mp.frames, 1);
});

test("a windowless play still decodes but logs the unreachable controls (rule 12)", () => {
	const mp = new CountingMovie({ video: { drawingBuffer: {} } }, 2);
	mp.services.video.swapBuffers = () => 0; // GEM_OK: the decoder ends the loop, not the driver
	// Capture the line the title promises (wave-15 W15-35: the case used to pass on the
	// pre-fix player because it never looked at the log).
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	try {
		mp.play({}); // the headless host shape: no window at all
	} finally {
		removeLogWriter(writer);
	}
	assert.equal(mp.frames, 2, "frames still decode");
	assert.equal(mp.isPlayingNow(), false);
	assert.equal(
		lines.filter((l) => l.includes("key/mouse skips are unreachable")).length,
		1,
		`one warning names the unreachable controls — ${lines.join(" | ")}`,
	);
});
