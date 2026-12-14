// SPDX-License-Identifier: GPL-2.0-or-later
// Tooltip placement and cursor suppression — the player-visible half of
// WindowManager::DrawMouse/DrawTooltip (WindowManager.cpp:478–497, 531–586) and
// Tooltip::Draw (Tooltip.cpp:107–126). The hint is centered on the pointer,
// clamped so it stays on screen with a halfW lower bound on BOTH axes
// (:577–580), and the arrow is not drawn while a hint with text is up (:493–495).
import assert from "node:assert/strict";
import { test } from "node:test";
import { mousePos } from "../../../packages/engine/src/core/GUI/EventMgr.js";
import { Font } from "../../../packages/engine/src/core/GUI/TextSystem/Font.js";
import { Tooltip, TooltipBackground } from "../../../packages/engine/src/core/GUI/Tooltip.js";
import {
	CursorFeedback,
	WindowManager,
} from "../../../packages/engine/src/core/GUI/WindowManager.js";
import { Point, Region, Size } from "../../../packages/engine/src/core/Region.js";

const sheet = (w, h) => ({
	Frame: { x: 0, y: 0, w, h },
	pixels: new Uint8Array(w * h * 4).fill(255),
	getPalette: () => null,
	hasTransparency: () => true,
});

/** A font whose every glyph is 6x9, so a 3-char string measures 18x9. */
const synthFont = (printed = []) => {
	const font = new Font(null, 10, 8);
	for (const chr of "abc") font.createGlyphForCharSprite(chr.charCodeAt(0), sheet(6, 9));
	font.print = (rgn, text, align) => printed.push({ rgn: new Region(rgn), text, align });
	return font;
};

const recordingVideo = () => ({
	blits: [],
	clips: [],
	blitSprite(sprite, pos) {
		this.blits.push({ sprite, pos: new Point(pos.x, pos.y) });
	},
	blitGameSprite(sprite, pos, flags) {
		this.blits.push({ sprite, pos: new Point(pos.x, pos.y), flags });
	},
	setScreenClip(rgn) {
		this.clips.push(rgn ? new Region(rgn) : null);
	},
});

test("Tooltip::Draw centers x on the pointer; y centers only on a background (Tooltip.cpp:107–126)", () => {
	const printed = [];
	const plain = new Tooltip("abc", synthFont(printed), null, null);
	assert.deepEqual(plain.TextSize(), new Size(18, 10), "3 glyphs x 6 px, one 10 px line");

	plain.draw(null, new Point(200, 100));
	// No background: textr keeps the pointer's y, x moves left by half the width.
	assert.deepEqual(printed.at(-1).rgn, new Region(191, 100, 18, 10));

	// With a 100x40 background the height is the background's and y centers on the
	// pointer; maxTextSize is (bg.w - 2*margin, bg.h) = (90, 40), so "abc" does not wrap.
	const withBg = new Tooltip(
		"abc",
		synthFont(printed),
		null,
		new TooltipBackground(sheet(100, 40)),
	);
	withBg.draw(recordingVideo(), new Point(200, 100));
	assert.deepEqual(printed.at(-1).rgn, new Region(191, 80, 18, 40));
});

/** A manager already hovering a view whose tooltip text is `text`. */
const tooltipManager = (clock, text = "abc", screen = new Size(800, 600)) => {
	const manager = new WindowManager({
		getMilliseconds: () => clock.t,
		getScreenSize: () => screen,
	});
	manager.screen = new Region(0, 0, screen.w, screen.h);
	manager.tooltip.tt = new Tooltip("", synthFont(), null, null);
	manager.hoverWin = { tooltipText: () => text };
	const drawn = [];
	manager.tooltip.tt.draw = (video, pos) => drawn.push(new Point(pos.x, pos.y));
	return { manager, drawn };
};

test("DrawTooltip clamps with halfW on BOTH axes and Clamp(max(lo, min(n, hi))) (WindowManager.cpp:576–580)", () => {
	const clock = { t: 1500 };
	const { manager, drawn } = tooltipManager(clock);
	WindowManager.TooltipTime = 1000;

	// Empty text costs the 500 ms delay, so the first paint is at 1500.
	manager.drawTooltip(recordingVideo(), new Point(400, 300));
	assert.deepEqual(drawn.at(-1), new Point(400, 300), "inside the screen: the pointer itself");

	// 18x10 -> halfW = 9+16 = 25, halfH = 5+11 = 16.
	manager.drawTooltip(recordingVideo(), new Point(0, 0));
	assert.deepEqual(drawn.at(-1), new Point(25, 25), "y uses halfW (25), not halfH (16)");

	manager.drawTooltip(recordingVideo(), new Point(900, 700));
	assert.deepEqual(drawn.at(-1), new Point(775, 584), "screen.w - halfW, screen.h - halfH");

	// Clamp order: on a 40 px screen x's hi is 40-25 = 15 < lo 25, and lo wins.
	manager.screen = new Region(0, 0, 40, 600);
	manager.drawTooltip(recordingVideo(), new Point(0, 300));
	assert.deepEqual(drawn.at(-1), new Point(25, 300), "hi < lo yields lo, as Clamp does");
});

test("the 500 ms delay applies only while the hint text is empty (WindowManager.cpp:541–555)", () => {
	const clock = { t: 1000 };
	const { manager, drawn } = tooltipManager(clock, "abc");
	WindowManager.TooltipTime = 1000;

	manager.drawTooltip(recordingVideo(), new Point(400, 300));
	assert.equal(drawn.length, 0, "nothing at t=1000: the deadline is TooltipTime + 500");
	assert.equal(manager.tooltip.time, 1500);

	clock.t = 1499;
	manager.drawTooltip(recordingVideo(), new Point(400, 300));
	assert.equal(drawn.length, 0, "still nothing one millisecond early");

	clock.t = 1500;
	manager.drawTooltip(recordingVideo(), new Point(400, 300));
	assert.equal(drawn.length, 1, "the hint appears exactly at the deadline");

	// The text is up now, so the delay is 0 and a new position paints on the same tick.
	clock.t = 1501;
	manager.drawTooltip(recordingVideo(), new Point(410, 310));
	assert.deepEqual(drawn.at(-1), new Point(410, 310));
});

test("a held press restarts the tooltip clock while the pointer is tracked (WindowManager.cpp:537–540)", () => {
	const clock = { t: 1200 };
	const { manager, drawn } = tooltipManager(clock, "abc");
	WindowManager.TooltipTime = 1000;
	manager.trackingWin = {};
	manager.drawTooltip(recordingVideo(), new Point(400, 300));
	assert.equal(WindowManager.TooltipTime, 1200, "a held press pushes the clock to now");
	assert.equal(manager.tooltip.time, 1700, "and the empty-text delay restarts from there");
	assert.equal(drawn.length, 0);
	manager.trackingWin = null;
});

test("DrawMouse hides the arrow exactly while the hint has text (WindowManager.cpp:493–495)", () => {
	const manager = new WindowManager({ getMilliseconds: () => 10 });
	WindowManager.TooltipTime = 0; // no hint is pending
	const arrow = sheet(8, 8);
	WindowManager.CursorMouseUp = arrow;
	WindowManager.CursorMouseDown = null;

	const video = recordingVideo();
	manager.tooltip.tt = new Tooltip("", synthFont(), null, null);
	manager.hoverWin = { tooltipText: () => "", cursor: () => null, isDisabledCursor: () => false };
	manager.drawMouse(video);
	assert.deepEqual(
		video.blits.map((b) => b.sprite),
		[arrow],
		"no hint text: the arrow is drawn",
	);
	// No hot-spot concept upstream: the sprite is blitted at MousePos() as the
	// top-left corner (WindowManager.cpp:524,527 — BlitSprite(cur, pos)).
	assert.deepEqual(video.blits[0].pos, new Point(mousePos().x, mousePos().y));

	// Text up: TextSize() is non-zero, so DrawCursor is never called.
	manager.tooltip.tt.setText("abc");
	const v2 = recordingVideo();
	manager.drawMouse(v2);
	assert.deepEqual(v2.blits, [], "a hint with text replaces the pointer");

	// MOUSE_NO_TOOLTIPS suppresses the hint, so the arrow must come back.
	manager.cursorFeedback = CursorFeedback.MOUSE_NO_TOOLTIPS;
	const v3 = recordingVideo();
	manager.drawMouse(v3);
	assert.deepEqual(
		v3.blits.map((b) => b.sprite),
		[arrow],
		"no tooltips means no hint is up to hide it",
	);
});
