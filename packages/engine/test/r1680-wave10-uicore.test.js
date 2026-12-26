// SPDX-License-Identifier: GPL-2.0-or-later
// r1680 wave-10 uicore LOW pins:
//   W10-UIC-4  WindowManager::DrawWindows DebugMode::WINDOWS rects are OUTSET
//              (WindowManager.cpp:712–725, Region::ExpandAllSides)
//   W10-UIC-6  Button::QueryText exists, so TooltipText prefixes the label
//              (Button.h:132, Button.cpp:433–435)
//   W10-UIC-7  View::Draw's DebugMode::VIEWS overlay (View.cpp:271–305)
//   W10-UIC-8  tick_t is `unsigned long` (globals.h:160): no uint32 shift
//              (GUIAnimation.cpp:16–19, GUIAnimation.h:109)
//   W10-UIC-9  MapNoteAtPoint's flag radius (MapControl.cpp:244–247)
//   W10-UIC-10 ScrollBar::ScrollTo with a zero pixel range (ScrollBar.cpp:61–69)
//   W10-UIC-11 the tooltip Clamp order (globals.h:263, WindowManager.cpp:578–580)
//   W10-UIC-5  Window::OnControllerButtonDown closes on BACK (Window.cpp:697–705)
import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControllerButton, GEM_MOD, gemFunctionX, setModState } from "../src/core/GUI/EventMgr.js";
import { ColorAnimation, ColorCycle } from "../src/core/GUI/GUIAnimation.js";
import { MapControl } from "../src/core/GUI/MapControl.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getDictionary } from "../src/core/Interface.js";

/** A video stub that records every drawRect. */
function fakeVideo() {
	const rects = [];
	return {
		rects,
		screenClip: new Region(0, 0, 1000, 1000),
		setScreenClip() {},
		drawRect(rgn, color, filled) {
			rects.push([rgn.x, rgn.y, rgn.w, rgn.h, color, filled]);
		},
	};
}

/** A video stub rich enough for WindowManager::DrawWindows (HUD buffer + blits). */
function fakeWindowVideo(screenSize = { w: 640, h: 480 }) {
	const rects = [];
	const buffer = { rect: new Region(0, 0, screenSize.w, screenSize.h), clear() {} };
	return {
		rects,
		screenSize,
		screenClip: new Region(0, 0, screenSize.w, screenSize.h),
		setScreenClip() {},
		createBuffer: () => buffer,
		destroyBuffer() {},
		blitVideoBuffer() {},
		pushDrawingBuffer() {},
		popDrawingBuffer() {},
		blitSprite() {},
		blitGameSprite() {},
		drawRect(rgn, color, filled) {
			rects.push([rgn.x, rgn.y, rgn.w, rgn.h, color, filled]);
		},
	};
}

/** A tooltip stub whose draw() records the clamp result. */
function fakeTooltip() {
	const tt = {
		text: "",
		pos: null,
		setText(t) {
			tt.text = t;
		},
		getText() {
			return tt.text;
		},
		textSize: new Size(200, 10),
		draw(_video, p) {
			tt.pos = p;
		},
	};
	return tt;
}

test("W10-UIC-4: the WINDOWS debug rects are drawn outside the frame (ExpandAllSides)", () => {
	const video = fakeWindowVideo();
	const videoRects = video.rects;
	const manager = new WindowManager({
		getScreenSize: () => ({ w: 640, h: 480 }),
		createTooltip: () => fakeTooltip(),
		gameWindowDrawnExternally: true, // the empty-stack bail (:629–631) is for the engine path
	});
	manager.trackingWin = { frame: new Region(100, 100, 50, 40) };
	// drawMouse runs after the debug rects: a hover window needs its tooltip/cursor hooks
	manager.hoverWin = {
		frame: new Region(200, 200, 60, 30),
		tooltipText: () => "",
		cursor: () => null,
		isDisabledCursor: () => false,
	};
	setDebugMode(DebugMode.WINDOWS);
	try {
		manager.drawWindows(video);
	} finally {
		setDebugMode(~DebugMode.WINDOWS, 2); // BitOp.NAND
	}
	// Region::ExpandAllSides(5) on (100,100,50,40) → (95,95,60,50)
	assert.ok(
		videoRects.some((r) => r[0] === 95 && r[1] === 95 && r[2] === 60 && r[3] === 50),
		`tracking window outset by 5, got ${JSON.stringify(videoRects)}`,
	);
	// Region::ExpandAllSides(10) on (200,200,60,30) → (190,190,80,50)
	assert.ok(
		videoRects.some((r) => r[0] === 190 && r[1] === 190 && r[2] === 80 && r[3] === 50),
		`hover window outset by 10, got ${JSON.stringify(videoRects)}`,
	);
});

test("W10-UIC-6: Button::QueryText returns the raw Text, so TooltipText shows the label", () => {
	const dictionary = getDictionary(); // Button.cpp:402 reads Interface::GetDictionary
	const previous = dictionary.get("Hotkeys On Tooltips");
	dictionary.set("Hotkeys On Tooltips", 1); // Button.cpp:402 gates on it
	try {
		checkHotkeyTooltip();
	} finally {
		if (previous === undefined) dictionary.delete?.("Hotkeys On Tooltips");
		else dictionary.set("Hotkeys On Tooltips", previous);
	}

	function checkHotkeyTooltip() {
		const button = new Button(new Region(0, 0, 40, 20));
		button.setText("Attack");
		assert.equal(button.queryText(), "Attack", "Button.h:132 returns Text");
		// Button.cpp:420–435 — GEM_FUNCTION1 is "F1"; the label follows ": "
		button.window = { registerHotKeyCallback: () => true }; // Button.cpp:697 local binding
		assert.equal(button.setHotKey(gemFunctionX(1)), true); // F1 = 0x90 (EventMgr.h:58)
		const tip = button.tooltipText();
		assert.equal(tip, "F1: Attack", `hotkey prefix + label, got ${JSON.stringify(tip)}`);
		// a button-owned tooltip wins over the label (Button.cpp:433)
		button.tooltip = "Custom";
		assert.equal(button.tooltipText(), "F1: Custom");
	}
});

test("W10-UIC-7: DebugMode::VIEWS draws the per-view outline and its identity text", () => {
	const rects = [];
	const prints = [];
	const font = {
		stringSize: () => new Size(80, 20),
		print(rgn, string) {
			prints.push([rgn.x, rgn.y, string]);
		},
	};
	const view = new View(new Region(10, 10, 40, 30));
	const video = {
		screenClip: new Region(0, 0, 640, 480),
		setScreenClip() {},
		drawRect(rgn, color, filled) {
			rects.push([rgn.x, rgn.y, rgn.w, rgn.h, color, filled]);
		},
	};
	const manager = { services: { getTextFont: () => font } };
	view.window = { frame: new Region(0, 0, 320, 200), manager };
	view.scriptingRefs.push({ Id: 7, scriptingGroup: () => "GUICTRL" }); // View.cpp:284–288
	const drawFrame = view.drawingFrame();
	setDebugMode(DebugMode.VIEWS);
	try {
		view.debuginfo = true; // what mouseEnter sets (View.cpp:712–714)
		view.draw(video);
		assert.ok(
			rects.some(
				(r) =>
					r[0] === drawFrame.x &&
					r[1] === drawFrame.y &&
					r[2] === drawFrame.w &&
					r[4].r === 0 &&
					r[4].g === 0xff,
			),
			`green outline for a clean view, got ${JSON.stringify(rects)}`,
		);
		assert.equal(prints.length, 1, "the identity text is printed once");
		assert.match(prints[0][2], /^id: /);
		assert.match(prints[0][2], /grp: /);
		assert.match(prints[0][2], /type:View/);
		// the text sits on a filled black backing rect (View.cpp:299)
		assert.ok(rects.some((r) => r[5] === true && r[4].r === 0 && r[4].g === 0 && r[4].b === 0));
	} finally {
		setDebugMode(~DebugMode.VIEWS, 2); // BitOp.NAND
	}
});

test("W10-UIC-7b: without CTRL/hover the VIEWS overlay draws no text", () => {
	const prints = [];
	const view = new View(new Region(10, 10, 40, 30));
	view.window = {
		frame: new Region(0, 0, 320, 200),
		manager: {
			services: {
				getTextFont: () => ({ stringSize: () => new Size(1, 1), print: () => prints.push(1) }),
			},
		},
	};
	const video = {
		screenClip: new Region(0, 0, 640, 480),
		setScreenClip() {},
		drawRect() {},
	};
	setModState(GEM_MOD.CTRL, false);
	setDebugMode(DebugMode.VIEWS);
	try {
		view.debuginfo = false;
		view.draw(video);
		assert.equal(prints.length, 0, "no hover and no CTRL: outline only");
	} finally {
		setDebugMode(~DebugMode.VIEWS, 2); // BitOp.NAND
	}
});

test("W10-UIC-8: tick_t is 64-bit, so the shimmer phase survives past 2^32 ms", () => {
	const cycle = new ColorCycle(7);
	// upstream: ColorCycleSteps[(time >> 7) & 7]; time = 2^32 + 384 → (33554432+3) & 7 = 3
	cycle.advanceTime(2 ** 32 + 384);
	assert.equal(cycle.step, [6, 4, 2, 0, 2, 4, 6, 8][3], "index 3 of the cycle");
	// a uint32 shift would have produced 384 >>> 7 = 3 as well, so also pin a case the
	// truncation breaks: 2^32 ms is index 0 with a 64-bit tick and 0 with 32 bits, but
	// 2^32 + 2^7 * 5 wraps to 5 with no truncation and 5 after wrapping too — the
	// difference appears for `time - timeOffset` going negative (ColorAnimation).
	const anim = new ColorAnimation(
		{ r: 0, g: 0, b: 0, a: 0 },
		{ r: 8, g: 8, b: 8, a: 0 },
		true,
		2 ** 32 + 128,
	);
	assert.equal(anim.timeOffset, ((2 ** 32 + 128) / 128) & 7, "no uint32 truncation");
	assert.equal(anim.cycle.step, 0);
});

test("W10-UIC-9: a present but zero-width flag frame yields radius 0, not 5", () => {
	const map = {
		getSize: () => new Size(100, 100), // mosRgn is 100x100 → scalar 1
		mapNoteAtPoint: (_p, radius) => radius,
	};
	const mapFlags = { getFrame: () => ({ Frame: { w: 0, h: 8 } }) };
	const control = new MapControl(new Region(0, 0, 100, 100), mapFlags, {});
	control.MyMap = map;
	control.mosRgn = new Region(0, 0, 100, 100);
	assert.equal(control.mapNoteAtPoint(new Point(10, 10)), 0, "mapFlags present, w=0 → 0");
	// the 5 fallback is for a *missing* flag sprite (MapControl.cpp:247)
	const bare = new MapControl(new Region(0, 0, 100, 100), null, {});
	bare.MyMap = map;
	bare.mosRgn = new Region(0, 0, 100, 100);
	assert.equal(bare.mapNoteAtPoint(new Point(10, 10)), 5, "no mapFlags → 5");
});

test("W10-UIC-10: ScrollTo with a zero pixel range resets to the range start", () => {
	const thumb = { Frame: { w: 20, h: 20 } };
	const button = { Frame: { w: 20, h: 20 } };
	// frame.h = 40, two buttons 20+20, thumb 20 → pxRange = -20 (degenerate but not zero)
	const bar = new ScrollBar(new Region(0, 0, 20, 40), [
		button,
		button,
		button,
		button,
		button,
		thumb,
	]);
	bar.setValueRange(0, 100);
	bar.setValue(50);
	bar.scrollTo({ y: 10 }); // Clamp(10, 0, -20) = 0 → 0 / -20 = -0 → range start
	assert.equal(bar.value, 0, "negative travel clamps to the range start, never NaN");

	// pxRange exactly 0: 0/0 upstream is UB, the port commits to the range start
	const zero = new ScrollBar(new Region(0, 0, 20, 40), [
		button,
		button,
		button,
		button,
		button,
		{ Frame: { w: 20, h: 40 } },
	]);
	zero.setValueRange(0, 100);
	zero.setValue(50);
	zero.scrollTo({ y: 10 });
	assert.equal(zero.value, 0, "zero travel is a logged reset to min, not NaN");
	assert.ok(Number.isFinite(zero.value));
});

test("W10-UIC-11: the tooltip clamp is max(lo, min(n, hi)) — lo wins when hi < lo", () => {
	const previousTime = WindowManager.TooltipTime;
	const tt = fakeTooltip();
	tt.text = "a wide tooltip";
	const manager = new WindowManager({
		getMilliseconds: () => 1000,
		createTooltip: () => tt,
		getScreenSize: () => ({ w: 100, h: 100 }),
	});
	manager.hoverWin = { tooltipText: () => tt.text };
	manager.tooltip.reset = false;
	WindowManager.TooltipTime = 1;
	WindowManager.ToolTipDelay = 0;
	try {
		manager.drawTooltip({}, new Point(50, 50));
		// halfW = 200/2 + 16 = 116 > screen.w - halfW = -16, so Clamp<T>(n, 116, -16)
		// = max(116, min(n, -16)) = 116 (upstream); min(max(n,116),-16) returned -16.
		assert.equal(tt.pos.x, 116, "the lower bound wins");
		// y uses halfW as its LOWER bound (:580) and screen.h - halfH = 84 as the
		// upper one, so max(116, min(50, 84)) = 116: the same lo-wins quirk.
		assert.equal(tt.pos.y, 116, "the y lower bound is halfW, as upstream");
	} finally {
		WindowManager.TooltipTime = previousTime;
	}
});

test("W10-UIC-5: Window::OnControllerButtonDown closes on controller BACK", () => {
	let closed = 0;
	const window = new Window(new Region(0, 0, 100, 100));
	window.close = () => {
		closed++;
	};
	assert.equal(window.onControllerButtonDown({ button: ControllerButton.BACK }), true);
	assert.equal(closed, 1, "BACK closes the window (Window.cpp:699–702)");

	// everything else falls through to `View::OnControllerButtonDown` (View.cpp:846–892): A is the left button
	const downs = [];
	window.onMouseDown = (point, me) => {
		downs.push([point.x, point.y, me.buttonStates]);
		return true;
	};
	assert.equal(
		window.onControllerButtonDown({
			button: ControllerButton.A,
			mouse: new Point(5, 6),
			value: 0,
			gamepad: 0,
		}),
		true,
	);
	assert.equal(downs.length, 1, "A reaches View's mouse-button path");
	assert.equal(closed, 1, "and does not close the window");
});

test("ViewFlags still exposes Invisible (sanity for the View subclass in this file)", () => {
	assert.equal(typeof ViewFlags.Invisible, "number");
});
