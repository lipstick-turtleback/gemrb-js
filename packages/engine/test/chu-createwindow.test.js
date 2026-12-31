// Real-disc pin for CHUImporter::createWindowFromChu (CHUImporter.cpp CreateWindow +
// GetButton/GetLabel): GUIINV window 0 instantiates Button/Label controls.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { AnimationFactory, CycleEntry } from "@gemrb-js/formats/core/AnimationFactory.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { createResourceCache } from "../src/boot.js";
import { ButtonFlags, ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { SliderImage } from "../src/core/GUI/Slider.js";
import {
	CHU_CONTROL,
	createWindowFromChu,
	parseChu,
} from "../src/plugins/CHUImporter/CHUImporter.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

// Engine code reports CHU refusals through the faithful Log() pipeline
// (Logging.js), so the tests capture it there instead of an injected host logger.
let captureSink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level > LogLevel.ERROR) return;
		captureSink?.push([msg.owner, msg.message]);
	},
	flush() {},
});

/** Run `fn` with the faithful log pipeline captured into `sink` (as [owner, message]). */
function withLogCapture(fn, sink) {
	const saved = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	captureSink = sink;
	try {
		return fn();
	} finally {
		captureSink = null;
		setMainLogLevel(saved);
	}
}

// GUI-1's report is a WARNING, so it sits above the ERROR gate of the sink above.
let warningSink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level !== LogLevel.WARNING) return;
		warningSink?.push([msg.owner, msg.message]);
	},
	flush() {},
});

/** Run `fn` with only WARNING lines captured into `sink` (as [owner, message]). */
function withWarningCapture(fn, sink) {
	const saved = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	warningSink = sink;
	try {
		return fn();
	} finally {
		warningSink = null;
		setMainLogLevel(saved);
	}
}

test("CHU background flag attaches a decoded MOS through the resource cache", () => {
	const mos = readFileSync(
		new URL("../../formats/test/fixtures/gemrb-demo/override/ar0100.mos", import.meta.url),
	);
	const bytes = Buffer.alloc(20 + 2 * 28);
	bytes.write("CHUIV1  ");
	bytes.writeUInt32LE(2, 8);
	bytes.writeUInt32LE(bytes.length, 12);
	bytes.writeUInt32LE(20, 16);
	for (const [i, flag] of [0, 1].entries()) {
		const offset = 20 + i * 28;
		bytes.writeUInt16LE(i, offset);
		bytes.writeUInt16LE(150, offset + 8);
		bytes.writeUInt16LE(108, offset + 10);
		bytes.writeUInt16LE(flag, offset + 12);
		bytes.write("AR0100", offset + 16);
	}
	let reads = 0;
	const cache = createResourceCache(
		{
			getBytesSync(ref, type) {
				assert.equal(ref, "AR0100");
				assert.equal(type, extToType("mos"));
				reads++;
				return mos;
			},
		},
		{ compression: { inflateSync } },
	);
	const chu = parseChu(bytes, "synthetic");
	const services = { getBackgroundSprite: cache.peekMosSprite };
	assert.equal(createWindowFromChu(chu, 0, services).background, null);
	assert.equal(reads, 0);
	const background = createWindowFromChu(chu, 1, services).background;
	assert.equal(background.Frame.w, 150);
	assert.equal(background.Frame.h, 108);
	assert.equal(background.getPixel({ x: 0, y: 0 }).a, 255);
	assert.equal(cache.peekMosSprite("ar0100"), background);
	assert.equal(reads, 1);
});

test("CHU buttons use exact cycle frames, classic feature flags and text-only placeholders", () => {
	const frames = Array.from({ length: 4 }, () => new Sprite2D());
	const factory = new AnimationFactory(
		"BUTTON",
		frames,
		[new CycleEntry(3, 0), new CycleEntry(4, 0)],
		[3, 1, 0, 2],
	);
	const control = {
		type: CHU_CONTROL.BUTTON,
		width: 9,
		height: 9,
		x: 0,
		y: 0,
		image: "BUTTON",
		cycle: 1,
		frameUnpressed: 0,
		framePressed: 1,
		frameSelected: 0,
		frameDisabled: 1,
		justification: ButtonFlags.ANCHOR >> 8,
		anchorX1: 3,
		anchorX2: 1,
		anchorY1: 4,
		anchorY2: 2,
	};
	const controls = [
		control,
		{ ...control, cycle: 0 },
		{ ...control, cycle: 99 },
		{ ...control, image: "GUICTRL" },
		{ ...control, image: "MISSING" },
	];
	const windows = [
		{
			windowId: 0,
			width: 20,
			height: 20,
			x: 0,
			y: 0,
			controlCount: controls.length,
			firstControlIndex: 0,
		},
	];
	const hasFeature = (flag) =>
		flag === GFFlags.IGNORE_BUTTON_FRAMES || flag === GFFlags.UPPER_BUTTON_TEXT;
	const refs = [];
	const getAnimationFactory = (ref) => {
		refs.push(ref);
		return ref === "BUTTON" ? factory : null;
	};
	const chu = { name: "synthetic", windows, controls };
	// A button whose BAM the loader cannot serve is STILL created and added:
	// GetButton sets `ctrl = btn` before the BAM lookup (CHUImporter.cpp:44) and
	// only ERROR-logs on failure (:88–93) — the image-less button keeps its
	// scripting registration (IWD2 fake-BAM buttons; r1622 fix).
	const errors = [];
	const window = withLogCapture(
		() => createWindowFromChu(chu, 0, { hasFeature, getAnimationFactory }),
		errors,
	);
	// CHUImporter.cpp:465 AddSubviewInFrontOfView(ctrl) with no sibling inserts
	// at subViews.begin() (View.cpp:398–404): the file's first control ends last.
	const [invalid, textOnly, , three, four] = window.contentView.subViews; // reverse insertion order
	assert.equal(
		window.contentView.subViews.length,
		5,
		"the unloadable button IS a subview (image-less)",
	);
	assert.deepEqual(four.buttonImages, [frames[3], frames[1], frames[0], frames[2]]);
	assert.deepEqual(three.buttonImages, [frames[3], frames[1], frames[0], frames[1]]);
	assert.equal(four.getStateImage(ButtonState.SELECTED), frames[0]);
	assert.deepEqual(four.anchor, { x: 259, y: 516 });
	assert.ok(four.flags & ButtonFlags.CAPS);
	assert.equal(invalid.getStateImage(), null);
	assert.equal(textOnly.getStateImage(), null);
	// r1407: no SBGLOB template is registered in this synthetic context, so the
	// WindowManager's game window and the CHU window itself ERROR-log the missing
	// default scrollbar template (ScrollView.cpp:114–118 — upstream's FIXME noise
	// for windows created before Main.py:44–50 aliases SBGLOB).
	assert.deepEqual(errors, [
		["ScrollView", "Unable to add scrollbars: missing default scrollbar template."],
		["ScrollView", "Unable to add scrollbars: missing default scrollbar template."],
		[
			"CHUImporter",
			"Cannot Load Button Images, skipping control: synthetic window 0 control undefined names BAM 'MISSING'",
		],
	]);
	assert.deepEqual(refs, ["BUTTON", "BUTTON", "BUTTON", "MISSING"]);

	const explicit = createWindowFromChu(chu, 0, { getAnimationFactory }).contentView.subViews.at(-1);
	assert.equal(explicit.getStateImage(ButtonState.SELECTED), frames[3]);
	windows[0].width = 0;
	const hidden = createWindowFromChu(chu, 0, { getAnimationFactory }).contentView.subViews.at(-1);
	assert.equal(hidden.getStateImage(), null);
	assert.equal(hidden.buttonImages[ButtonImage.Unpressed], frames[3]);
});

// GUI-1 (audit-chu-gui-rendering-2026-12-14, rule-12 gap): GemRB resolves an authored
// frame index past its cycle to nullptr (AnimationFactory.cpp:44–55 · CHUImporter.cpp:95–113)
// and Button::DrawSelf then skips the empty image (Button.cpp:141–142), so the button paints
// nothing in that state and upstream says nothing about it. The port keeps the paint law —
// the nulls are still stored — and adds one WARNING per control naming the window, the
// control, the BAM, its cycle size and every out-of-range index.
test("GUI-1: a button frame index past its cycle logs one WARNING and still paints nothing", () => {
	// The shipped INVBUT shape: a BAM V2 with two 4-frame cycles (GUIINV 62/63 in BG2:EE).
	const frames = Array.from({ length: 8 }, () => new Sprite2D());
	const factory = new AnimationFactory(
		"INVBUT",
		frames,
		[new CycleEntry(4, 0), new CycleEntry(4, 4)],
		[0, 1, 2, 3, 4, 5, 6, 7],
	);
	const control = {
		type: CHU_CONTROL.BUTTON,
		x: 0,
		y: 0,
		width: 52,
		height: 52,
		image: "INVBUT",
		cycle: 0,
		frameUnpressed: 4, // INVBUT cycle 0 has frames 0..3
		framePressed: 5,
		frameSelected: 2,
		frameDisabled: 3,
	};
	const controls = [
		{ ...control, controlId: 61, frameUnpressed: 0, framePressed: 1 }, // in range: no line
		{ ...control, controlId: 62 }, // frame index past the cycle
		{ ...control, controlId: 63, cycle: 7 }, // cycle past the BAM: every index is out of range
	];
	const chu = {
		name: "GUIINV",
		windows: [
			{
				windowId: 2,
				x: 0,
				y: 0,
				width: 60,
				height: 60,
				controlCount: controls.length,
				firstControlIndex: 0,
			},
		],
		controls,
	};
	// IGNORE_BUTTON_FRAMES on: a 4-frame cycle resets selected to 2 and disabled to 3
	// (CHUImporter.cpp:102–108), so only unpressed/pressed stay out of range.
	const hasFeature = (flag) => flag === GFFlags.IGNORE_BUTTON_FRAMES;
	const warnings = [];
	const window = withWarningCapture(
		() =>
			createWindowFromChu(chu, 0, {
				hasFeature,
				getAnimationFactory: (ref) => (ref === "INVBUT" ? factory : null),
			}),
		warnings,
	);
	// One line per control — never one per index — and nothing for the in-range button.
	assert.deepEqual(warnings, [
		[
			"CHUImporter",
			"GUIINV window 2 control 62: BAM 'INVBUT' cycle 0 has 4 frames; frame index out of range (unpressed 4, pressed 5), so those button states paint nothing",
		],
		[
			"CHUImporter",
			"GUIINV window 2 control 63: BAM 'INVBUT' cycle 7 has 0 frames; frame index out of range (unpressed 4, pressed 5, selected 2, disabled 3), so those button states paint nothing",
		],
	]);
	// The control is still created (CHUImporter.cpp:44 sets ctrl = btn) and the empty
	// holders are still what it stores: the draw law is upstream's, unchanged.
	const outOfRange = window.getControl(62);
	assert.ok(outOfRange, "the control exists");
	assert.equal(outOfRange.getStateImage(), null);
	assert.equal(outOfRange.getStateImage(ButtonState.PRESSED), null);
	assert.equal(outOfRange.controlId, 62);
	// The in-range selected/disabled frames still resolve, so the reset is not collateral.
	assert.equal(outOfRange.getStateImage(ButtonState.SELECTED), frames[2]);
	assert.equal(outOfRange.getStateImage(ButtonState.DISABLED), frames[3]);
	const inRange = window.getControl(61);
	assert.equal(inRange.getStateImage(), frames[0]);
	// DrawSelf on both states blits nothing (Button.cpp:141–142): a null image is skipped.
	const video = {
		blits: 0,
		blitSprite() {
			this.blits++;
		},
	};
	const blitNothing = (button, state) => {
		button.setState(state);
		video.blits = 0;
		button.drawSelf(video, new Region(0, 0, 52, 52), null);
		return video.blits;
	};
	assert.equal(blitNothing(outOfRange, ButtonState.UNPRESSED), 0);
	assert.equal(blitNothing(outOfRange, ButtonState.PRESSED), 0);
	assert.equal(blitNothing(outOfRange, ButtonState.SELECTED), 1, "selected still paints");
	assert.equal(blitNothing(outOfRange, ButtonState.DISABLED), 1, "disabled still paints");
	assert.equal(blitNothing(inRange, ButtonState.UNPRESSED), 1);
});

test("CHU labels expose their font and authored colors", () => {
	const chu = {
		name: "synthetic-label",
		windows: [
			{ windowId: 0, x: 0, y: 0, width: 100, height: 50, firstControlIndex: 0, controlCount: 1 },
		],
		controls: [
			{
				controlId: 7,
				type: CHU_CONTROL.LABEL,
				x: 10,
				y: 10,
				width: 60,
				height: 15,
				font: "normal",
				textStrRef: 7176,
				justification: 1,
				textColour: 0x00332211,
				backgroundColour: 0x00665544,
			},
		],
	};
	const label = createWindowFromChu(chu, 0, { getString: () => "Strength" }).getControl(7);
	assert.equal(label.fontResRef, "NORMAL");
	assert.deepEqual({ ...label.textColor }, { r: 0x11, g: 0x22, b: 0x33, a: 255 });
	assert.deepEqual({ ...label.bgColor }, { r: 0x44, g: 0x55, b: 0x66, a: 255 });
});

test("CHU sliders bind MOS and cycle-zero BAM sprites using signed knob coordinates", () => {
	const bytes = Buffer.alloc(20 + 28 + 8 + 44);
	bytes.write("CHUIV1  ");
	bytes.writeUInt32LE(1, 8);
	bytes.writeUInt32LE(48, 12);
	bytes.writeUInt32LE(20, 16);
	bytes.writeUInt16LE(64, 28);
	bytes.writeUInt16LE(64, 30);
	bytes.writeUInt16LE(1, 34);
	bytes.writeUInt32LE(56, 48);
	bytes.writeUInt32LE(44, 52);
	const p = 56;
	bytes.writeUInt8(CHU_CONTROL.SLIDER, p + 12);
	bytes.write("TRACK", p + 14);
	bytes.write("KNOB", p + 22);
	bytes.writeUInt16LE(1, p + 30); // The nominal cycle is ignored.
	bytes.writeUInt16LE(1, p + 34); // Grabbed frame in cycle zero.
	bytes.writeInt16LE(-4, p + 36);
	bytes.writeInt16LE(-2, p + 38);
	bytes.writeUInt16LE(10, p + 40);
	bytes.writeUInt16LE(7, p + 42);

	const chu = parseChu(bytes);
	const track = new Sprite2D();
	const knob = new Sprite2D();
	const grabbed = new Sprite2D();
	const factory = new AnimationFactory("KNOB", [knob, grabbed], [new CycleEntry(2, 0)], [0, 1]);
	const getBackgroundSprite = (ref) => {
		assert.equal(ref, "TRACK");
		return track;
	};
	const {
		contentView: {
			subViews: [slider],
		},
	} = createWindowFromChu(chu, 0, {
		getBackgroundSprite,
		getAnimationFactory: (ref) => {
			assert.equal(ref, "KNOB");
			return factory;
		},
	});
	assert.equal(slider.background, track);
	assert.deepEqual(slider.knobPos, { x: -4, y: -2 });
	assert.equal(slider.knobStep, 10);
	assert.equal(slider.knobStepsCount, 7);
	assert.deepEqual(slider.knobImages, [knob, grabbed]);
	const {
		contentView: {
			subViews: [backgroundOnly],
		},
	} = createWindowFromChu(chu, 0, { getBackgroundSprite });
	assert.equal(backgroundOnly.background, track);
	assert.equal(backgroundOnly.state, SliderImage.Background);
});

test("CHU scrollbars bind the authored cycle and link to text areas in either load order", () => {
	const textOffset = 64;
	const barOffset = textOffset + 46;
	const bytes = Buffer.alloc(barOffset + 40);
	bytes.write("CHUIV1  ");
	bytes.writeUInt32LE(1, 8);
	bytes.writeUInt32LE(48, 12);
	bytes.writeUInt32LE(20, 16);
	bytes.writeUInt16LE(64, 28);
	bytes.writeUInt16LE(64, 30);
	bytes.writeUInt16LE(2, 34);
	bytes.writeUInt32LE(textOffset, 48);
	bytes.writeUInt32LE(46, 52);
	bytes.writeUInt32LE(barOffset, 56);
	bytes.writeUInt32LE(40, 60);
	bytes.writeUInt32LE(4, textOffset);
	bytes.writeUInt16LE(12, textOffset + 4);
	bytes.writeUInt16LE(10, textOffset + 6);
	bytes.writeUInt16LE(32, textOffset + 8);
	bytes.writeUInt16LE(40, textOffset + 10);
	bytes.writeUInt8(CHU_CONTROL.TEXTAREA, textOffset + 12);
	bytes.write("NORMAL", textOffset + 14);
	bytes.write("CAPS", textOffset + 22);
	bytes.writeUInt32LE(0x00332211, textOffset + 30);
	bytes.writeUInt32LE(0x11665544, textOffset + 34);
	bytes.writeUInt32LE(0x22998877, textOffset + 38);
	bytes.writeUInt32LE(0xabcd0005, textOffset + 42);
	bytes.writeUInt32LE(5, barOffset);
	bytes.writeUInt16LE(4, barOffset + 4);
	bytes.writeUInt16LE(8, barOffset + 6);
	bytes.writeUInt16LE(8, barOffset + 8);
	bytes.writeUInt16LE(48, barOffset + 10);
	bytes.writeUInt8(CHU_CONTROL.SCROLLBAR, barOffset + 12);
	bytes.write("SCROLL", barOffset + 14);
	bytes.writeUInt16LE(1, barOffset + 22);
	const indexes = [1, 0, 3, 2, 5, 4];
	for (const [slot, index] of indexes.entries())
		bytes.writeUInt16LE(index, barOffset + 24 + 2 * slot);
	bytes.writeUInt32LE(0xdcba0004, barOffset + 36);

	const chu = parseChu(bytes);
	assert.equal(chu.controls[0].fontMain, "NORMAL");
	assert.equal(chu.controls[0].fontInitials, "CAPS");
	assert.equal(chu.controls[0].scrollbarId, 0xabcd0005);
	assert.equal(chu.controls[1].textareaId, 0xdcba0004);
	const frames = Array.from({ length: 6 }, () => new Sprite2D());
	const factory = new AnimationFactory(
		"SCROLL",
		frames,
		[new CycleEntry(1, 0), new CycleEntry(6, 1)],
		[0, 0, 1, 2, 3, 4, 5],
	);
	const fonts = { NORMAL: { LineHeight: 12 }, CAPS: { LineHeight: 30 } };
	const services = {
		getFont: (ref) => fonts[ref],
		getAnimationFactory: (ref) => {
			assert.equal(ref, "SCROLL");
			return factory;
		},
	};
	for (const [name, controls] of [
		["SCROLLFWD", chu.controls],
		["SCROLLREV", chu.controls.toReversed()],
	]) {
		// Distinct packs: the scripting registry keys control aliases per window
		// (GUIScriptInterface.cpp:10–19), so two builds must not share an alias.
		const window = createWindowFromChu({ ...chu, name, controls }, 0, services);
		const text = window.contentView.subViews.find((ctrl) => ctrl.controlId === 4);
		const bar = text.scrollbar;
		assert.deepEqual(window.contentView.subViews, [text]);
		assert.equal(bar.controlId, 5);
		assert.equal(window.getControl(5), bar);
		assert.equal(bar.superView, text.scrollview);
		assert.deepEqual(text.frame, new Region(4, 8, 40, 48));
		assert.deepEqual(text.margins, { top: 2, right: 3, bottom: 6, left: 8 });
		assert.deepEqual(bar.convertPointToWindow(new Point()), new Point(4, 8));
		assert.equal(bar.isVisible(), false);
		assert.equal(text.font, fonts.NORMAL);
		assert.equal(text.capsFont, fonts.CAPS);
		assert.deepEqual({ ...text.colors.normal }, { r: 0x11, g: 0x22, b: 0x33, a: 255 });
		assert.deepEqual({ ...text.colors.initials }, { r: 0x44, g: 0x55, b: 0x66, a: 255 });
		assert.deepEqual({ ...text.colors.background }, { r: 0x77, g: 0x88, b: 0x99, a: 255 });
		assert.equal(text.scrollbar, bar);
		// the CHU record's link is resolved at import; the bar itself carries no back-pointer
		// (ScrollBar.h:32–104, W18-S5-08)
		assert.equal("textarea" in bar, false);
		assert.equal(bar.stepIncrement, 12);
		assert.deepEqual(
			bar.frames,
			indexes.map((index) => frames[index]),
		);
	}
	const [text, bar] = chu.controls;
	// later CHU controls land behind earlier ones (View.cpp:398–404)
	const [unlinked, area] = createWindowFromChu(
		{
			...chu,
			controls: [text, { ...bar, textareaId: 0xffffffff }],
		},
		0,
		services,
	).contentView.subViews;
	assert.equal(area.scrollbar, null, "the forward-only link is unavailable when read");
	// 0xffffffff is upstream's "no link" (CHUImporter.cpp:274–288) and nothing is recorded on
	// the bar for it
	assert.equal("textareaId" in unlinked, false);
	const errors = [];
	const missing = withLogCapture(
		() => createWindowFromChu(chu, 0, { getAnimationFactory: () => null }),
		errors,
	);
	assert.deepEqual(
		missing.contentView.subViews.map((ctrl) => ctrl.controlId),
		[4],
		"the scrollbar without its BAM is not a subview",
	);
	// GetScrollbar refuses without a BAM and ERROR-logs the ResRef
	// (CHUImporter.cpp:348). The three ScrollView lines are the same faithful
	// missing-SBGLOB noise as above (r1407, ScrollView.cpp:114–118): the fresh
	// WindowManager's game window, the CHU window, and the TextArea's scroll
	// view — this call passes no scrollbarTemplate.
	assert.deepEqual(errors, [
		["ScrollView", "Unable to add scrollbars: missing default scrollbar template."],
		["ScrollView", "Unable to add scrollbars: missing default scrollbar template."],
		["ScrollView", "Unable to add scrollbars: missing default scrollbar template."],
		["CHUImporter", "Unable to create scrollbar, no BAM: SCROLL"],
	]);
});

test("createWindowFromChu: GUIINV window has Button/Label subviews", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { ControlType } = await import("../src/core/GUI/Control.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const bytes = await eng.scheduler.getBytes("GUIINV", extToType("chu"));
	const chu = parseChu(bytes, "GUIINV");
	const template = eng.cache.peekScrollbarTemplate();
	assert.equal(eng.cache.peekScrollbarTemplate(), template);
	const factory = eng.cache.peekBamFactory("GUISCRCW");
	assert.deepEqual(
		template.frames,
		[0, 1, 2, 3, 5, 4].map((index) => factory.getFrame(index)),
	);
	const win = createWindowFromChu(chu, 0, {
		getString: () => "X",
		getFont: () => null,
		getAnimationFactory: eng.cache.peekBamFactory,
		hasFeature: eng.gameData.services.hasFeature,
		scrollbarTemplate: template,
	});
	assert.ok(win, "window created");
	assert.notEqual(win.vscroll, template);
	assert.equal(win.vscroll.frames, template.frames);
	assert.ok(win.contentView.subViews.length > 0, "controls instantiated");
	const types = win.contentView.subViews.map((c) => c.ControlType);
	assert.ok(
		types.includes(ControlType.BUTTON) || types.includes(ControlType.LABEL),
		"button/label present",
	);
	assert.ok(
		win.contentView.subViews.some(
			(ctrl) => ctrl.ControlType === ControlType.BUTTON && ctrl.getStateImage(),
		),
	);
});

test("TextEdit cursor lookup retains GemRB's cycle-first call with distinct indices", () => {
	const sprite = new Sprite2D();
	const args = [];
	const chu = {
		name: "CURSOR",
		windows: [
			{ windowId: 0, x: 0, y: 0, width: 10, height: 10, controlCount: 1, firstControlIndex: 0 },
		],
		controls: [
			{
				controlId: 1,
				type: CHU_CONTROL.TEXTEDIT,
				x: 0,
				y: 0,
				width: 10,
				height: 10,
				cursor: "CUR",
				carotCycle: 2,
				carotFrame: 3,
			},
		],
	};
	const win = createWindowFromChu(chu, 0, {
		getAnimationFactory: () => ({
			getFrame: (index, cycle) => {
				args.push([index, cycle]);
				return sprite;
			},
		}),
	});
	assert.deepEqual(args, [[2, 3]]);
	assert.ok(win.getControl(1).cursor() === sprite);
	win.close();
});
