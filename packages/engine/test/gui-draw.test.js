// SPDX-License-Identifier: GPL-2.0-or-later
// Engine-drawn GUI chain: View::Draw (View.cpp:237–273, 306–308), ScrollView
// content clip (ScrollView.cpp:72–91), ContentContainer clips + Label + TextArea
// rasters (TextContainer.cpp:293–341, Label.cpp:25–33, TextArea.cpp:245–250),
// Window disabled overlay (Window.cpp:158–168) and WindowManager::DrawWindows
// order (WindowManager.cpp:624–712).

import assert from "node:assert/strict";
import test from "node:test";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ScrollView } from "../src/core/GUI/ScrollView.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { PrintColors } from "../src/core/GUI/TextSystem/Font.js";
import { TextContainer } from "../src/core/GUI/TextSystem/TextContainer.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { ModalShadow, Window, WindowFlags } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { Region } from "../src/core/Region.js";
import { Color, ColorBlack, ColorWhite } from "../src/core/RGBAColor.js";
import { BlitFlags } from "../src/core/Sprite2D.js";

/** Recording Video stand-in: tracks clip history, blits and rects. */
function fakeVideo(w = 100, h = 100) {
	return {
		screenSize: { w, h },
		screenClip: new Region(0, 0, w, h),
		clipHistory: [],
		blits: [],
		rects: [],
		setScreenClip(clip) {
			// Video.cpp:148–158: null restores the whole-screen clip.
			const copy = clip ? new Region(clip.x, clip.y, clip.w, clip.h) : new Region(0, 0, w, h);
			this.clipHistory.push(copy);
			this.screenClip = copy;
		},
		blitSprite(spr, p) {
			this.blits.push({ spr, x: p.x, y: p.y });
		},
		drawRect(rgn, color, fill = false, flags = 0) {
			this.rects.push({ rgn: new Region(rgn), color, fill, flags });
		},
	};
}

/** Font stub: print() records calls (5 px/char); stringSize fits 5 chars per 25 px. */
function stubFont(lineHeight = 8) {
	return {
		LineHeight: lineHeight,
		prints: [],
		print(rgn, string, alignment, colors, video, point) {
			this.prints.push({
				rgn: new Region(rgn),
				string,
				alignment,
				colors,
				penX: point?.x ?? null,
			});
			if (point) point.x += string.length * 5; // advance the pen
			return string.length;
		},
		stringSize(text, metrics) {
			// mirrors Font::StringSize (Font.cpp:654): metrics mutated in place
			const fit = Math.min(Math.floor(metrics.size.w / 5), text.length);
			metrics.numChars = fit;
			metrics.numLines = 1;
			return { w: fit * 5, h: lineHeight, numChars: fit, numLines: 1 };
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
	assert.equal(view.needsDraw(), true); // early return leaves the dirty flag
});

test("View::Draw clips to the frame, draws in Will/DrawSelf/AfterSubviews/Did order and restores the clip", () => {
	const video = fakeVideo();
	const view = new TrackedView(new Region(10, 10, 20, 20));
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
	tc.setText("abcde"); // 30 px content width → 6 chars/line
	tc.appendSpan("fgh", new Color(255, 0, 0, 255));
	assert.deepEqual(
		tc.lines.map((l) => [l.start, l.end, l.y]),
		[
			[0, 6, 2],
			[6, 8, 10],
		],
	);

	tc.draw(video);
	// View::Draw sets the frame clip first; WillDraw (TextContainer.cpp:293–313)
	// narrows it by the margins. The layout shrank the container height to
	// margin.top + 2*LineHeight + margin.bottom = 18.
	assert.deepEqual(video.clipHistory[1], new Region(2, 2, 30, 16));
	// DidDraw restores the incoming clip, then View::Draw restores the screen
	assert.deepEqual(video.clipHistory[2], new Region(0, 0, 32, 18));
	assert.deepEqual(video.clipHistory.at(-1), new Region(0, 0, 100, 100));

	// line 1: "abcde" (no colors → plain white path) + "f" (red); line 2: "gh" (red)
	assert.equal(font.prints.length, 3);
	assert.deepEqual(
		font.prints.map((p) => [p.string, p.rgn.y]),
		[
			["abcde", 2],
			["f", 2],
			["gh", 10],
		],
	);
	assert.equal(font.prints[0].colors, null);
	assert.deepEqual(font.prints[1].colors, new PrintColors(new Color(255, 0, 0, 255), null));
	assert.equal(font.prints[1].penX, 27); // pen advanced 2 + 5 glyphs × 5 px
});

test("TextArea::DrawSelf blits the speaker picture and shrinks the container", () => {
	const video = fakeVideo();
	const font = stubFont(8);
	const area = new TextArea(new Region(10, 20, 80, 40), font);
	area.setSpeakerPicture({ frame: new Region(0, 0, 30, 20) });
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
	const sv = new ScrollView(new Region(5, 5, 40, 20));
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
	assert.deepEqual(video.rects[0].color, ColorBlack);
	assert.equal(video.rects[0].fill, true);
	assert.equal(video.rects[0].flags, BlitFlags.HALFTRANS | BlitFlags.BLENDED);
	assert.deepEqual(video.rects[0].rgn, new Region(20, 20, 30, 30));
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
	assert.deepEqual(video.rects[2].rgn, new Region(60, 60, 40, 40)); // side
	assert.equal(video.rects[2].color.r, 3);
	assert.deepEqual(video.rects[3].rgn, new Region(0, 0, 50, 50)); // front last
	assert.equal(video.rects.length, 4);
	// the obscured `back` keeps its dirty flag (upstream skips drawing it)
	assert.equal(back.needsDraw(), true);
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
	// gray modal shadow = half-transparent black over the full screen
	assert.deepEqual(video.rects[1].rgn, new Region(0, 0, 100, 100));
	assert.deepEqual(video.rects[1].color, ColorBlack);
	assert.equal(video.rects[1].flags, BlitFlags.HALFTRANS | BlitFlags.BLENDED);
	// ...then the modal window itself, on top
	assert.deepEqual(video.rects[2].rgn, new Region(10, 10, 80, 80));
	assert.deepEqual(video.rects[2].color, new Color(9, 9, 9, 255));
	assert.equal(modal.needsDraw(), false);
	assert.equal(plain.needsDraw(), false);
});

test("Window.draw clips to the window frame on screen", () => {
	const video = fakeVideo();
	const win = new Window(new Region(30, 40, 20, 20));
	win.backgroundColor = new Color(0, 0, 0, 255);
	win.draw(video);
	assert.deepEqual(video.clipHistory[0], new Region(30, 40, 20, 20));
	assert.deepEqual(video.rects[0].rgn, new Region(30, 40, 20, 20));
});
