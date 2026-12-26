// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1059: pin the ornate window frame — WindowManager::DrawWindowFrame and
// WindowManager::WinFrameEdge (gemrb/core/GUI/WindowManager.cpp:588–617, 764–802) plus the
// drawFrame decision DrawWindows makes while it walks the stack (:658–690, 708–710).

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { ModalShadow, WindowFlags } from "../src/core/GUI/Window.js";
import { CursorFeedback, WindowManager } from "../src/core/GUI/WindowManager.js";

// Left/right edges 20×100, top/bottom 40×20 — enough width to check the margin math.
const EDGES = { L: [20, 100], R: [20, 100], T: [40, 20], B: [40, 20] };

function edgeSprite(ref) {
	const tag = ref.slice(-1);
	const [w, h] = EDGES[tag];
	return { tag, ref, Frame: { x: 0, y: 0, w, h } };
}

function fakeVideo(w = 100, h = 100) {
	return {
		screenSize: { w, h },
		blits: [],
		gameBlits: [],
		rects: [],
		clipCalls: [],
		screenClip: new Region(0, 0, w, h),
		buffers: [],
		bufferStack: [],
		drawingBuffer: null,
		setScreenClip(clip) {
			this.clipCalls.push(clip);
			// Video.cpp:148–158: null restores the whole-screen clip.
			this.screenClip = clip ? new Region(clip) : new Region(0, 0, w, h);
		},
		blitSprite(spr, p) {
			this.blits.push({ spr, x: p.x, y: p.y, buffer: this.drawingBuffer });
		},
		blitGameSprite(spr, p, flags, tint) {
			this.gameBlits.push({ spr, x: p.x, y: p.y, flags, tint, buffer: this.drawingBuffer });
		},
		drawRect(rgn, color, fill = false, flags = 0) {
			this.rects.push({ rgn: new Region(rgn), color, fill, flags });
		},
		createBuffer(rect) {
			const buffer = {
				rect: new Region(rect),
				clear() {},
				origin() {
					return new Point(this.rect.x, this.rect.y);
				},
				setOrigin(p) {
					this.rect.x = p.x;
					this.rect.y = p.y;
				},
			};
			this.buffers.push(buffer);
			return buffer;
		},
		destroyBuffer() {},
		pushDrawingBuffer(buffer) {
			this.bufferStack.push(buffer);
			this.drawingBuffer = buffer;
		},
		popDrawingBuffer() {
			if (this.bufferStack.length > 1) this.bufferStack.pop();
			this.drawingBuffer = this.bufferStack.at(-1) ?? null;
		},
		blitVideoBuffer(buffer, p, flags = 0) {
			this.blits.push({ buffer, x: p.x, y: p.y, flags });
		},
	};
}

function makeManager(video, { art = true } = {}) {
	const loads = [];
	const manager = new WindowManager({
		getScreenSize: () => ({ w: video.screenSize.w, h: video.screenSize.h }),
		getMilliseconds: () => 1000,
		// gamedata->GetResourceHolder<ImageMgr>(ref)->GetSprite2D() (WindowManager.cpp:796–799)
		getImageMgr: (ref) => {
			loads.push(ref);
			return art ? { getSprite2D: () => edgeSprite(ref) } : null;
		},
	});
	// screen (WindowManager.cpp:53) is normally re-seeded by drawWindows; set it directly
	// so the edge-name probe is driven by width alone.
	manager.screen = new Region(0, 0, video.screenSize.w, video.screenSize.h);
	manager.cursorFeedback = CursorFeedback.MOUSE_NONE; // keep DrawMouse out of these pins
	return { manager, loads, video };
}

test("WinFrameEdge picks the STON family from the screen width (WindowManager.cpp:766–772)", () => {
	const probes = [
		[640, "STON"],
		[800, "STON08"],
		[1023, "STON08"],
		[1024, "STON10"],
		[1920, "STON10"],
	];
	for (const [w, stem] of probes) {
		const video = fakeVideo(w, 600);
		const { manager, loads } = makeManager(video);
		manager.drawWindowFrame(video, BlitFlags.NONE);
		assert.deepEqual(
			loads,
			[`${stem}L`, `${stem}R`, `${stem}T`, `${stem}B`],
			`width ${w} must probe ${stem}{L,R,T,B}`,
		);
	}
});

test("DrawWindowFrame centers the four edges against the screen (:598–617)", () => {
	const video = fakeVideo(800, 600);
	const { manager } = makeManager(video);

	manager.drawWindowFrame(video, BlitFlags.NONE);
	// L/R are 20×100, T/B 40×20:
	//   v_margin = (600 - 100) / 2 = 250; h_margin = (800 - 20 - 20 - 40) / 2 = 360
	const got = video.gameBlits.map((b) => ({
		tag: b.spr.tag,
		x: b.x,
		y: b.y,
		flags: b.flags,
		tint: b.tint,
	}));
	assert.deepEqual(got, [
		{ tag: "L", x: 360, y: 250, flags: BlitFlags.NONE, tint: new Color() },
		{ tag: "R", x: 800 - 20 - 360, y: 250, flags: BlitFlags.NONE, tint: new Color() },
		{ tag: "T", x: 360 + 20, y: 250, flags: BlitFlags.NONE, tint: new Color() },
		{ tag: "B", x: 360 + 20, y: 600 - 20 - 250, flags: BlitFlags.NONE, tint: new Color() },
	]);
	// the frame is screen-space: the clip is dropped first (:594)
	assert.deepEqual(video.clipCalls, [null]);
	// and it lands on the buffer the caller has current (the HUD buffer in DrawWindows)
	assert.equal(video.gameBlits[0].buffer, null);
});

test("DrawWindowFrame passes the modal-shadow flags through to all four edges (:704–710)", () => {
	const video = fakeVideo(800, 600);
	const { manager } = makeManager(video);
	manager.drawWindowFrame(video, BlitFlags.HALFTRANS);
	assert.equal(video.gameBlits.length, 4);
	for (const b of video.gameBlits) assert.equal(b.flags, BlitFlags.HALFTRANS);
});

test("WinFrameEdge caches per resource, misses included (winframes, WindowManager.h:83, :791–799)", () => {
	const video = fakeVideo(800, 600);
	const { manager, loads } = makeManager(video);
	manager.drawWindowFrame(video, BlitFlags.NONE);
	manager.drawWindowFrame(video, BlitFlags.NONE);
	assert.equal(loads.length, 4, "the second frame must not reload the pack");

	const empty = fakeVideo(800, 600);
	const miss = makeManager(empty, { art: false });
	miss.manager.drawWindowFrame(empty, BlitFlags.NONE);
	miss.manager.drawWindowFrame(empty, BlitFlags.NONE);
	assert.equal(loads.length, 0 + 4, "a missing pack is probed once, then served from the cache");
	assert.equal(empty.gameBlits.length, 0, "no art means nothing is blitted");
});

test("drawFrame is decided by the window stack: borderless or full-screen windows need none (:658–690)", () => {
	// (a) borderless only → no frame
	const borderless = fakeVideo(800, 600);
	const a = makeManager(borderless);
	const winA = a.manager.makeWindow(new Region(10, 10, 200, 150));
	winA.flags |= WindowFlags.Borderless;
	a.manager.drawWindows(borderless);
	assert.equal(borderless.gameBlits.length, 0, "a borderless window asks for no frame");

	// (b) a framed window smaller than the screen → the frame is drawn
	const framed = fakeVideo(800, 600);
	const b = makeManager(framed);
	b.manager.makeWindow(new Region(10, 10, 200, 150));
	b.manager.drawWindows(framed);
	assert.equal(
		framed.gameBlits.length,
		4,
		"a framed window smaller than the screen draws the frame",
	);

	// (c) a framed window covering the screen → upstream skips it (:686)
	const covering = fakeVideo(800, 600);
	const c = makeManager(covering);
	c.manager.makeWindow(new Region(0, 0, 800, 600));
	c.manager.drawWindows(covering);
	assert.equal(covering.gameBlits.length, 0, "a window as big as the screen needs no frame");

	// (d) a modal framed window with a grey shadow draws the frame half-transparent
	const modal = fakeVideo(800, 600);
	const d = makeManager(modal);
	const winD = d.manager.makeWindow(new Region(100, 100, 300, 200));
	winD.flags |= WindowFlags.Modal;
	winD.modalShadow = ModalShadow.Gray;
	d.manager.drawWindows(modal);
	// the shadow itself first (:700–703)
	assert.equal(modal.rects.length, 1);
	assert.equal(modal.rects[0].flags, BlitFlags.HALFTRANS);
	assert.equal(modal.gameBlits.length, 4);
	for (const blit of modal.gameBlits) assert.equal(blit.flags, BlitFlags.HALFTRANS);
});
