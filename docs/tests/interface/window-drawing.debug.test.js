// SPDX-License-Identifier: GPL-2.0-or-later
// The two `DebugMode` rect overlays as framebuffer pixels, through the SDL software renderer:
// docs/engine/mechanics/interface/window-drawing.md §"Deviations" item 2 names the
// `DebugMode::WINDOWS` overlay, and §"View::Draw" step 11 the `DebugMode::VIEWS` one. Both are
// pure `DrawRect(fill=false)` work on the drawing buffers, so no display is needed — only the
// mode word (`setDebugMode`, Debug.cpp:19–22) and a real video driver.
//
// Oracle spans: View.cpp:271–304 (blue outside a window :274, red when NeedsDraw :277, green
// otherwise :279, `debuginfo` = SHIFT outside / CTRL anywhere :275,:281 — the identity text
// needs a text font and is not exercised here); Window.cpp:183–204 (focusView white with no
// inset :188–191, hoverView blue inset −5 :193–197, trackingView red inset −10 :199–203).
// The manager-level pair — trackingWin outset +5 red, hoverWin outset +10 white,
// WindowManager.cpp:712–725 — is pinned with a rect recorder in the engine's
// packages/engine/test/r1680-wave10-uicore.test.js, so it is not duplicated here.
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { DebugMode, getDebugModes, setDebugMode } from "../../../packages/engine/src/core/Debug.js";
import { View } from "../../../packages/engine/src/core/GUI/View.js";
import { Window } from "../../../packages/engine/src/core/GUI/Window.js";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const WHITE = [255, 255, 255];
const BLUE = [0, 0, 255];
const GREEN = [0, 255, 0];
const RED = [255, 0, 0];
const BLACK = [0, 0, 0];

/** A software-rendered 60×50 display cleared to black, plus a per-test mode reset. */
function composer() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 60, h: 50 }, 32, false, "debugoverlay", false), 0);
	const buffer = video.createBuffer(new Region(0, 0, 60, 50), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buffer);
	const clear = () => video.drawRect(new Region(0, 0, 60, 50), new Color(0, 0, 0, 255), true);
	clear();
	const at = (x, y) => {
		const shot = video.getScreenshot(new Region(0, 0, 60, 50), buffer);
		const c = shot.getPixel(new Point(x, y));
		return [c.r, c.g, c.b];
	};
	return { video, at, clear };
}

/** Set the mode word for one test and always put it back (Debug.cpp:12 is module state). */
function withDebugMode(mode, body) {
	const saved = getDebugModes();
	setDebugMode(mode, BitOp.SET);
	try {
		body();
	} finally {
		setDebugMode(saved, BitOp.SET);
	}
}

/** A view whose `isAnimated()` says yes, so `needsDraw()` survives the `dirty = false`. */
class AnimatedView extends View {
	isAnimated() {
		return true;
	}
}

test("VIEWS: a clean windowed view outlines green, an animated one red (View.cpp:276–279)", () => {
	withDebugMode(DebugMode.VIEWS, () => {
		const win = new Window(new Region(2, 2, 50, 40));
		const clean = new View(new Region(6, 5, 20, 16));
		const animated = new AnimatedView(new Region(30, 5, 20, 16));
		win.addSubview(clean);
		win.addSubview(animated);
		const { video, at } = composer();
		clean.draw(video);
		animated.draw(video);
		// drawingFrame is window-local: the clean view draws at (6,5,20,16).
		assert.deepEqual(at(6, 5), GREEN, "the top-left corner of the clean outline");
		assert.deepEqual(at(15, 5), GREEN, "and along its top edge");
		assert.deepEqual(at(6, 20), GREEN, "and its bottom-left corner");
		assert.deepEqual(at(15, 12), BLACK, "the fill stays empty — DrawRect(fill=false)");
		// An animated view still NeedsDraw() after dirty=false, so it is red.
		assert.deepEqual(at(30, 5), RED, "the animated view is red");
		assert.deepEqual(at(39, 5), RED);
	});
});

test("VIEWS: a view outside any window outlines blue and sets debuginfo from SHIFT (View.cpp:273–275)", () => {
	withDebugMode(DebugMode.VIEWS, () => {
		const { video, at } = composer();
		const loose = new View(new Region(7, 6, 20, 12));
		loose.draw(video);
		// View::DrawingFrame() is ConvertPointToWindow(Point()) — the origin for a rootless
		// view — so the outline sits at (0,0,20,12), not at the frame's (7,6).
		assert.deepEqual(at(0, 0), BLUE, "blue at the drawing-frame origin");
		assert.deepEqual(at(19, 0), BLUE, "top edge to the width");
		assert.deepEqual(at(0, 11), BLUE, "bottom-left corner");
		assert.equal(loose.debuginfo, false, "no SHIFT held, no identity text");
	});
});

test("WINDOWS: focus is white, hover is blue inset 5, tracking is red inset 10 (Window.cpp:188–203)", () => {
	withDebugMode(DebugMode.WINDOWS, () => {
		const { video, at, clear } = composer();
		const win = new Window(new Region(2, 2, 50, 44));
		const view = new View(new Region(6, 5, 40, 34));
		win.addSubview(view);
		// ConvertRegionToScreen: the window origin (2,2) plus the view frame → (8,7,40,34).
		win.focused = view;
		win.didDraw(video, new Region(0, 0, 50, 44), null);
		assert.deepEqual(at(8, 7), WHITE, "focusView has no inset");
		assert.deepEqual(at(47, 40), WHITE, "…and closes at the far corner");
		win.focused = null;
		clear();
		win.hoverView = view;
		win.didDraw(video, new Region(0, 0, 50, 44), null);
		assert.deepEqual(at(13, 12), BLUE, "hoverView is inset by 5 on every side");
		assert.deepEqual(at(8, 7), BLACK, "the un-inset corner stays clear");
		win.hoverView = null;
		clear();
		win.trackingView = view;
		win.didDraw(video, new Region(0, 0, 50, 44), null);
		assert.deepEqual(at(18, 17), RED, "trackingView is inset by 10");
		assert.deepEqual(at(37, 30), RED, "…and the innermost rect closes, 20 wide");
	});
});
