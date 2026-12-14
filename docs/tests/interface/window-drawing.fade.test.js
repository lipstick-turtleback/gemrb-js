// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/window-drawing.md § "Window / WindowManager
// composition": the frame's composition order. The fade is a full-screen BLENDED rect drawn
// directly over the game window and BELOW every CHU window (`WindowManager.cpp:634–649`:
// `gameWin->Draw()` then `if (FadeColor.a > 0) DrawRect(screen, FadeColor, true, BLENDED)`
// inside the visible branch), and an empty window stack draws nothing at all (`:629–631`).

import assert from "node:assert/strict";
import test from "node:test";

import { Window } from "../../../packages/engine/src/core/GUI/Window.js";
import { WindowManager } from "../../../packages/engine/src/core/GUI/WindowManager.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";

/** Recording video that keeps one ordered log of the calls a composition makes. */
function recordingVideo(w = 100, h = 100) {
	const video = {
		screenSize: { w, h },
		screenClip: new Region(0, 0, w, h),
		events: [],
		setScreenClip(clip) {
			video.screenClip = clip ? new Region(clip) : new Region(0, 0, w, h);
		},
		blitSprite() {},
		drawRect(rgn, color, fill = false, flags = 0) {
			video.events.push({ kind: "rect", rgn: new Region(rgn), color, fill, flags });
		},
		createBuffer(rect) {
			const buffer = {
				rect: new Region(rect),
				origin: () => new Point(buffer.rect.x, buffer.rect.y),
				setOrigin(p) {
					buffer.rect.x = p.x;
					buffer.rect.y = p.y;
				},
				clear() {
					video.events.push({ kind: "clear", buffer });
				},
			};
			return buffer;
		},
		destroyBuffer() {},
		pushDrawingBuffer(b) {
			video.events.push({ kind: "push", buffer: b });
		},
		popDrawingBuffer() {},
		blitVideoBuffer(buffer, p, flags) {
			video.events.push({ kind: "blitBuffer", buffer, flags });
		},
	};
	return video;
}

/** A game window that only records that it drew. */
function fakeGameWin(video, tag) {
	return {
		frame: new Region(0, 0, 100, 100),
		setFrame(r) {
			this.frame = new Region(r);
		},
		isVisible: () => true,
		draw() {
			video.events.push({ kind: tag });
		},
		dropScaleBuffer() {},
		useScaleBuffer() {},
	};
}

const kinds = (video) => video.events.map((e) => e.kind);

test("the fade is drawn over the game window and below every CHU window (WindowManager.cpp:634–649)", () => {
	const video = recordingVideo();
	const wm = new WindowManager();
	wm.services = {};
	wm.gameWin = fakeGameWin(video, "game");
	wm.fadeColor = new Color(0, 0, 0, 255);

	const win = new Window(new Region(10, 10, 40, 40));
	win.backgroundColor = new Color(1, 2, 3, 255);
	wm.windows.push(win);

	wm.drawWindows(video);
	const order = kinds(video);
	const gameAt = order.indexOf("game");
	const fadeAt = video.events.findIndex(
		(e) => e.kind === "rect" && e.flags === BlitFlags.BLENDED && e.rgn.w === 100,
	);
	const windowAt = video.events.findIndex((e) => e.kind === "rect" && e.fill && e.color?.r === 1);

	assert.ok(gameAt >= 0, "the game window draws");
	assert.ok(fadeAt > gameAt, "the fade lands on top of the game window");
	assert.ok(windowAt > fadeAt, "the fade is below the CHU window, not over it");
	// The fade is a full-screen BLENDED fill with the manager's own colour.
	const fade = video.events[fadeAt];
	assert.deepEqual([fade.rgn.x, fade.rgn.y, fade.rgn.w, fade.rgn.h], [0, 0, 100, 100]);
	assert.equal(fade.fill, true);
	assert.equal(fade.color, wm.fadeColor, "the manager's fadeColor is what is drawn");
});

test("a zero-alpha fade draws nothing, and the window still does (WindowManager.cpp:647)", () => {
	const video = recordingVideo();
	const wm = new WindowManager();
	wm.services = {};
	wm.gameWin = fakeGameWin(video, "game");
	wm.fadeColor = new Color(0, 0, 0, 0);
	const win = new Window(new Region(10, 10, 40, 40));
	win.backgroundColor = new Color(1, 2, 3, 255);
	wm.windows.push(win);
	wm.drawWindows(video);
	assert.equal(
		video.events.filter((e) => e.kind === "rect" && e.flags === BlitFlags.BLENDED).length,
		0,
	);
	assert.deepEqual(
		kinds(video)
			.filter((k) => k === "game" || k === "rect")
			.slice(0, 2),
		["game", "rect"],
	);
});

test("an empty window stack returns before drawing anything (WindowManager.cpp:629–631)", () => {
	const video = recordingVideo();
	const wm = new WindowManager();
	wm.services = {};
	wm.gameWin = fakeGameWin(video, "game");
	wm.fadeColor = new Color(0, 0, 0, 255);
	wm.drawWindows(video);
	// The HUD buffer is cleared first (`HUDBuf->Clear()`), then the bail — before the game
	// window, the fade and the HUD push.
	assert.deepEqual(kinds(video), ["clear"]);
});
