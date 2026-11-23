// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1020: pin the Tooltip/TooltipBackground ports (gemrb/core/GUI/Tooltip.cpp),
// the WindowManager tooltip lifecycle + hover window (WindowManager.cpp:420–585),
// Window hover/tooltip plumbing (Window.cpp:226–231,361–386) and the Control
// hover actions (Control.cpp:296–304; Control.h:61–80 action numbering).

import assert from "node:assert/strict";
import test from "node:test";
import { Button } from "../src/core/GUI/Button.js";
import { Control, ControlAction } from "../src/core/GUI/Control.js";
import { EventType, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { IE_FONT_ALIGN_CENTER, IE_FONT_ALIGN_MIDDLE } from "../src/core/GUI/TextSystem/Font.js";
import { Tooltip, TooltipBackground } from "../src/core/GUI/Tooltip.js";
import { CursorFeedback, WindowManager } from "../src/core/GUI/WindowManager.js";
import { Point, Region, Size } from "../src/core/Region.js";

function sprite(w, h, { x = 0, y = 0 } = {}) {
	return { Frame: { x, y, w, h } };
}

function fakeVideo(screenW = 800, screenH = 600) {
	return {
		screenSize: { w: screenW, h: screenH },
		screenClip: new Region(0, 0, screenW, screenH),
		blits: [],
		prints: [],
		setScreenClip(r) {
			// Video.cpp:148–158: a null clip means the whole screen, not "no clip".
			this.screenClip = r ? new Region(r) : new Region(0, 0, this.screenSize.w, this.screenSize.h);
		},
		blitSprite(spr, p, clip) {
			this.blits.push({ spr, x: p.x, y: p.y, clip: clip && new Region(clip) });
		},
		blitGameSprite(spr, p) {
			this.blits.push({ spr, x: p.x, y: p.y, clip: null });
		},
		drawRect() {},
		// Drawing-buffer stack (Video::PushDrawingBuffer); DrawWindows pushes each
		// window back buffer and the screen-sized HUD buffer over it.
		bufferStack: [],
		drawingBuffer: null,
		createBuffer(rect, format = 0) {
			return {
				rect: new Region(rect),
				format,
				origin() {
					return new Point(this.rect.x, this.rect.y);
				},
				setOrigin(p) {
					this.rect.x = p.x;
					this.rect.y = p.y;
				},
				clear() {},
			};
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
		blitVideoBuffer() {},
	};
}

function stubFont(size = new Size(20, 8)) {
	return {
		prints: [],
		stringSize(string, metrics = null) {
			if (metrics) {
				metrics.numChars = string.length;
				metrics.numLines = 1;
			}
			return new Size(size.w, size.h);
		},
		print(rgn, string, alignment, colors, video) {
			this.prints.push({ x: rgn.x, y: rgn.y, w: rgn.w, h: rgn.h, string, alignment, colors });
			video?.prints.push({ x: rgn.x, y: rgn.y, string });
		},
	};
}

const COLORS = { fg: { r: 255 }, bg: { r: 0 } };

// ─── TooltipBackground (Tooltip.cpp:13–80) ───────────────────────────────────

test("TooltipBackground: ctor contract + defaults (Tooltip.cpp:13–20, Tooltip.h:15–17)", () => {
	assert.throws(() => new TooltipBackground(null), /background/);
	const bg = sprite(100, 20);
	assert.throws(() => new TooltipBackground(bg, sprite(8, 20)), /curl/);
	const tb = new TooltipBackground(bg);
	assert.equal(tb.animationSpeed, 0);
	assert.equal(tb.animationPos, 9999, "no animation → far-right sentinel until clamped");
	assert.equal(tb.margin, 5);
	assert.deepEqual(
		{ w: tb.maxTextSize().w, h: tb.maxTextSize().h },
		{ w: 90, h: 20 },
		"MaxTextSize = bg.w − margin*2 × bg.h",
	);
	tb.setMargin(10);
	assert.equal(tb.maxTextSize().w, 80);
});

test("TooltipBackground: Reset seeds the unroll from the curls when animated (cpp:22–30)", () => {
	const tb = new TooltipBackground(sprite(100, 20), sprite(8, 20), sprite(7, 20));
	assert.equal(tb.animationPos, 9999);
	tb.setAnimationSpeed(10);
	assert.equal(tb.animationPos, 9999, "Reset only runs from the setters/SetText");
	tb.reset();
	assert.equal(tb.animationPos, 15, "left.w + right.w");
});

test("TooltipBackground: Draw blits paper+curls, clips text, advances and clamps (cpp:47–80)", () => {
	const center = sprite(100, 20, { x: 2, y: 1 });
	const left = sprite(8, 20);
	const right = sprite(7, 20, { x: 3 });
	const tb = new TooltipBackground(center, left, right);
	tb.setAnimationSpeed(10);
	tb.setMargin(5);
	tb.reset(); // animationPos = 15
	const video = fakeVideo();
	// text rect (the caller's centered text region)
	tb.draw(video, new Region(100, 50, 40, 8));

	// rgn expands by margin: x=95 w=50; dp.x = 95 + 25 − 7 = 113; dp.y = 50
	const dp = { x: 113, y: 50 };
	// bgclip = (dp.x + left.w, dp.y − bg.Frame.y, animationPos+1 − curls, bg.h)
	const clip = { x: dp.x + 8, y: dp.y - 1, w: 16 - 15, h: 20 };
	const wantClip = new Region(clip.x, clip.y, clip.w, clip.h);
	assert.deepEqual(video.blits[0], { spr: center, x: dp.x + 2 + 3, y: dp.y, clip: wantClip });
	assert.deepEqual({ x: video.blits[1].x, y: video.blits[1].y }, { x: dp.x, y: dp.y }, "left curl");
	assert.deepEqual(
		{ x: video.blits[2].x, y: video.blits[2].y },
		{ x: dp.x + 15 - 1, y: dp.y },
		"right curl offsets by animationPos",
	);
	assert.deepEqual(
		new Region(
			video.screenClip.origin.x,
			video.screenClip.origin.y,
			video.screenClip.size.w,
			video.screenClip.size.h,
		),
		wantClip,
		"text clipped to the paper",
	);
	// maxw = min(90, 50) + 8 + 7 = 65; 15 + 10 = 25
	assert.equal(tb.animationPos, 25);

	tb.setAnimationSpeed(1000);
	tb.draw(video, new Region(100, 50, 40, 8));
	assert.equal(tb.animationPos, 1025, "upstream does not clamp the overshoot in the same draw");
	tb.draw(video, new Region(100, 50, 40, 8));
	assert.equal(tb.animationPos, 65, "the next draw clamps at maxw");
});

test("TooltipBackground: speed-0 draw starts at the 9999 sentinel, then clamps (cpp:28,74–79)", () => {
	const tb = new TooltipBackground(sprite(100, 20), sprite(8, 20), sprite(7, 20));
	const video = fakeVideo();
	tb.draw(video, new Region(100, 50, 40, 8));
	assert.equal(tb.animationPos, 65);
});

// ─── Tooltip (Tooltip.cpp:83–126) ────────────────────────────────────────────

test("Tooltip: SetText sizes against MaxTextSize and resets the background (cpp:89–100)", () => {
	const font = stubFont(new Size(40, 9));
	const tb = new TooltipBackground(sprite(100, 20), sprite(8, 20), sprite(7, 20));
	tb.setAnimationSpeed(10);
	tb.reset();
	const tt = new Tooltip("Hello", font, COLORS, tb);
	assert.deepEqual({ w: tt.textSize.w, h: tt.textSize.h }, { w: 40, h: 9 });
	assert.equal(tb.animationPos, 15, "SetText resets the paper");
	assert.equal(tt.getText(), "Hello");
});

test("Tooltip: empty text draws nothing (cpp:109–111)", () => {
	const font = stubFont();
	const tt = new Tooltip("", font, COLORS, null);
	const video = fakeVideo();
	tt.draw(video, new Point(10, 10));
	assert.equal(font.prints.length, 0);
	assert.equal(video.blits.length, 0);
});

test("Tooltip: centers text, backgrounds it, and prints CENTER|MIDDLE (cpp:107–126)", () => {
	const font = stubFont(new Size(40, 8));
	const tb = new TooltipBackground(sprite(100, 20), sprite(8, 20), sprite(7, 20));
	const tt = new Tooltip("Hi", font, COLORS, tb);
	const video = fakeVideo();
	tt.draw(video, new Point(100, 60));

	// textr = pos − trunc(w/2) → x = 80
	assert.equal(font.prints.length, 1);
	const p = font.prints[0];
	assert.equal(p.x, 80, "text centered at pos");
	assert.equal(p.h, 20, "height replaced by MaxTextSize().h");
	assert.equal(p.y, 60 - 10, "then centered vertically");
	assert.equal(p.alignment, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
	assert.equal(p.colors, COLORS);
	// the paper was drawn for the centered text rect (x=80 w=40)
	assert.equal(video.blits.length, 3);
});

test("Tooltip: no background → text stays at the centered position (cpp:107–126)", () => {
	const font = stubFont(new Size(40, 8));
	const tt = new Tooltip("Hi", font, COLORS, null);
	const video = fakeVideo();
	tt.draw(video, new Point(100, 60));
	const p = font.prints[0];
	assert.deepEqual({ x: p.x, y: p.y, w: p.w, h: p.h }, { x: 80, y: 60, w: 40, h: 8 });
});

// ─── Control action numbers + hover actions (Control.h:61–80, Control.cpp:296–304)

test("ControlAction numbers mirror GUIDefines IE_ACT_* (Control.h:61–80)", () => {
	assert.deepEqual(
		{
			Click: ControlAction.Click,
			Drag: ControlAction.Drag,
			Hover: ControlAction.Hover,
			HoverBegin: ControlAction.HoverBegin,
			HoverEnd: ControlAction.HoverEnd,
			ValueChange: ControlAction.ValueChange,
			DragDropCreate: ControlAction.DragDropCreate,
			DragDropSource: ControlAction.DragDropSource,
			DragDropDest: ControlAction.DragDropDest,
			CustomAction: ControlAction.CustomAction,
			EndReached: ControlAction.EndReached,
		},
		{
			Click: 0,
			Drag: 1,
			Hover: 2,
			HoverBegin: 3,
			HoverEnd: 4,
			ValueChange: 5,
			DragDropCreate: 6,
			DragDropSource: 7,
			DragDropDest: 8,
			CustomAction: 9,
			EndReached: 9,
		},
	);
});

test("Control: MouseEnter/MouseLeave fire HoverBegin/HoverEnd (Control.cpp:296–304)", () => {
	const control = new Control(new Region(0, 0, 10, 10));
	const fired = [];
	control.setAction(ControlAction.HoverBegin, () => fired.push("begin"));
	control.setAction(ControlAction.HoverEnd, () => fired.push("end"));
	control.mouseEnter({});
	control.mouseLeave({});
	assert.deepEqual(fired, ["begin", "end"]);
});

test("View: SetTooltip trims for vertical alignment (View.cpp:658–662)", () => {
	const control = new Control(new Region());
	control.setTooltip("  padded  ");
	assert.equal(control.tooltip, "padded");
	assert.equal(control.tooltipText(), "padded");
});

// ─── Window hover plumbing (Window.cpp:226–231,361–386) ──────────────────────

function makeManager(clock = { now: 1000 }) {
	const font = stubFont();
	const tooltip = new Tooltip("", font, COLORS, null);
	const services = {
		getScreenSize: () => ({ w: 800, h: 600 }),
		getMilliseconds: () => clock.now,
		createTooltip: () => tooltip,
	};
	const manager = new WindowManager(services);
	WindowManager.TooltipTime = 0;
	WindowManager.setTooltipDelay(500);
	return { manager, tooltip, font, services };
}

const move = (x, y) => ({
	type: EventType.MouseMove,
	pos: new Point(x, y),
	mod: 0,
	buttonStates: 0,
});

test("Window: hoverView follows the mouse and hands the tooltip to the manager (Window.cpp:361–386)", () => {
	const { manager } = makeManager();
	const win = manager.makeWindow(new Region(10, 10, 100, 100));
	const ctrl = new Button(new Region(0, 0, 40, 40));
	ctrl.setTooltip("Tip");
	win.addSubview(ctrl);

	manager.dispatchEvent(move(20, 20)); // window-local (10,10) → control
	assert.equal(win.hoverView, ctrl);
	assert.equal(win.tooltipText(), "Tip");
	assert.equal(manager.hoverWin, win);

	manager.dispatchEvent(move(90, 90)); // window body, no control
	assert.equal(win.hoverView, null);
	assert.equal(win.tooltipText(), "");
});

test("Window: removed hover subtree hands the hover to its parent (Window.cpp:104–108)", () => {
	const { manager } = makeManager();
	const win = manager.makeWindow(new Region(0, 0, 100, 100));
	const parent = new Control(new Region(0, 0, 60, 60));
	const child = new Control(new Region(0, 0, 20, 20));
	parent.addSubview(child);
	win.addSubview(parent);
	manager.dispatchEvent(move(10, 10));
	assert.equal(win.hoverView, child);
	parent.removeSubview(child);
	assert.equal(win.hoverView, parent);
});

// ─── WindowManager tooltip lifecycle (WindowManager.cpp:420–585) ─────────────

function setup() {
	const clock = { now: 1000 };
	const env = makeManager(clock);
	const manager = env.manager;
	const win = manager.makeWindow(new Region(10, 10, 100, 100));
	const ctrl = new Button(new Region(0, 0, 40, 40));
	ctrl.setTooltip("A tip");
	win.addSubview(ctrl);
	const video = fakeVideo();
	return { ...env, manager, win, ctrl, video, clock };
}

test("WindowManager: mouse events restart the tooltip clock; hoverWin is set (cpp:442–467)", () => {
	const { manager, win, clock } = setup();
	clock.now = 1500;
	manager.dispatchEvent(move(20, 20));
	assert.equal(manager.hoverWin, win);
	assert.equal(WindowManager.TooltipTime, 1500);
});

test("WindowManager: pointer leaving the hover window fires MouseLeave and clears it (cpp:445–449)", () => {
	const { manager, win, ctrl } = setup();
	let left = 0;
	ctrl.setAction(ControlAction.HoverEnd, () => left++);
	manager.dispatchEvent(move(20, 20));
	assert.equal(win.hoverView, ctrl);
	manager.dispatchEvent(move(500, 500)); // outside every window
	assert.equal(manager.hoverWin, null);
	assert.equal(win.hoverView, null);
	assert.equal(left, 1, "hovered control got HoverEnd");
});

test("WindowManager: tooltip waits ToolTipDelay, then draws clamped and centered (cpp:541–585)", () => {
	const { manager, tooltip, font, video, clock } = setup();
	manager.dispatchEvent(move(20, 20)); // TooltipTime = 1000
	assert.equal(WindowManager.ToolTipDelay, 500);

	manager.drawWindows(video); // 1000 < 1500 → nothing yet
	assert.equal(font.prints.length, 0);
	assert.equal(tooltip.getText(), "");

	clock.now = 1500;
	manager.drawWindows(video);
	assert.equal(tooltip.getText(), "A tip", "text set once the deadline passes");
	// textSize (20,8) → halfW 26, halfH 15. Cursor at the last event (20,20):
	// x = clamp(20, 26, 774) = 26; y = clamp(20, 26, 585) = 26 (y uses halfW).
	assert.equal(font.prints.length, 1);
	assert.deepEqual(
		{ x: font.prints[0].x, y: font.prints[0].y },
		{ x: 26 - 10, y: 26 },
		"centered on the clamped cursor",
	);
});

test("WindowManager: a held press suppresses the tooltip and restarts its clock (cpp:537–540)", () => {
	const { manager, tooltip, font, video, clock } = setup();
	manager.dispatchEvent(move(20, 20));
	clock.now = 1500;
	manager.drawWindows(video);
	assert.equal(tooltip.getText(), "A tip");

	// press inside the control: WindowManager sets trackingWin
	manager.dispatchEvent({
		type: EventType.MouseDown,
		pos: new Point(20, 20),
		button: 1,
		buttonStates: 1,
		mod: 0,
	});
	clock.now = 2500;
	manager.drawWindows(video);
	assert.equal(WindowManager.TooltipTime, 2500, "clock nudged on every drawn frame while held");
});

test("WindowManager: MOUSE_NO_TOOLTIPS feedback skips DrawTooltip (cpp:532–534)", () => {
	const { manager, tooltip, font, video, clock } = setup();
	manager.dispatchEvent(move(20, 20));
	clock.now = 1500;
	const old = manager.setCursorFeedback(CursorFeedback.MOUSE_NO_TOOLTIPS);
	assert.equal(old, 0);
	manager.drawWindows(video);
	assert.equal(tooltip.getText(), "");
	assert.equal(font.prints.length, 0);
});

test("WindowManager: TAB drops the remaining tooltip delay (cpp:450–453)", () => {
	const { manager } = setup();
	manager.dispatchEvent(move(20, 20)); // TooltipTime = 1000
	WindowManager.TooltipTime = 1200;
	manager.dispatchEvent({ type: EventType.KeyDown, keycode: GEM_KEY.TAB, mod: 0 });
	assert.equal(WindowManager.TooltipTime, 700, "1200 − 500");
});

test("WindowManager: empty tooltip text draws nothing even when hovered (cpp:571–575)", () => {
	const { manager, win, font, video } = setup();
	win.hoverView = null;
	win.tooltip = "";
	manager.dispatchEvent(move(90, 90));
	manager.drawWindows(video);
	assert.equal(font.prints.length, 0);
});
