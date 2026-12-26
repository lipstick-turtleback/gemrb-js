// SPDX-License-Identifier: GPL-2.0-or-later
// Engine-drawn GUI chain: View::Draw (View.cpp:237–273, 306–308), ScrollView
// content clip (ScrollView.cpp:72–91), ContentContainer clips + Label + TextArea
// rasters (TextContainer.cpp:293–341, Label.cpp:25–33, TextArea.cpp:245–250),
// Window disabled overlay (Window.cpp:158–168) and WindowManager::DrawWindows
// order (WindowManager.cpp:624–712).

import assert from "node:assert/strict";
import test from "node:test";
import { PrintColors } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { GlobalTimer } from "../src/core/GlobalTimer.js";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ScrollView } from "../src/core/GUI/ScrollView.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { TextContainer } from "../src/core/GUI/TextSystem/TextContainer.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { ModalShadow, Window, WindowFlags } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";

/** Recording Video stand-in: tracks clip history, blits, rects and the
 * drawing-buffer stack (Video::PushDrawingBuffer / PopDrawingBuffer). */
function fakeVideo(w = 100, h = 100) {
	return {
		screenSize: { w, h },
		screenClip: new Region(0, 0, w, h),
		clipHistory: [],
		blits: [],
		rects: [],
		buffers: [],
		bufferStack: [],
		drawingBuffer: null,
		setScreenClip(clip) {
			// Video.cpp:148–158: null restores the whole-screen clip.
			const copy = clip ? new Region(clip.x, clip.y, clip.w, clip.h) : new Region(0, 0, w, h);
			this.clipHistory.push(copy);
			this.screenClip = copy;
		},
		blitSprite(spr, p, clip, flags = BlitFlags.NONE) {
			this.blits.push({ spr, x: p.x, y: p.y, clip, flags, buffer: this.drawingBuffer });
		},
		drawRect(rgn, color, fill = false, flags = 0) {
			this.rects.push({ rgn: new Region(rgn), color, fill, flags, buffer: this.drawingBuffer });
		},
		createBuffer(rect, format = 0) {
			const buffer = {
				rect: new Region(rect),
				format,
				clears: [],
				origin() {
					return new Point(this.rect.x, this.rect.y);
				},
				setOrigin(p) {
					this.rect.x = p.x;
					this.rect.y = p.y;
				},
				clear(rgn = null) {
					this.clears.push(rgn ? new Region(rgn) : new Region(0, 0, this.rect.w, this.rect.h));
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
			// Video.cpp: the stack never loses its last buffer
			if (this.bufferStack.length > 1) this.bufferStack.pop();
			this.drawingBuffer = this.bufferStack.at(-1) ?? null;
		},
		blitVideoBuffer(buffer, p, flags = 0) {
			this.blits.push({ buffer, x: p.x, y: p.y, flags });
		},
	};
}

/** Font stub: print() records calls (5 px/char); stringSize fits 5 chars per 25 px. */
function stubFont(lineHeight = 8) {
	return {
		LineHeight: lineHeight,
		prints: [],
		print(rgn, string, alignment, colors, video, point) {
			// Font::Print prints only what fits the rect (Font.cpp:539–567) and
			// advances the pen by the printed chars; TextContainer.cpp:234 relies on
			// the returned count to advance charsPrinted.
			const fit = Math.min(Math.floor(rgn.w / 5), string.length);
			this.prints.push({
				rgn: new Region(rgn),
				string: string.slice(0, fit),
				alignment,
				colors,
				penX: point?.x ?? null,
			});
			if (point) point.x += fit * 5;
			return fit;
		},
		stringSize(text, metrics) {
			// mirrors Font::StringSize (Font.cpp:654): metrics mutated in place
			const fit = Math.min(Math.floor(metrics.size.w / 5), text.length);
			metrics.numChars = fit;
			metrics.numLines = 1;
			return { w: fit * 5, h: lineHeight, numChars: fit, numLines: 1 };
		},
		/** StringSizeWidth (Font.cpp:539) — the advance of a whole string. */
		stringSizeWidth(text) {
			return text.length * 5;
		},
	};
}

/** View subclass recording the draw-chain notifications. */
class TrackedView extends View {
	constructor(frame) {
		super(frame);
		this.calls = [];
	}
	willDraw() {
		this.calls.push("will");
	}
	drawSelf() {
		this.calls.push("self");
	}
	drawAfterSubviews() {
		this.calls.push("after");
	}
	didDraw() {
		this.calls.push("did");
	}
}

test("Invisible views skip Draw entirely", () => {
	const video = fakeVideo();
	const view = new View(new Region(0, 0, 10, 10));
	view.backgroundColor = new Color(1, 2, 3, 255);
	view.flags |= ViewFlags.Invisible;
	view.draw(video);
	assert.equal(video.clipHistory.length, 0);
	assert.equal(video.rects.length, 0);
	// Draw early-returns, so the dirty flag survives — but NeedsDraw culls
	// invisible views outright (View.cpp:92–95).
	assert.equal(view.dirty, true);
	assert.equal(view.needsDraw(), false);
});

test("a parent repaint re-invalidates its clean subviews (View.cpp:121–134, 257)", () => {
	const video = fakeVideo();
	const win = new Window(new Region(10, 10, 60, 40));
	win.backgroundColor = new Color(9, 8, 7, 255);
	const child = new View(new Region(4, 4, 20, 20));
	child.backgroundColor = new Color(1, 2, 3, 255);
	win.addSubview(child);

	win.draw(video);
	assert.equal(video.rects.length, 2); // window bg, then the child
	assert.equal(child.needsDraw(), false);

	// Only the window is dirtied (e.g. a window-level repaint); the child was
	// already clean, but InvalidateSubviews must redraw it over the fresh
	// background instead of leaving a hole.
	win.markDirty();
	win.draw(video);
	assert.equal(video.rects.length, 4);
	assert.deepEqual(
		video.rects.slice(2).map((r) => [r.rgn.x, r.rgn.y, r.color.r]),
		[
			[0, 0, 9], // window background repaint
			[4, 4, 1], // child re-drawn on top
		],
	);
});

test("a dirty subview dirties a non-opaque parent (View.cpp:106–119, 162–185)", () => {
	const video = fakeVideo();
	const parent = new TrackedView(new Region(0, 0, 50, 50));
	const child = new View(new Region(5, 5, 10, 10));
	child.backgroundColor = new Color(1, 1, 1, 128); // translucent → not opaque
	parent.addSubview(child);
	parent.draw(video);
	assert.equal(video.rects.length, 1); // only the child
	assert.equal(parent.needsDraw(), false);

	child.markDirty();
	assert.equal(child.dirtySuperViewRegions().length, 1);
	// r1102: the boolean dirty flag emulates the upstream rectangle bubble by
	// marking ancestors eagerly, so stale pixels under a changed subview never
	// smear (WindowManager.cpp:649–655).
	assert.equal(parent.needsDraw(), true, "ancestors dirty eagerly");
	parent.draw(video);
	// Draw runs InvalidateDirtySubviewRegions first, so the parent repainted and
	// re-invalidated the child
	assert.ok(parent.calls.includes("self"));
	assert.equal(parent.calls.at(-1), "did");
	assert.equal(video.rects.length, 2);
	assert.deepEqual(video.rects[1].rgn, new Region(5, 5, 10, 10));
});

test("View::Draw clips to the frame, draws in Will/DrawSelf/AfterSubviews/Did order and restores the clip", () => {
	const video = fakeVideo();
	// A parentless view is its own coordinate root (View.cpp:320–327), so give
	// the view a root container to keep non-zero frame coordinates meaningful.
	const root = new View(new Region(0, 0, 100, 100));
	const view = new TrackedView(new Region(10, 10, 20, 20));
	root.addSubview(view);
	view.backgroundColor = new Color(4, 5, 6, 128);
	view.draw(video);

	// narrowed clip first, then the View.cpp:306–308 restore
	assert.deepEqual(video.clipHistory[0], new Region(10, 10, 20, 20));
	assert.deepEqual(video.clipHistory.at(-1), new Region(0, 0, 100, 100));
	assert.deepEqual(view.calls, ["will", "self", "after", "did"]);
	assert.equal(video.rects.length, 1); // the background rect
	assert.equal(video.rects[0].rgn.x, 10);
	assert.equal(view.needsDraw(), false);

	// a clean draw reruns the chain but skips background + DrawSelf AND
	// DrawAfterSubviews — both are gated on needsDraw (View.cpp:256–267);
	// DidDraw always runs so clips set in WillDraw are restored.
	view.draw(video);
	assert.equal(video.rects.length, 1);
	assert.deepEqual(view.calls, ["will", "self", "after", "did", "will", "did"]);
});

test("subviews draw even when the parent is clean (View.cpp:264 comment)", () => {
	const video = fakeVideo();
	const parent = new View(new Region(0, 0, 50, 50));
	parent.draw(video); // clean up the parent
	const child = new View(new Region(5, 5, 10, 10));
	child.backgroundColor = new Color(1, 1, 1, 255);
	parent.addSubview(child);
	parent.draw(video);
	assert.equal(video.rects.length, 1); // only the child drew
	assert.equal(video.rects[0].rgn.x, 5);
});

test("views fully outside the clip are skipped without touching the clip", () => {
	const video = fakeVideo();
	video.screenClip = new Region(60, 60, 20, 20);
	const view = new View(new Region(0, 0, 10, 10));
	view.backgroundColor = new Color(1, 2, 3, 255);
	view.draw(video);
	assert.equal(video.clipHistory.length, 0);
	assert.equal(video.rects.length, 0);
});

test("Label draws through the font; UseColor passes the authored fg/bg pair", () => {
	const video = fakeVideo();
	const font = stubFont();
	const label = new Label(new Region(2, 2, 40, 10), font, "hi");
	label.draw(video);
	assert.equal(font.prints.length, 1);
	assert.equal(font.prints[0].string, "hi");
	assert.equal(font.prints[0].colors, null); // no UseColor → default glyph colors

	font.prints.length = 0;
	label.setColors(new Color(10, 20, 30, 255), new Color(40, 50, 60, 255));
	label.flags |= LabelFlags.UseColor;
	label.draw(video);
	assert.equal(font.prints.length, 1);
	const colors = font.prints[0].colors;
	assert.ok(colors instanceof PrintColors);
	assert.deepEqual(colors.fg, new Color(10, 20, 30, 255));
	assert.deepEqual(colors.bg, new Color(40, 50, 60, 255));
});

test("TextContainer clips to its margins and prints one run per colored span", () => {
	const video = fakeVideo();
	const font = stubFont(8);
	const tc = new TextContainer(new Region(0, 0, 32, 40), font);
	tc.setMargin({ top: 2, right: 0, bottom: 0, left: 2 });
	tc.appendText("abcde"); // 30 px content width → 6 chars/line
	tc.appendSpan("fgh", new Color(255, 0, 0, 255));
	// Layout regions (TextContainer.cpp:75–147): "abcde" takes 25px of line 1;
	// the red span starts at the exclusion jump x=25, where only 5px remain —
	// one char fits there, and `end--` (:177) reserves the rest of the line, so
	// the narrow region reports [0,0] and the wrapped run starts at char 1.
	assert.deepEqual(
		tc.layout.map((l) =>
			l.regions.map((r) => [r.beginCharIdx, r.endCharIdx, r.region.x, r.region.y, r.region.w]),
		),
		[
			[[0, 5, 0, 0, 25]],
			[
				[0, 0, 25, 0, 5],
				[1, 3, 0, 8, 10],
			],
		],
	);

	tc.draw(video);
	// View::Draw sets the frame clip first; WillDraw (TextContainer.cpp:293–313)
	// narrows it by the margins. The container keeps its ctor frame (no RESIZE
	// flags — the TextArea path sets h=0 separately).
	assert.deepEqual(video.clipHistory[1], new Region(2, 2, 30, 38));
	// DidDraw restores the incoming clip, then View::Draw restores the screen
	assert.deepEqual(video.clipHistory[2], new Region(0, 0, 32, 40));
	assert.deepEqual(video.clipHistory.at(-1), new Region(0, 0, 100, 100));

	// Print advances by the chars that fit the rect (Font.cpp:539–567): line 1
	// "abcde" plain, then the red span prints "f" into the 5px tail; the rest
	// wraps to line 2 as "gh".
	assert.equal(font.prints.length, 3);
	assert.deepEqual(
		font.prints.map((p) => [p.string, p.rgn.x, p.rgn.y]),
		[
			["abcde", 2, 2],
			["f", 27, 2],
			["gh", 2, 10],
		],
	);
	assert.equal(font.prints[0].colors, undefined);
	assert.deepEqual(font.prints[1].colors?.fg, new Color(255, 0, 0, 255));
	assert.equal(font.prints[2].colors?.fg.equals(font.prints[1].colors?.fg), true);
});

test("TextArea::DrawSelf blits the speaker picture and shrinks the container", () => {
	const video = fakeVideo();
	const font = stubFont(8);
	const root = new View(new Region(0, 0, 200, 200));
	const area = new TextArea(new Region(10, 20, 80, 40), font);
	root.addSubview(area);
	area.setSpeakerPicture(new Sprite2D(new Region(0, 0, 30, 20)));
	assert.equal(area.textContainer.frame.x, 35); // TextArea.cpp:296–298 (pic.w + 5)
	assert.equal(area.textContainer.frame.w, 80 - 35);
	area.draw(video);
	// TextArea.cpp:245–250 — one blit at the window-space drawFrame origin
	assert.deepEqual(
		video.blits.map((b) => [b.spr === area.speakerPic, b.x, b.y]),
		[[true, 10, 20]],
	);
});

test("ScrollView content is clipped to the parent's ContentRegion in window coords", () => {
	const root = new View(new Region(0, 0, 200, 200));
	const sv = new ScrollView(new Region(5, 5, 40, 20));
	root.addSubview(sv);
	const bar = new ScrollBar(new Region(32, 0, 8, 20));
	sv.setVScroll(bar);
	const content = new View(new Region(0, 0, 100, 100)); // overflows the viewport
	sv.addSubview(content);
	assert.equal(bar.isVisible(), true);
	assert.deepEqual(sv.contentRegion(), new Region(0, 0, 32, 20));

	const video = fakeVideo();
	sv.draw(video);
	assert.deepEqual(video.clipHistory[1], new Region(5, 5, 40, 20)); // View frame clip
	assert.deepEqual(video.clipHistory[2], new Region(5, 5, 32, 20)); // WillDraw narrowing
	// content children draw under the narrowed clip…
	assert.deepEqual(video.clipHistory[3], new Region(5, 5, 32, 20));
	assert.deepEqual(video.clipHistory[4], new Region(5, 5, 32, 20));
	// …and ContentView::DidDraw restores View::Draw's clip
	assert.deepEqual(video.clipHistory[5], new Region(5, 5, 40, 20));
});

test("Window draws a half-transparent black overlay over disabled windows", () => {
	const video = fakeVideo();
	const win = new Window(new Region(20, 20, 30, 30));
	win.flags |= ViewFlags.Disabled;
	win.draw(video);
	// Window.cpp:158–168 draws Over Region(Point(), Dimensions()) — the
	// overlay is buffer-local; the window origin lives on the back buffer.
	assert.deepEqual(video.rects[0].color, ColorBlack);
	assert.equal(video.rects[0].fill, true);
	assert.equal(video.rects[0].flags, BlitFlags.HALFTRANS | BlitFlags.BLENDED);
	assert.deepEqual(video.rects[0].rgn, new Region(0, 0, 30, 30));
	assert.equal(video.rects[0].buffer, win.backBuffer);
	assert.deepEqual(win.backBuffer.rect, new Region(20, 20, 30, 30));
});

test("WindowManager::DrawWindows draws back-to-front with gameWin, fade and occlusion", () => {
	const wm = new WindowManager();
	const video = fakeVideo(100, 100);

	wm.gameWin = new Window(new Region(0, 0, 100, 100));
	wm.gameWin.backgroundColor = new Color(0, 0, 10, 255);
	wm.fadeColor = new Color(255, 255, 255, 128);

	const back = new Window(new Region(0, 0, 40, 40)); // fully covered by front
	back.backgroundColor = new Color(1, 1, 1, 255);
	const front = new Window(new Region(0, 0, 50, 50));
	front.backgroundColor = new Color(2, 2, 2, 255);
	const side = new Window(new Region(60, 60, 40, 40)); // no overlap at all
	side.backgroundColor = new Color(3, 3, 3, 255);
	wm.windows.push(front, back, side); // [0] = frontmost

	wm.drawWindows(video);
	// gameWin first (its rect covers the screen), then the fade over it, then
	// back-to-front: side and back-to-front ordering; `back` is fully covered by
	// `front` → skipped; `side` draws; `front` last.
	assert.deepEqual(video.rects[0].rgn, new Region(0, 0, 100, 100)); // gameWin
	assert.equal(video.rects[1].color.a, 128); // the fade blit
	assert.equal(video.rects[1].flags, BlitFlags.BLENDED);
	assert.deepEqual(video.rects[2].rgn, new Region(0, 0, 40, 40)); // side, buffer-local
	assert.equal(video.rects[2].color.r, 3);
	assert.equal(video.rects[2].buffer, side.backBuffer);
	assert.deepEqual(video.rects[3].rgn, new Region(0, 0, 50, 50)); // front last
	assert.equal(video.rects[3].buffer, front.backBuffer);
	assert.equal(video.rects.length, 4);
	// the obscured `back` keeps its dirty flag (upstream skips drawing it)
	assert.equal(back.needsDraw(), true);
	// composition law: each window pushes its own persistent buffer (origin =
	// window frame), then the cleared HUD buffer tops the stack
	// (Window::WillDraw Window.cpp:170–179, WindowManager.cpp:624–727).
	assert.deepEqual(
		video.bufferStack.map((b) => [b.rect.x, b.rect.y, b.rect.w, b.rect.h]),
		[
			[0, 0, 100, 100],
			[60, 60, 40, 40],
			[0, 0, 50, 50],
			[0, 0, 100, 100],
		],
	);
	assert.equal(video.drawingBuffer, wm.hudBuf);
});

test("WindowManager owns the transparent color GlobalTimer fades", () => {
	const first = new WindowManager();
	const second = new WindowManager();
	assert.deepEqual(first.fadeColor, new Color(0, 0, 0, 0));
	assert.notEqual(first.fadeColor, second.fadeColor);
	assert.notEqual(first.fadeColor, ColorBlack);

	const timer = new GlobalTimer({ windowManager: first });
	timer.setFadeToColor(2);
	timer.doFadeStep(1);
	assert.equal(first.fadeColor.a, 127);
	assert.equal(second.fadeColor.a, 0);
	assert.equal(ColorBlack.a, 255, "the shared named black is never mutated");
});

test("DrawWindows keeps the screen fade when the host already drew the world", () => {
	const video = fakeVideo(100, 100);
	const manager = new WindowManager({ gameWindowDrawnExternally: true });
	manager.gameWin.setVisible(true);
	manager.gameWin.backgroundColor = new Color(10, 20, 30, 255);
	manager.fadeColor = new Color(0, 0, 0, 128);
	video.pushDrawingBuffer(video.createBuffer(new Region(0, 0, 100, 100))); // the host's world
	const previous = WindowManager.CursorMouseUp;
	WindowManager.CursorMouseUp = { Frame: { w: 1, h: 1 } };
	try {
		manager.drawWindows(video);
		assert.equal(video.rects.length, 1, "the external world is not painted again");
		assert.equal(video.rects[0].color.a, 128);
		assert.equal(video.rects[0].flags, BlitFlags.BLENDED);
		assert.equal(video.blits.length, 1, "the cursor still composites above the world");
	} finally {
		WindowManager.CursorMouseUp = previous;
	}
});

test("FADE-LOAD-1: a load screen skips the fade when the host pushed no world", () => {
	const video = fakeVideo(100, 100);
	assert.equal(video.drawingBuffer, null, "LoadProgress runs between two frames");
	const manager = new WindowManager({ gameWindowDrawnExternally: true });
	manager.gameWin.setVisible(true);
	manager.fadeColor = new Color(0, 0, 0, 255);
	const previous = WindowManager.CursorMouseUp;
	WindowManager.CursorMouseUp = { Frame: { w: 1, h: 1 } };
	try {
		manager.drawWindows(video);
		assert.equal(video.rects.length, 0, "SDL has no target for the fade here");
	} finally {
		WindowManager.CursorMouseUp = previous;
	}
});

test("modal windows are drawn over a black shadow after everything else", () => {
	const wm = new WindowManager();
	const video = fakeVideo(100, 100);
	wm.gameWin = null;

	const plain = new Window(new Region(0, 0, 60, 60));
	plain.backgroundColor = new Color(1, 2, 3, 255);
	const modal = new Window(new Region(10, 10, 80, 80));
	modal.backgroundColor = new Color(9, 9, 9, 255);
	modal.flags |= WindowFlags.Modal;
	modal.modalShadow = ModalShadow.Gray;
	wm.windows.push(modal, plain); // front = modal

	wm.drawWindows(video);
	assert.equal(video.rects.length, 3);
	assert.deepEqual(video.rects[0].rgn, new Region(0, 0, 60, 60)); // plain drawn first
	assert.deepEqual(video.rects[0].color, new Color(1, 2, 3, 255));
	assert.equal(video.rects[0].buffer, plain.backBuffer);
	// gray modal shadow = half-transparent black over the full screen, drawn
	// into the HUD buffer (WindowManager.cpp:694–702)
	assert.deepEqual(video.rects[1].rgn, new Region(0, 0, 100, 100));
	assert.deepEqual(video.rects[1].color, ColorBlack);
	assert.equal(video.rects[1].flags, BlitFlags.HALFTRANS);
	assert.equal(video.rects[1].buffer, wm.hudBuf);
	// ...then the modal window itself, buffer-local (DrawWithoutComposition
	// Window.cpp:150–156), composited onto the HUD buffer (:704–705)
	assert.deepEqual(video.rects[2].rgn, new Region(0, 0, 80, 80));
	assert.deepEqual(video.rects[2].color, new Color(9, 9, 9, 255));
	const composited = video.blits.find((b) => b.buffer === modal.backBuffer);
	assert.ok(composited);
	assert.deepEqual([composited.x, composited.y], [0, 0]);
	assert.equal(composited.flags, BlitFlags.BLENDED);
	// the modal push/pop is balanced: only plain's buffer and the HUD remain
	assert.deepEqual(video.bufferStack, [plain.backBuffer, wm.hudBuf]);
	assert.equal(modal.needsDraw(), false);
	assert.equal(plain.needsDraw(), false);
});

test("Window.draw draws buffer-local; the screen origin rides on the back buffer", () => {
	const video = fakeVideo();
	const win = new Window(new Region(30, 40, 20, 20));
	win.backgroundColor = new Color(0, 0, 0, 255);
	win.draw(video);
	// WillDraw (Window.cpp:170–179) sets the back buffer's origin to the window
	// frame, so views clip and draw in window-local coordinates.
	assert.deepEqual(video.clipHistory[0], new Region(0, 0, 20, 20));
	assert.deepEqual(video.rects[0].rgn, new Region(0, 0, 20, 20));
	assert.equal(video.rects[0].buffer, win.backBuffer);
	assert.equal(video.drawingBuffer, win.backBuffer);
	assert.deepEqual(win.backBuffer.rect, new Region(30, 40, 20, 20));
});

test("a view background blits opaque (BlitFlags::NONE), so scrolling erases the old glyphs", () => {
	// View::DrawBackground (View.cpp:204–235) → BlitSprite(background, dp) with no
	// flags = BlitFlags::NONE (Video.h:151). A blended/undefined flag leaves ghost
	// trails of previously scrolled text under the window background.
	const video = fakeVideo();
	const win = new Window(new Region(0, 0, 40, 30));
	const sprite = {
		Frame: new Region(2, 4, 36, 22),
		hasTransparency: () => false,
		renderFlags: BlitFlags.NONE,
	};
	win.setBackground(sprite);
	win.draw(video);
	const bg = video.blits.find((b) => b.spr === sprite);
	assert.ok(bg, "the background sprite must be blitted");
	assert.equal(bg.flags, BlitFlags.NONE);
	assert.equal(bg.x, 2);
	assert.equal(bg.y, 4);
});
