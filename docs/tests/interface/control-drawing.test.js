// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/interface/control-drawing.md.
//
// Every control here paints through the Video seam, so its draw law is a call
// sequence: which sprite, at which rect, with which flag. The tests use the
// page's own literal numbers (step tables, insets, one-pixel/style quirks) and
// compute the expected values independently (a BigInt tick_t shift, the Count
// formula) instead of replaying the port's expression.

import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonFlags, ButtonState } from "../../../packages/engine/src/core/GUI/Button.js";
import {
	ColorAnimation,
	ColorCycle,
	PointAnimation,
} from "../../../packages/engine/src/core/GUI/GUIAnimation.js";
import { Progressbar } from "../../../packages/engine/src/core/GUI/Progressbar.js";
import {
	ScrollBar,
	ScrollBarImage,
	SLIDER_HORIZONTAL,
} from "../../../packages/engine/src/core/GUI/ScrollBar.js";
import { Slider } from "../../../packages/engine/src/core/GUI/Slider.js";
import { TextEdit, TextEditFlags } from "../../../packages/engine/src/core/GUI/TextEdit.js";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	IE_FONT_SINGLE_LINE,
} from "../../../packages/engine/src/core/GUI/TextSystem/Font.js";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color, ColorBlack, ColorWhite } from "../../../packages/engine/src/core/RGBAColor.js";

/** Sprite stand-in: only Frame + the transparency answer DrawSelf asks for. */
const sprite = (w, h, { x = 0, y = 0, transparent = true } = {}) => ({
	Frame: { x, y, w, h, size: { w, h } },
	hasTransparency: () => transparent,
});

function recordingVideo() {
	const video = {
		screenClip: new Region(0, 0, 400, 400),
		blits: [],
		tinted: [],
		rects: [],
		blitSprite(spr, p, clip, flags) {
			video.blits.push({ spr, x: p.x, y: p.y, clip: clip ? new Region(clip) : null, flags });
		},
		blitGameSprite(spr, p, flags, tint) {
			video.tinted.push({ spr, x: p.x, y: p.y, flags, tint });
		},
		drawRect(rgn, color, fill, flags) {
			video.rects.push({ rgn: new Region(rgn), color, fill, flags });
		},
		createSprite: () => null,
	};
	return video;
}

/** C++'s `ColorCycleSteps[(time >> speed) & 7]` over the 64-bit unsigned tick_t. */
function cycleStep(t, speed) {
	const steps = [6, 4, 2, 0, 2, 4, 6, 8];
	const shifted = (BigInt.asUintN(64, BigInt(t)) >> BigInt(speed)) & 7n;
	return steps[Number(shifted)];
}

test("ColorCycle: the step table, the 64-bit unsigned shift and the alpha-from-c1 blend", () => {
	const cycle = new ColorCycle(0);
	// GUIAnimation.cpp:10–16 — the eight entry points, sampled by the clock itself.
	for (let t = 0; t < 8; t++) {
		cycle.advanceTime(t);
		assert.equal(cycle.stepValue(), cycleStep(t, 0), `speed 0, t=${t}`);
	}
	// The shift is on a 64-bit `unsigned long tick_t` (globals.h:160), not a uint32:
	// a clock past 2^32 keeps its own phase (this is what r1680 fixed).
	for (const t of [0x8000, 0x8080, 2 ** 32 + 500, 2 ** 40 + 7]) {
		cycle.advanceTime(t);
		assert.equal(cycle.stepValue(), cycleStep(t, 0), `speed 0, t=${t}`);
	}
	// A negative operand — ColorAnimation advances with `time − timeOffset`
	// (GUIAnimation.cpp:50–54) — wraps exactly like the C++ unsigned subtraction.
	cycle.advanceTime(-8);
	assert.equal(cycle.stepValue(), cycleStep(-8, 0));

	// Blend (GUIAnimation.cpp:18–27): weighted RGB, `a = c1.a` ("we dont waste our
	// time with the alpha component"); the >>3 truncation is the law.
	cycle.advanceTime(0); // step 6
	const mix = cycle.blend(new Color(255, 255, 255, 12), new Color(0, 0, 0, 200));
	assert.deepEqual([mix.r, mix.g, mix.b, mix.a], [191, 191, 191, 12]);
	cycle.advanceTime(2); // step 2
	const low = cycle.blend(new Color(1, 1, 1, 7), new Color(255, 255, 255, 8));
	assert.deepEqual([low.r, low.g, low.b, low.a], [191, 191, 191, 7], "(1*2 + 255*6) >> 3");
});

test("ColorAnimation blends reversed, repeats forever, and seeds its 64-bit time offset", () => {
	// The parameterized ctor forces both alphas opaque and starts the cycle at
	// frame 0 over the host clock (GUIAnimation.h:97–112).
	const now = 2 ** 33 + 1000;
	const anim = new ColorAnimation(new Color(10, 20, 30, 1), new Color(40, 50, 60, 2), false, now);
	assert.deepEqual([anim.begin.a, anim.end.a], [255, 255]);
	assert.equal(anim.timeOffset, cycleIndex(now, 7));
	// GenerateNext blends (end, begin) — at the top step the mix IS `end`, which is
	// what HasEnded compares against (GUIAnimation.cpp:50–59).
	const t = anim.timeOffset + 7 * 128; // (t >> 7) & 7 == 7 → step 8
	const out = anim.next(t);
	assert.deepEqual([out.r, out.g, out.b], [40, 50, 60]);
	assert.equal(anim.hasEnded(), true);
	// repeat → HasEnded is false forever, so Button's pulsating border never stops.
	const repeat = new ColorAnimation(new Color(1, 1, 1), new Color(2, 2, 2), true, 0);
	assert.equal(repeat.hasEnded(), false);
	// The no-argument instance is the ended, fully transparent default: that is why
	// Button may tint with it unconditionally.
	assert.equal(new ColorAnimation().hasEnded(), true);
	// PointAnimation truncates toward zero and returns `end` once t >= endtime.
	const point = new PointAnimation(new Point(0, 0), new Point(-10, -3), 100, 0);
	assert.deepEqual(point.next(30), new Point(-3, 0), "trunc(-3) and trunc(-0.9)");
	assert.equal(point.next(100).equals(new Point(-10, -3)), true);
});

/** `(GetMilliseconds() >> speed) & 7` over the 64-bit tick_t — the ctor's seed. */
function cycleIndex(now, speed) {
	return Number((BigInt.asUintN(64, BigInt(now)) >> BigInt(speed)) & 7n);
}

test("ScrollBar: the chrome order, the trough's mixed frame.w/drawFrame.x, and the clip-free slider", () => {
	const frames = [];
	frames[ScrollBarImage.UpUnpressed] = sprite(16, 16);
	frames[ScrollBarImage.UpPressed] = sprite(16, 16, { y: 1 });
	frames[ScrollBarImage.DownUnpressed] = sprite(16, 14);
	frames[ScrollBarImage.DownPressed] = sprite(16, 14, { y: 1 });
	frames[ScrollBarImage.Trough] = sprite(16, 20, { x: 2, y: 3 });
	frames[ScrollBarImage.Thumb] = sprite(12, 10, { x: 1, y: 2 });
	const bar = new ScrollBar(new Region(0, 0, 40, 100), frames);
	const video = recordingVideo();
	bar.setValueRange(0, bar.sliderPxRange());
	const pxRange = bar.sliderPxRange();
	assert.equal(pxRange, 100 - 10 - 14 - 16, "frame.h − thumb − down − up, unclamped");
	bar.setValue(Math.round(pxRange / 2));
	const drawFrame = new Region(5, 7, 30, 100); // narrower than the control's 40
	bar.drawSelf(video, drawFrame, null);

	// Trough x = trunc((frame.w − Trough.w − 1)/2) + drawFrame.x + Trough.Frame.x, and
	// the tiles step from drawFrame.y + upH by Trough.h while dy < maxy
	// (ScrollBar.cpp:133–140) — the last partial row is not filled.
	const troughX = Math.trunc((40 - 16 - 1) / 2) + 5 + 2;
	const troughYs = [];
	for (let dy = 7 + 16; dy < 7 + 100 - 14; dy += 20) troughYs.push(dy + 3);
	assert.deepEqual(troughYs, [26, 46, 66, 86]);
	assert.deepEqual(
		video.blits.map((b) => [b.spr, b.x, b.y]),
		[
			[frames[ScrollBarImage.UpUnpressed], 5, 7],
			...troughYs.map((y) => [frames[ScrollBarImage.Trough], troughX, y]),
			[
				frames[ScrollBarImage.Thumb],
				5 + 1 + Math.trunc((40 - 12 - 1) / 2),
				7 + 2 + 16 + bar.axisPosFromValue().y,
			],
			[frames[ScrollBarImage.DownUnpressed], 5, 93],
		],
	);
	// Trough x = trunc((frame.w − Trough.w − 1)/2) + drawFrame.x with the *control's*
	// frame.w (40), not the draw frame's (30); the tiles share one clip rect.
	assert.equal(video.blits[1].x, troughX);
	const clip = new Region(5, 7 + 16, 30, 100 - 14 - 16);
	assert.deepEqual(video.blits[1].clip, clip);
	assert.deepEqual(video.blits[2].clip, clip);
	// The slider blits with no clip rect at all (upstream passes NULL).
	assert.equal(video.blits.at(-2).clip, null);
});

test("ScrollBar: a horizontal bar still reads AxisPosFromValue().y, and a degenerate range parks the thumb", () => {
	const frames = [];
	frames[ScrollBarImage.UpUnpressed] = sprite(16, 16);
	frames[ScrollBarImage.DownUnpressed] = sprite(16, 16);
	frames[ScrollBarImage.Trough] = sprite(16, 20);
	frames[ScrollBarImage.Thumb] = sprite(16, 10);
	// Too short for up+thumb+down: SliderPxRange is a plain subtraction (no clamp,
	// ScrollBar.cpp:37–40), so it goes negative — and Init hands that `int` to a
	// `SetValueRange(value_t, value_t)` (ScrollBar.h:70–83), i.e. it narrows unsigned
	// (`-12` → 4294967287) while the fresh control's `Value` stays `INVALID_VALUE`
	// (`Control.h:218`), so `Control.cpp:137`'s re-clamp never runs. AxisPosFromValue then
	// computes with both: round((-12 / 4294967287) * 4294967295) = -12. The port used to keep
	// the signed max and answer Point(0, 0) through its `max <= min` early return — the oracle
	// parks the thumb *above* the trough instead (TA28-1, r2118).
	const short = new ScrollBar(new Region(0, 0, 20, 30), frames);
	assert.equal(short.sliderPxRange(), 30 - 10 - 16 - 16);
	assert.ok(short.sliderPxRange() < 0);
	assert.deepEqual(short.getValueRange(), [0, (30 - 10 - 16 - 16) >>> 0]);
	assert.deepEqual(short.axisPosFromValue(), new Point(0, -12));

	const bar = new ScrollBar(new Region(0, 0, 20, 100), frames);
	bar.setValueRange(0, bar.sliderPxRange());
	bar.setValue(29);
	// AxisPosFromValue = round((pxRange / (max − min)) * value) (ScrollBar.cpp:71–84).
	const pxRange = 100 - 10 - 16 - 16;
	assert.deepEqual(bar.axisPosFromValue(), new Point(0, Math.round((pxRange / pxRange) * 29)));
	// SLIDER_HORIZONTAL moves the same number to x; the *draw* reads .y anyway.
	bar.state |= SLIDER_HORIZONTAL;
	assert.deepEqual(bar.axisPosFromValue(), new Point(29, 0));
});

test("Progressbar: the linear Count/cap formula and the animated knob loop blit at the screen origin", () => {
	const video = recordingVideo();
	const bg = sprite(200, 10);
	const cap = sprite(20, 10, { x: 4, y: 0 });
	const linear = new Progressbar(new Region(0, 0, 200, 10));
	linear.setImages(bg, cap);
	linear.setSliderPos(new Point(3, 4), new Point(5, 6));
	linear.setValue(50);
	linear.drawSelf(video, new Region(10, 20, 200, 10));
	// Count = val * size.w / 100 as an unsigned product (Progressbar.cpp:45–56).
	const count = Math.trunc(((50 * 200) >>> 0) / 100);
	assert.deepEqual(
		video.blits.map((b) => [b.spr, b.x, b.y, b.clip?.w ?? null]),
		[
			[bg, 13, 24, count],
			[cap, 15 + count - 20, 26, null],
		],
	);
	// The animated (BG2) branch: one knob per Count step, every knob at Point().
	const knobs = [sprite(4, 4), sprite(4, 4), sprite(4, 4), sprite(4, 4)];
	const animated = new Progressbar(new Region(0, 0, 100, 10), 4);
	animated.setImages(bg, cap);
	animated.setAnimation({ getFrame: (i) => knobs[i] ?? null });
	animated.setValue(50);
	const video2 = recordingVideo();
	animated.drawSelf(video2, new Region(10, 20, 100, 10));
	assert.deepEqual(
		video2.blits.map((b) => [b.spr, b.x, b.y]),
		[
			[knobs[0], 0, 0],
			[knobs[1], 0, 0],
		],
		"Count = val * KnobStepsCount / 100 = 2, at the screen origin",
	);
	// At 100 the animated bar collapses to its backdrop at the draw frame origin.
	animated.setValue(100);
	const video3 = recordingVideo();
	animated.drawSelf(video3, new Region(10, 20, 100, 10));
	assert.deepEqual(
		video3.blits.map((b) => [b.spr, b.x, b.y]),
		[[bg, 10, 20]],
	);
});

test("Slider draws only its knob; the background image becomes the View background", () => {
	const video = recordingVideo();
	const knob = sprite(10, 20);
	const grabbed = sprite(10, 20, { y: 2 });
	const background = sprite(100, 20);
	const slider = new Slider(new Region(0, 0, 100, 20), new Point(5, 6), 4, 10);
	slider.setImage(0, knob);
	slider.setImage(1, grabbed);
	slider.setImage(2, background);
	// SetImage(Background) → View::SetBackground, so it is blitted by DrawBackground
	// and never by Slider::DrawSelf (Slider.cpp:93–109).
	assert.equal(slider.background, background);
	slider.setPosition(3);
	slider.drawSelf(video, new Region(10, 20, 100, 20));
	// p = drawFrame.origin + KnobPos, then p.x += Pos * KnobStep (Slider.cpp:22–36).
	assert.deepEqual(
		video.blits.map((b) => [b.spr, b.x, b.y, b.clip]),
		[[knob, 15 + 3 * 4, 26, null]],
	);
	slider.setState(1); // IE_GUI_SLIDER_GRABBEDKNOB
	const video2 = recordingVideo();
	slider.drawSelf(video2, new Region(10, 20, 100, 20));
	assert.equal(video2.blits[0].spr, grabbed);
});

test("TextEdit has no chrome of its own: one single-line TextContainer with the caret-inset margin", () => {
	const edit = new TextEdit(new Region(0, 0, 120, 24), 8, new Point(2, 3));
	const container = edit.subViews[0];
	// TextEdit.cpp:17–32 — middle-left single line, white on black, the CHU caret
	// offsets become the content margin (SetMargin(top, right) mirrors to bottom/left).
	assert.equal(
		container.alignment,
		IE_FONT_ALIGN_MIDDLE | IE_FONT_ALIGN_LEFT | IE_FONT_SINGLE_LINE,
	);
	assert.deepEqual(container.colors.fg, ColorWhite);
	assert.deepEqual(container.colors.bg, ColorBlack);
	// SetMargin(top, right) mirrors to bottom/left (TextContainer.h:200–203), and the
	// CHU point supplies top = p.y (3), right = p.x (2).
	assert.deepEqual(
		[container.margin.top, container.margin.right, container.margin.bottom, container.margin.left],
		[3, 2, 3, 2],
	);
	assert.equal(container.eventProxy, edit);
	// Alpha + numeric accept classes by default (TextEdit.cpp:28–30); the length
	// limit is an unsigned short, so -1 reads 65535.
	assert.equal(
		edit.flags & (TextEditFlags.Alpha | TextEditFlags.Numeric),
		TextEditFlags.Alpha | TextEditFlags.Numeric,
	);
	assert.equal(new TextEdit(new Region(0, 0, 10, 10), -1).max, 65535);
	// SetBackground(type) resolves the MOS through the window manager's image seam and
	// hands it to View::SetBackground, which is what GetTextEdit does at creation.
	const bgSprite = sprite(120, 24);
	const edit2 = new TextEdit(new Region(0, 0, 120, 24));
	edit2.window = {
		manager: { services: { getImageMgr: () => ({ getSprite2D: () => bgSprite }) } },
	};
	edit2.setBackgroundRef("GUIEDIT", 0);
	edit2.setBackground(0);
	assert.equal(edit2.background, bgSprite);
});

test("Button::DrawLabel keeps upstream's flag-vs-align asymmetry and the −5 inset", () => {
	const printed = [];
	const font = {
		stringSize(_text, metrics) {
			metrics.numLines = 1;
			return { w: 10, h: 10 };
		},
		print(rgn, text, align, colors) {
			printed.push({ rgn: new Region(rgn), align, colors });
		},
	};
	const frame = new Region(0, 0, 100, 40);
	const button = new Button(frame);
	button.font = font;
	button.text = "Go";
	button.hasText = true;
	button.anchor = new Point(5, 6);
	button.textColor = new Color(200, 100, 50, 255);
	const video = recordingVideo();

	// No ANCHOR flag: a single line plus *any* ALIGN_* bit shrinks the region by 5
	// on all four sides (Button.cpp:290–301).
	button.setFlags(ButtonFlags.ALIGN_LEFT | ButtonFlags.ALIGN_TOP, BitOp.OR);
	button.drawLabel(video, frame);
	assert.deepEqual(printed.at(-1).rgn, new Region(5, 5, 90, 30));
	assert.equal(printed.at(-1).align, IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_TOP);

	// PICTURE|ANCHOR with ALIGN_LEFT: the LEFT bit is read from *flags*.
	button.setFlags(ButtonFlags.PICTURE | ButtonFlags.ANCHOR | ButtonFlags.ALIGN_LEFT, BitOp.SET);
	button.drawLabel(video, frame);
	assert.deepEqual(printed.at(-1).rgn, new Region(5, 0, 95, 40));

	// …but the RIGHT case is read from the computed *align*, and only trims w.
	button.setFlags(ButtonFlags.PICTURE | ButtonFlags.ANCHOR | ButtonFlags.ALIGN_RIGHT, BitOp.SET);
	button.drawLabel(video, frame);
	assert.deepEqual(printed.at(-1).rgn, new Region(0, 0, 95, 40));
	assert.equal(printed.at(-1).align, IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_MIDDLE);

	// ANCHOR alone moves both axes and trims both sizes.
	button.setFlags(ButtonFlags.ANCHOR | ButtonFlags.ALIGN_BOTTOM, BitOp.SET);
	button.drawLabel(video, frame);
	assert.deepEqual(printed.at(-1).rgn, new Region(5, 6, 95, 34));

	// A disabled button dims the text with an ieByte truncation (Button.cpp:303–308).
	button.setFlags(ButtonFlags.ANCHOR | ButtonFlags.ALIGN_BOTTOM, BitOp.SET);
	button.state = ButtonState.DISABLED;
	button.drawLabel(video, frame);
	const dimmed = printed.at(-1).colors.fg;
	assert.deepEqual([dimmed.r, dimmed.g, dimmed.b], [132, 66, 33]);
});
