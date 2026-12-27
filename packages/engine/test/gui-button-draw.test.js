// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1018: pin the GUIAnimation + Button::DrawSelf/DrawLabel + ScrollBar::DrawSelf
// ports (gemrb/core/GUI/GUIAnimation.{h,cpp}, Button.cpp:85–312, ScrollBar.cpp:114–157).

import assert from "node:assert/strict";
import test from "node:test";
import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { Button, ButtonFlags, ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import {
	ColorAnimation,
	ColorCycle,
	globalColorCycle,
	PointAnimation,
	SpriteAnimation,
} from "../src/core/GUI/GUIAnimation.js";
import { ScrollBar, ScrollBarImage, UP_PRESS } from "../src/core/GUI/ScrollBar.js";

// ─── fakes ────────────────────────────────────────────────────────────────────

/** Minimal Sprite2D stand-in: Frame + transparency answer. */
function sprite(w, h, { x = 0, y = 0, transparent = true } = {}) {
	return {
		Frame: { x, y, w, h },
		hasTransparency: () => transparent,
	};
}

/**
 * Video driver stand-in richer than gui-draw.test.js's fakeVideo: records the
 * clip rect and blit flags of every seam the ported controls touch.
 */
function fakeVideo() {
	return {
		screenClip: new Region(0, 0, 200, 200),
		blits: [], // blitSprite: {spr,x,y,clip,flags}
		tinted: [], // blitGameSprite: {spr,x,y,flags,tint}
		rects: [], // drawRect: {rgn,color,fill,flags}
		blitSprite(spr, p, clip, flags) {
			this.blits.push({
				spr,
				x: p.x,
				y: p.y,
				clip: clip ? { x: clip.x, y: clip.y, w: clip.w, h: clip.h } : null,
				flags,
			});
		},
		blitGameSprite(spr, p, flags, tint) {
			this.tinted.push({ spr, x: p.x, y: p.y, flags, tint });
		},
		drawRect(rgn, color, fill, flags) {
			this.rects.push({
				rgn: { x: rgn.x, y: rgn.y, w: rgn.w, h: rgn.h },
				color,
				fill,
				flags,
			});
		},
	};
}

/** Font stand-in (gui-draw.test.js style): 5 px/char, single line. */
function stubFont() {
	return {
		prints: [],
		stringSize(string, metrics = null) {
			if (metrics) {
				metrics.numChars = Math.min(Math.floor(metrics.size.w / 5), string.length);
				metrics.numLines = 1;
			}
			return new Size(string.length * 5, 8);
		},
		print(rgn, string, alignment, colors, video, point = null) {
			this.prints.push({
				rgn: { x: rgn.x, y: rgn.y, w: rgn.w, h: rgn.h },
				string,
				alignment,
				colors,
			});
			if (point) point.x += string.length * 5;
		},
	};
}

/**
 * Button wired through the DI seams the port uses (Button.cpp:100/113):
 * services.hasFeature (GREY_DISABLED_CONTROLS) + services.getMilliseconds (#clock).
 */
function makeButton(features = new Set(), clock = 0) {
	const services = {
		hasFeature: (f) => features.has(f),
		getMilliseconds: () => clock,
	};
	const button = new Button(new Region(0, 0, 100, 40));
	button.window = { manager: { services } };
	return button;
}

const draw = (button, video, frame = button.frame) =>
	button.drawSelf(video, new Region(frame.origin.x, frame.origin.y, frame.w, frame.h), null);

// ─── GUIAnimation (GUIAnimation.h/.cpp) ───────────────────────────────────────

test("ColorCycle: step table + Blend weighting (GUIAnimation.cpp:14–27)", () => {
	const cycle = new ColorCycle(0);
	const steps = [6, 4, 2, 0, 2, 4, 6, 8];
	for (let t = 0; t < 8; ++t) {
		cycle.advanceTime(t);
		assert.equal(cycle.stepValue(), steps[t], `step at t=${t}`);
	}
	// step 6: (255*6 + 0*2) >> 3 = 191 per channel; alpha comes from c1 (c1.a).
	cycle.advanceTime(0); // step 6
	const c1 = new Color(255, 255, 255, 12);
	const c2 = new Color(0, 0, 0, 200);
	const mix = cycle.blend(c1, c2);
	assert.deepEqual({ r: mix.r, g: mix.g, b: mix.b, a: mix.a }, { r: 191, g: 191, b: 191, a: 12 });
	// step 8 (t=7): full c1.
	cycle.advanceTime(7);
	const full = cycle.blend(c1, c2);
	assert.deepEqual({ r: full.r, g: full.g, b: full.b }, { r: 255, g: 255, b: 255 });
});

test("ColorCycle: the tick_t wrap is width-dependent (AdvanceTime, GUIAnimation.cpp:13–16)", () => {
	const cycle = new ColorCycle(0);
	// tick_t -8 is 0xFFFFFFF8 upstream: &7 == 0 → steps[0] == 6.
	cycle.advanceTime(-8);
	assert.equal(cycle.stepValue(), 6);
	// speed 7 (the global cycle): >>7 then &7.
	globalColorCycle.advanceTime(0x8000); // (32768 >>> 7) & 7 = 256 & 7 = 0
	assert.equal(globalColorCycle.stepValue(), 6);
	globalColorCycle.advanceTime(0x8080); // (32896 >>> 7) & 7 = 257 & 7 = 1
	assert.equal(globalColorCycle.stepValue(), 4);
});

test("PointAnimation: lerp endpoints, truncation, one-shot (GUIAnimation.cpp:29–53)", () => {
	const anim = new PointAnimation(new Point(0, 0), new Point(10, 3), 100, 0);
	assert.equal(anim.isPlaying(), true);
	assert.deepEqual({ x: anim.next(0).x, y: anim.next(0).y }, { x: 0, y: 0 });
	// truncation toward zero: 10*30/100 = 3, 3*30/100 = 0.9 → 0.
	assert.deepEqual({ x: anim.next(30).x, y: anim.next(30).y }, { x: 3, y: 0 });
	assert.deepEqual({ x: anim.next(50).x, y: anim.next(50).y }, { x: 5, y: 1 });
	assert.equal(anim.next(100), anim.end); // curTime >= endtime → end
	assert.equal(anim.hasEnded(), true);
	assert.equal(anim.isPlaying(), false);
	// Next stops calling GenerateNext once ended (GUIAnimation.h:41–46).
	const ended = anim.current;
	assert.equal(anim.next(12345), ended);
});

test("ColorAnimation: default = ended no-op; param ctor alpha/timeOffset/reversed blend", () => {
	// `ColorAnimation() = default` → immediately ended, so Button's default
	// overlayAnim is a no-op tint (GUIAnimation.cpp:52, Button.h:170).
	const def = new ColorAnimation();
	assert.equal(def.hasEnded(), true);
	assert.equal(def.isPlaying(), false);

	const src = new Color(10, 20, 30, 1);
	const dst = new Color(40, 50, 60, 2);
	const anim = new ColorAnimation(src, dst, false, 100000);
	// alpha is forced opaque ("we don't handle alpha", GUIAnimation.h:105–107).
	assert.equal(anim.begin.a, 255);
	assert.equal(anim.end.a, 255);
	// PORTRAIT-FLASH-1: the frame before the first next() shows the first colour, not black
	assert.deepEqual(anim.current, new Color(10, 20, 30, 255));
	assert.equal(anim.hasEnded(), false);
	// timeOffset = (now >>> 7) & 7 — `>>>` wraps tick_t, which is 32-bit here, not 64-bit (globals.h:160).
	assert.equal(anim.timeOffset, (100000 >>> 7) & 7);
	const big = new ColorAnimation(src, dst, false, 2 ** 32 + 1000);
	assert.equal(big.timeOffset, (1000 >>> 7) & 7);

	// Blend is REVERSED: cycle.Blend(end, begin) (GUIAnimation.cpp:57). With the
	// cycle at step 8 the mix is fully c1 == end → HasEnded (non-repeat).
	// generateNext advances with (time - timeOffset): pick time so (t>>>7)&7 == 7.
	const t = 2 ** 7 * 7 + anim.timeOffset; // index 7 → steps[7] == 8
	const out = anim.next(t);
	assert.deepEqual({ r: out.r, g: out.g, b: out.b }, { r: 40, g: 50, b: 60 });
	assert.equal(anim.hasEnded(), true);

	// repeat=true never ends (GUIAnimation.cpp:60–63).
	const rep = new ColorAnimation(src, dst, true, 0);
	assert.equal(rep.hasEnded(), false);
});

test("RAISEDGREY-1: the cover of a portrait takes new colours also when the clip grows", () => {
	const button = new Button(new Region(0, 0, 10, 10));
	const grey = new Color(64, 64, 64, 255);
	const [dark, bright] = [new Color(0x70, 0, 0, 255), new Color(0xf7, 0, 0, 255)];
	button.setHorizontalOverlay(0, grey, grey); // dead
	button.setHorizontalOverlay(1 / 23, dark, bright); // raised with one hit point
	assert.deepEqual(button.overlayAnim.begin, dark);
	assert.deepEqual(button.overlayAnim.end, bright);
	// healing keeps the colours, so it still does not start the pulse again (Button.cpp:671)
	const pulse = button.overlayAnim;
	button.setHorizontalOverlay(0.5, dark, bright);
	assert.equal(button.overlayAnim, pulse);
	button.setHorizontalOverlay(0.4, dark, bright);
	assert.notEqual(button.overlayAnim, pulse);
});

test("SpriteAnimation: wraps a BAM Animation (GUIAnimation.cpp:62–83)", () => {
	assert.throws(() => new SpriteAnimation(null), /null animation/);
	const anim = new SpriteAnimation({
		flags: AnimationFlags.Active | AnimationFlags.BlendBlack,
		gameAnimation: "ga",
		endReached: false,
		isActive: () => true,
		currentFrame: () => "frame0",
		_next: 1,
		nextFrame() {
			if (this._next <= 2) return `frame${this._next++}`;
			return null; // exhausted → keeps current (cpp:78–79)
		},
	});
	assert.equal(anim.current, "frame0");
	assert.equal(anim.flags, AnimationFlags.Active | AnimationFlags.BlendBlack);
	assert.equal(anim.gameAnimation, "ga");
	assert.equal(anim.isActive(), true);
	assert.equal(anim.isPlaying(), true);
	assert.equal(anim.next(1), "frame1");
	assert.equal(anim.next(2), "frame2");
	assert.equal(anim.next(3), "frame2"); // null frame → keeps current
	assert.equal(anim.hasEnded(), false);
	anim.anim.endReached = true;
	assert.equal(anim.hasEnded(), true);
	assert.equal(anim.isPlaying(), false);
	assert.equal(anim.next(4), "frame2"); // ended → no GenerateNext
});

// ─── Button::DrawSelf (Button.cpp:107–240) ────────────────────────────────────

test("Button.drawSelf: state→image pick, NULL clip, pushOffset on PRESSED", () => {
	const button = makeButton();
	const un = sprite(50, 10, { transparent: false });
	const pressed = sprite(50, 10);
	button.setImage(ButtonImage.Unpressed, un);
	button.setImage(ButtonImage.Pressed, pressed);
	const video = fakeVideo();

	button.setState(ButtonState.UNPRESSED);
	draw(button, video);
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].spr, un);
	assert.deepEqual({ x: video.blits[0].x, y: video.blits[0].y }, { x: 0, y: 0 });
	assert.equal(video.blits[0].clip, null);
	assert.equal(video.blits[0].flags, BlitFlags.NONE);

	// PRESSED: pressed image at the original frame, then the frame sinks by
	// pushOffset (2,2) so the label/borders drawn afterwards use the sunk frame.
	video.blits.length = 0;
	button.setBorder(0, new Color(1, 2, 3, 255), true, false); // plain border
	button.setState(ButtonState.PRESSED);
	draw(button, video);
	assert.equal(video.blits[0].spr, pressed);
	assert.deepEqual({ x: video.blits[0].x, y: video.blits[0].y }, { x: 0, y: 0 });
	assert.deepEqual(video.rects[0].rgn, { x: 2, y: 2, w: 100, h: 40 });

	// SHADE_BASE halves the base image (Button.cpp:139).
	video.blits.length = 0;
	button.setFlags(ButtonFlags.SHADE_BASE);
	button.setState(ButtonState.UNPRESSED);
	draw(button, video);
	assert.equal(video.blits[0].flags, BlitFlags.HALFTRANS);
});

test("Button.drawSelf: disabled chrome via GREY feature vs SEPIA picture", () => {
	// GREY_DISABLED_CONTROLS → grey state image (Button.cpp:112–115).
	const greyBtn = makeButton(new Set([GFFlags.GREY_DISABLED_CONTROLS]));
	greyBtn.setImage(ButtonImage.Disabled, sprite(10, 10));
	const v1 = fakeVideo();
	greyBtn.setState(ButtonState.DISABLED);
	draw(greyBtn, v1);
	assert.equal(v1.blits[0].flags, BlitFlags.GREY);

	// Without the feature the PICTURE gets SEPIA (Button.cpp:175–179).
	const sepiaBtn = makeButton(); // no feature
	sepiaBtn.setFlags(ButtonFlags.PICTURE);
	sepiaBtn.picture = sprite(10, 8, { x: 4, y: 3 });
	const v2 = fakeVideo();
	sepiaBtn.setState(ButtonState.DISABLED);
	draw(sepiaBtn, v2);
	assert.equal(v2.blits[0].flags, BlitFlags.SEPIA);
});

test("Button.drawSelf: vertical picture is centered + Frame.origin-biased", () => {
	const button = makeButton();
	button.setFlags(ButtonFlags.PICTURE);
	button.picture = sprite(10, 8, { x: 4, y: 3 });
	const video = fakeVideo();
	// frame 100×40, pic 10×8 → center at (45,16); blit pos adds Frame origin → (49,19).
	draw(button, video);
	assert.equal(video.blits.length, 1);
	assert.deepEqual({ x: video.blits[0].x, y: video.blits[0].y }, { x: 49, y: 19 });
	assert.deepEqual(video.blits[0].clip, { x: 45, y: 16, w: 10, h: 8 });
	assert.equal(video.blits[0].flags, BlitFlags.NONE);

	// clipping crops the SOURCE rect width, not the position (Button.cpp:173).
	video.blits.length = 0;
	button.clipping = 0.5;
	draw(button, video);
	assert.deepEqual(video.blits[0].clip, { x: 45, y: 16, w: 5, h: 8 });
});

test("Button.drawSelf: HORIZONTAL picture = tinted overlay + clipped remainder", () => {
	const button = makeButton();
	button.setFlags(ButtonFlags.PICTURE | ButtonFlags.HORIZONTAL);
	button.picture = sprite(10, 8, { x: 4, y: 3 });
	button.clipping = 0.5; // 4 px of overlay, 4 px of button
	const video = fakeVideo();
	draw(button, video);
	// overlay: blitGameSprite at picPos (already Frame-origin-biased), COLOR_MOD,
	// tinted by overlayAnim.current (default ColorAnimation → Color(), alpha 0).
	assert.equal(video.tinted.length, 1);
	assert.deepEqual({ x: video.tinted[0].x, y: video.tinted[0].y }, { x: 49, y: 19 });
	assert.equal(video.tinted[0].flags, BlitFlags.COLOR_MOD);
	assert.deepEqual(
		{ r: video.tinted[0].tint.r, g: video.tinted[0].tint.g, a: video.tinted[0].tint.a },
		{ r: 0, g: 0, a: 0 },
	);
	// remainder: rb blit at rb.origin — NO Frame.origin add (Button.cpp:181,
	// the verbatim asymmetry vs the vertical branch).
	assert.equal(video.blits.length, 1);
	assert.deepEqual({ x: video.blits[0].x, y: video.blits[0].y }, { x: 49, y: 19 });
	assert.deepEqual(video.blits[0].clip, { x: 49, y: 19, w: 10, h: 4 });
});

test("Button.drawSelf: animation blit centered, BlendBlack → ONE_MINUS_DST", () => {
	const button = makeButton();
	const video = fakeVideo();
	const animPicture = sprite(20, 20);
	const anim = {
		current: animPicture,
		flags: AnimationFlags.Active | AnimationFlags.BlendBlack,
		hasEnded: () => false,
		isActive: () => true,
		next: () => animPicture,
	};
	button.setAnimation(anim);
	draw(button, video);
	// frame 100×40, anim 20×20 → offs (40,10); region 20×20 at (40,10).
	assert.deepEqual(video.blits[0].clip, { x: 40, y: 10, w: 20, h: 20 });
	assert.equal(video.blits[0].flags, BlitFlags.ONE_MINUS_DST);

	// CENTER_PICTURES adds the sprite's Frame origin to the position.
	video.blits.length = 0;
	const centered = sprite(20, 20, { x: 1, y: 2 });
	anim.current = centered;
	button.setFlags(ButtonFlags.CENTER_PICTURES);
	draw(button, video);
	assert.deepEqual({ x: video.blits[0].x, y: video.blits[0].y }, { x: 41, y: 12 });
});

test("Button.drawSelf: null animation frame logs + skips the blit (rule 12)", () => {
	const button = makeButton();
	button.setAnimation({ current: null, flags: 0, hasEnded: () => false });
	const video = fakeVideo();
	draw(button, video); // must not throw
	assert.equal(video.blits.length, 0);
});

test("Button.drawSelf: pictureList centers first + stacks (Button.cpp:198–222)", () => {
	const button = makeButton();
	button.setFlags(ButtonFlags.PICTURE);
	button.stackPicture(sprite(10, 8));
	button.stackPicture(sprite(6, 4));
	const video = fakeVideo();
	draw(button, video);
	// offset = center-of-frame − center-of-first + first.Frame = (45,16).
	assert.deepEqual(
		video.blits.map((b) => [b.x, b.y]),
		[
			[45, 16],
			[45, 16],
		],
	);
	// BG1_PAPERDOLL displays as-is.
	video.blits.length = 0;
	button.setFlags(ButtonFlags.BG1_PAPERDOLL);
	draw(button, video);
	assert.deepEqual(
		video.blits.map((b) => [b.x, b.y]),
		[
			[0, 0],
			[0, 0],
		],
	);
});

test("Button.drawSelf: borders drawn after label, pulsating uses GlobalColorCycle", () => {
	const button = makeButton();
	const red = new Color(255, 0, 0, 255);
	const blue = new Color(0, 0, 255, 255);
	button.setBorder(0, red, true, false);
	button.setBorder(1, blue, false, true); // filled, disabled until re-enabled below
	const video = fakeVideo();
	draw(button, video);
	assert.equal(video.rects.length, 1); // border 1 disabled → skipped
	assert.deepEqual(video.rects[0].rgn, { x: 0, y: 0, w: 100, h: 40 });
	assert.deepEqual(
		{ r: video.rects[0].color.r, g: video.rects[0].color.g, b: video.rects[0].color.b },
		{ r: 255, g: 0, b: 0 },
	);
	assert.equal(video.rects[0].fill, false);
	assert.equal(video.rects[0].flags, BlitFlags.BLENDED);

	// EnablePulsating (Button.h:130): GlobalColorCycle.Blend(ColorWhite, color) —
	// white is c1: at step 6, (255*6 + ch*2) >> 3 per channel.
	button.enablePulsating(true);
	globalColorCycle.advanceTime(0); // step 6
	video.rects.length = 0;
	draw(button, video);
	assert.deepEqual(
		{ r: video.rects[0].color.r, g: video.rects[0].color.g, b: video.rects[0].color.b },
		{ r: 255, g: 191, b: 191 },
	);
	// FILLED pulsating borders keep their plain color (only !filled pulses).
	button.enableBorder(1, true);
	video.rects.length = 0;
	draw(button, video);
	assert.deepEqual(
		{ r: video.rects[1].color.r, g: video.rects[1].color.g, b: video.rects[1].color.b },
		{ r: 0, g: 0, b: 255 },
	);
	assert.equal(video.rects[1].fill, true);
});

// ─── Button::DrawLabel (Button.cpp:243–312) ───────────────────────────────────

test("Button.drawLabel: skips when textless; default CENTER|MIDDLE alignment", () => {
	const button = makeButton();
	button.font = stubFont();
	draw(button, fakeVideo());
	assert.equal(button.font.prints.length, 0);

	button.setText("hi");
	const video = fakeVideo();
	draw(button, video);
	assert.equal(button.font.prints.length, 1);
	assert.equal(button.font.prints[0].string, "hi");
	assert.equal(button.font.prints[0].alignment, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
	// Button.cpp:549–562 transforms the stored text at SetText.
	button.setFlags(ButtonFlags.CAPS);
	button.setText("hi");
	draw(button, video);
	assert.equal(button.font.prints[1].string, "HI");
});

test("Button.drawLabel: single line + alignment flag shrinks the region by 5", () => {
	const button = makeButton();
	button.font = stubFont();
	button.setText("hi");
	button.setFlags(ButtonFlags.ALIGN_LEFT); // ∈ ButtonAlignmentFlags
	draw(button, fakeVideo());
	// frame (0,0,100,40), expandAllSides(-5) → inset 5 px all sides.
	assert.deepEqual(button.font.prints[0].rgn, { x: 5, y: 5, w: 90, h: 30 });
	assert.equal(button.font.prints[0].alignment & IE_FONT_ALIGN_LEFT, IE_FONT_ALIGN_LEFT);
	assert.equal(button.font.prints[0].alignment & IE_FONT_ALIGN_BOTTOM, 0);

	// Multi-line text keeps full margins (stub says single line: override to 2).
	const font2 = {
		...stubFont(),
		stringSize(_s, m) {
			if (m) m.numLines = 2;
		},
	};
	button.font = font2;
	draw(button, fakeVideo());
	assert.deepEqual(font2.prints[0].rgn, { x: 0, y: 0, w: 100, h: 40 });
});

test("Button.drawLabel: DISABLED dims the text color by 0.66 (truncating)", () => {
	const button = makeButton();
	button.font = stubFont();
	button.setText("hi");
	button.setTextColor(new Color(200, 150, 100, 255));
	button.setState(ButtonState.DISABLED);
	draw(button, fakeVideo());
	const fg = button.font.prints[0].colors.fg;
	// ieByte cast truncates: 132.0→132, 99.0→99, 66.0→66 (Button.cpp:305–309).
	assert.deepEqual({ r: fg.r, g: fg.g, b: fg.b, a: fg.a }, { r: 132, g: 99, b: 66, a: 255 });
	// textColor itself stays pristine (copy is dimmed, not the source).
	assert.equal(button.textColor.r, 200);
});

test("Button.drawLabel: missing font logs once and draws nothing (rule 12)", () => {
	const button = makeButton(); // font = null
	button.setText("hi");
	const video = fakeVideo();
	draw(button, video); // must not throw
	draw(button, video);
	assert.equal(video.blits.length, 0);
});

// ─── Button lifecycle (willDraw/didDraw/isAnimated/isOpaque) ─────────────────

test("Button.willDraw: ended sprite animation becomes a static Picture (cpp:85–93)", () => {
	const button = makeButton();
	const frame3 = sprite(8, 8);
	let endReached = 0;
	button.setAction(ControlAction.EndReached, () => {
		endReached += 1;
	});
	button.setAnimation({ hasEnded: () => true, current: frame3 });
	button.willDraw(fakeVideo(), button.frame, null);
	assert.equal(button.animation, null);
	assert.equal(button.picture, frame3);
	assert.equal(endReached, 1);
});

test("Button.didDraw advances overlayAnim + animation through the DI clock", () => {
	const button = makeButton(new Set(), 1234);
	const seen = [];
	const seenAnim = [];
	button.overlayAnim = { isPlaying: () => true, next: (t) => seen.push(t) };
	button.animation = { next: (t) => seenAnim.push(t) };
	button.didDraw(fakeVideo(), button.frame, null);
	assert.deepEqual(seen, [1234]);
	assert.deepEqual(seenAnim, [1234]);

	// Ended overlayAnim is skipped (GUIAnimation.h:36–39 semantics).
	const seen2 = [];
	button.overlayAnim = { isPlaying: () => false, next: (t) => seen2.push(t) };
	button.didDraw(fakeVideo(), button.frame, null);
	assert.deepEqual(seen2, []);
});

test("Button.isAnimated / isOpaque follow the ported laws (cpp:338–367)", () => {
	const button = makeButton();
	assert.equal(button.isAnimated(), false);
	button.enablePulsating(true);
	assert.equal(button.isAnimated(), true);
	button.enablePulsating(false);
	button.setAnimation({ isActive: () => true, current: null });
	assert.equal(button.isAnimated(), true);
	button.setAnimation(null);
	button.overlayAnim = { isPlaying: () => true };
	assert.equal(button.isAnimated(), true);
	button.overlayAnim = new ColorAnimation(); // ended again

	assert.equal(button.isOpaque(), false);
	button.setFlags(ButtonFlags.PICTURE);
	button.picture = sprite(10, 10, { transparent: false });
	assert.equal(button.isOpaque(), true);
	// transparent picture → opaque only via animation frame (null-safe deviation)
	button.picture.hasTransparency = () => true;
	assert.equal(button.isOpaque(), false);
	button.setAnimation({ current: sprite(10, 10, { transparent: false }) });
	assert.equal(button.isOpaque(), true);
	button.setAnimation({ current: null });
	assert.equal(button.isOpaque(), false);
});

test("Button.drawImage delegates to drawSelf without leaking frame mutation", () => {
	const button = makeButton();
	button.setImage(ButtonImage.Unpressed, sprite(50, 10));
	button.setImage(ButtonImage.Pressed, sprite(50, 10));
	button.setBorder(0, new Color(9, 9, 9, 255), true, false);
	button.setState(ButtonState.PRESSED); // would sink drawFrame by (2,2)
	const callerFrame = new Region(10, 10, 100, 40);
	const video = fakeVideo();
	button.drawImage(video, { frame: callerFrame });
	assert.deepEqual({ x: callerFrame.x, y: callerFrame.y }, { x: 10, y: 10 }); // intact
	assert.equal(video.blits[0].x, 10);
	assert.deepEqual(video.rects[0].rgn, { x: 12, y: 12, w: 100, h: 40 });
});

// ─── ScrollBar::DrawSelf (ScrollBar.cpp:114–157) ──────────────────────────────

function barFrames({ thumb = 15, trough = 20 } = {}) {
	return [
		sprite(30, 10), // UpUnpressed
		sprite(30, 10), // UpPressed
		sprite(30, 10), // DownUnpressed
		sprite(30, 10), // DownPressed
		sprite(20, trough, { x: 5 }), // Trough
		sprite(20, thumb, { x: 5 }), // Thumb
	];
}

function makeBar(h = 80, frames = barFrames()) {
	const bar = new ScrollBar(new Region(0, 0, 30, h), frames);
	bar.window = { manager: { services: {} } };
	return bar;
}

test("ScrollBar.drawSelf: chrome order, trough tiling clip, slider placement", () => {
	const bar = makeBar(); // 80 tall, 10/10 buttons, trough 20, thumb 15
	assert.equal(bar.sliderPxRange(), 80 - 10 - 10 - 15); // 45
	bar.setValue(45); // fully down → axisPosFromValue = 45
	const video = fakeVideo();
	bar.drawSelf(
		video,
		new Region(bar.frame.origin.x, bar.frame.origin.y, bar.frame.w, bar.frame.h),
		null,
	);

	// up, trough×3 (dy = 10,30,50 < maxy 70), slider, down
	assert.equal(video.blits.length, 6);
	const [up, t1, t2, t3, slider, down] = video.blits;
	assert.equal(up.spr, bar.frames[ScrollBarImage.UpUnpressed]);
	assert.deepEqual({ x: up.x, y: up.y }, { x: 0, y: 0 });
	assert.equal(up.clip, null);

	// trough blits: x = trough.Frame.x + trunc((frame.w − trough.w − 1)/2) = 9,
	// y = 10/30/50; every tile shares the rect (0, upMy, w, domy−upMy).
	const expectedTroughClip = { x: 0, y: 10, w: 30, h: 80 - 10 - 10 };
	for (const [i, b] of [t1, t2, t3].entries()) {
		assert.equal(b.spr, bar.frames[ScrollBarImage.Trough]);
		assert.equal(b.x, 9);
		assert.equal(b.y, 10 + i * 20);
		assert.deepEqual(b.clip, expectedTroughClip);
	}

	// slider: x = Frame.x(5) + slx(4) = 9, y = upMy(10) + axisPos(45) = 55, NULL clip.
	assert.equal(slider.spr, bar.frames[ScrollBarImage.Thumb]);
	assert.deepEqual({ x: slider.x, y: slider.y }, { x: 9, y: 55 });
	assert.equal(slider.clip, null);

	// down button at maxy = 70.
	assert.deepEqual({ x: down.x, y: down.y }, { x: 0, y: 70 });
	assert.equal(down.spr, bar.frames[ScrollBarImage.DownUnpressed]);

	// slider follows the value: value 0 → y = upMy.
	bar.setValue(0);
	video.blits.length = 0;
	bar.drawSelf(video, bar.frame, null);
	assert.equal(video.blits[4].y, 10);
});

test("ScrollBar.drawSelf: UP_PRESS swaps the up sprite; trough-skip on short bars", () => {
	const bar = makeBar();
	bar.state = UP_PRESS;
	const video = fakeVideo();
	bar.drawSelf(video, bar.frame, null);
	assert.equal(video.blits[0].spr, bar.frames[ScrollBarImage.UpPressed]);

	// "sized to just show the up and down buttons" (ScrollBar.cpp:129–131):
	// h 25 → maxy 15 ≤ upMy+doMy 20 → buttons only, no trough/slider.
	const short = makeBar(25);
	const v2 = fakeVideo();
	short.drawSelf(v2, short.frame, null);
	assert.equal(v2.blits.length, 2);
	assert.equal(v2.blits[0].spr, short.frames[ScrollBarImage.UpUnpressed]);
	assert.equal(v2.blits[1].spr, short.frames[ScrollBarImage.DownUnpressed]);
	assert.deepEqual({ x: v2.blits[1].x, y: v2.blits[1].y }, { x: 0, y: 15 });
});
