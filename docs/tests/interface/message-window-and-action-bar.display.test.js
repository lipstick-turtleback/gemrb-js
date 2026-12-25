// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/interface/message-window-and-action-bar.md,
// § "Drawing and clipping" — the display clipping law as it stands after r2324 retired the
// per-pane canvas display.
//
// The page used to require a host `video.resize(w, h)` per pane. That seam is gone, and the
// law that remains is the oracle's: `Video::ClippedDrawingRect` intersects the destination
// with the screen clip (`Video.cpp:54–69`); `Video::SetScreenClip(NULL)` resets the clip to
// the whole screen (`Video.cpp:148–158`), which is what `CreateDisplay` does on success
// (`Video.cpp:39–52`). The clipping arithmetic itself is pinned at the engine level
// (`packages/engine/test/batch52-video.test.js:53–66`); what this file pins is the page's
// claim about the *seam*: one display at the video mode, no resize member to call, and the
// clip as the only thing that narrows a blit — an engine call, never a host one.

import assert from "node:assert/strict";
import test from "node:test";
import { Region, Size } from "../../../packages/engine/src/core/Region.js";
import { Video } from "../../../packages/engine/src/core/Video/Video.js";

/** A Video at the port's video mode (apps/game/main.js:382–390: 1080×768, one display). */
function makeVideo() {
	const v = new Video();
	v.screenSize = new Size(1024, 768);
	v.setScreenClip(null);
	return v;
}

test("one display at the video mode, and the seam exposes no resize", () => {
	const v = makeVideo();
	const clip = v.getScreenClip(); // Video.cpp:46 — CreateDisplay resets the clip on success
	assert.deepEqual([clip.x, clip.y, clip.w, clip.h], [0, 0, 1024, 768]);
	// The retired per-pane design needed `video.resize(w, h)`. Nothing on the engine seam
	// provides one; a pane that "grows" is a CHU frame change inside this same buffer.
	assert.equal("resize" in v, false, "no per-pane resize seam");
	assert.equal(typeof v.resize, "undefined");
});

test("a blit is clipped to the screen clip, and a blit wholly outside it draws nothing", () => {
	const v = makeVideo();
	// A pane whose authored frame runs past the mode: only the part inside survives.
	const over = v.clippedDrawingRect(new Region(1000, 700, 64, 100));
	assert.deepEqual([over.x, over.y, over.size.w, over.size.h], [1000, 700, 24, 68]);
	// Wholly outside: a zero-size rect, which every blit wrapper skips.
	const gone = v.clippedDrawingRect(new Region(1100, 800, 10, 10));
	assert.equal(gone.size.w, 0);
	assert.equal(gone.size.h, 0);
});

test("a narrower clip is setScreenClip, not a resize: outside blits drop, and null restores the mode", () => {
	const v = makeVideo();
	// The message pane authored at the bottom of the mode: a blit above it is inside the
	// screen but outside the clip — exactly the case the old paragraph blamed on a stale
	// display height.
	v.setScreenClip(new Region(0, 500, 300, 268));
	const pane = v.getScreenClip();
	assert.deepEqual([pane.x, pane.y, pane.w, pane.h], [0, 500, 300, 268]);
	const above = v.clippedDrawingRect(new Region(0, 0, 10, 10));
	assert.equal(above.size.w, 0, "inside the mode, outside the clip → dropped");
	// Resetting the clip is the engine's call, and it restores the whole mode.
	v.setScreenClip(null);
	const restored = v.clippedDrawingRect(new Region(0, 0, 10, 10));
	assert.deepEqual([restored.x, restored.y, restored.size.w, restored.size.h], [0, 0, 10, 10]);
	// A clip may also be copied verbatim rather than intersected (toScreen false,
	// Video.cpp:154–155); the blit clip still applies on top of it.
	v.setScreenClip(new Region(5000, 5000, 10, 10), false);
	assert.deepEqual([v.getScreenClip().x, v.getScreenClip().y], [5000, 5000]);
	assert.equal(v.clippedDrawingRect(new Region(0, 0, 10, 10)).size.w, 0);
});
