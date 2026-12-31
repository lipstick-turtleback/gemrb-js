// SPDX-License-Identifier: GPL-2.0-or-later
// Progressbar (core/GUI/Progressbar.cpp) — linear (PST/IWD) and animated (BG2)
// bars, EndReached at 100, and the CHUImporter::GetProgressbar creation path.

import assert from "node:assert/strict";
import test from "node:test";
import { Animation } from "@gemrb-js/formats/core/Animation.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { ControlAction, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { Progressbar } from "../src/core/GUI/Progressbar.js";
import {
	CHU_CONTROL,
	createWindowFromChu,
	parseChu,
} from "../src/plugins/CHUImporter/CHUImporter.js";

const sprite = (w, h) => new Sprite2D(new Region(0, 0, w, h));

test("Progressbar linear bar blits the filling MOS clipped to the filled width, then the cap", () => {
	const fill = sprite(100, 8);
	const cap = sprite(6, 8);
	const bar = new Progressbar(new Region(10, 20, 120, 10), 0);
	bar.setSliderPos(new Point(2, 3), new Point(5, 0));
	bar.setImages(fill, cap);
	// Control.h:218 — Value starts INVALID_VALUE and SetValueRange keeps it unset.
	assert.equal(bar.value, INVALID_VALUE);
	assert.equal(bar.isOpaque(), true, "the filling MOS is opaque");

	const blits = [];
	const video = { blitSprite: (...args) => blits.push(args) };
	const frame = new Region(10, 20, 120, 10);

	bar.setValue(50);
	bar.drawSelf(video, frame);
	assert.deepEqual(blits, [
		[fill, new Point(12, 23), new Region(12, 23, 50, 8)],
		[cap, new Point(59, 20)], // 15 + Count(50) − cap.w(6)
	]);

	blits.length = 0;
	bar.setValue(100);
	bar.drawSelf(video, frame);
	assert.equal(blits[0][2].w, 100, "full bar fills the filling sprite width");
	assert.deepEqual(blits[1], [cap, new Point(109, 20)], "the cap trails the filled width");
});

test("Progressbar animated bar blits one knob frame per step and the end-stage fill at 100", () => {
	const fill = sprite(64, 8);
	const frames = [sprite(8, 8), sprite(8, 8), sprite(8, 8), sprite(8, 8)];
	const bar = new Progressbar(new Region(5, 7, 64, 8), 4);
	bar.setBackground(fill);
	bar.setImages(fill, null);
	bar.setAnimation(new Animation(frames));

	const blits = [];
	const video = { blitSprite: (...args) => blits.push(args) };
	const frame = new Region(5, 7, 64, 8);

	bar.setValue(50); // 50 * 4 / 100 = 2 knobs
	bar.drawSelf(video, frame);
	assert.deepEqual(blits, [
		[frames[0], new Point()], // upstream blits knobs at Point() (cpp:62)
		[frames[1], new Point()],
	]);

	blits.length = 0;
	bar.setValue(100);
	bar.drawSelf(video, frame);
	assert.deepEqual(blits, [[fill, new Point(5, 7)]], "end stage draws the filling sprite once");
});

test("Progressbar EndReached fires from UpdateState only when the bar is at 100", () => {
	const bar = new Progressbar(new Region(0, 0, 10, 4), 3);
	const hits = [];
	bar.setAction(ControlAction.EndReached, () => hits.push(bar.value));
	bar.setValue(99);
	bar.updateState(99);
	bar.updateState(INVALID_VALUE);
	assert.deepEqual(hits, []);
	bar.setValue(100);
	bar.updateState(100);
	assert.deepEqual(hits, [100]);
});

test("parseChu + createWindowFromChu build a progressbar control (animated and linear)", () => {
	// header(20) + one window(28) + one control-offset pair(8) + one control(0x32)
	const bytes = Buffer.alloc(64 + 0x32);
	bytes.write("CHUIV1  ");
	bytes.writeUInt32LE(1, 8); // window count
	bytes.writeUInt32LE(56, 12); // controls table offset = 20 + 28
	bytes.writeUInt32LE(28, 16); // windows offset
	bytes.writeUInt32LE(64, 56); // control record offset
	bytes.writeUInt32LE(0x32, 60); // record length
	bytes.writeUInt16LE(0, 28); // windowId
	bytes.writeUInt16LE(64, 36); // width
	bytes.writeUInt16LE(8, 38); // height
	bytes.writeUInt16LE(1, 42); // controlCount
	bytes.writeUInt16LE(0, 52); // firstControlIndex
	bytes.writeUInt32LE(7, 64); // controlId
	bytes.writeUInt16LE(64, 72); // width
	bytes.writeUInt16LE(8, 74); // height
	bytes[76] = CHU_CONTROL.PROGRESSBAR;
	bytes.write("PBAR1", 78); // mosFile @0x0e
	bytes.write("PBAR2", 86); // mosFile2 @0x16
	bytes.write("PBARBM", 94); // bamFile @0x1e
	bytes.writeUInt16LE(4, 102); // knobStepsCount @0x26
	bytes.writeUInt16LE(0x0102, 104); // cycle @0x28 (only the low byte is used)
	bytes.writeUInt16LE(3, 106); // knobP.x @0x2a
	bytes.writeUInt16LE(4, 108); // knobP.y
	bytes.writeUInt16LE(5, 110); // capP.x @0x2e
	bytes.writeUInt16LE(6, 112); // capP.y

	const chu = parseChu(bytes, "synthetic");
	const control = chu.controls[0];
	assert.equal(control.type, CHU_CONTROL.PROGRESSBAR);
	assert.equal(control.mosFile, "PBAR1");
	assert.equal(control.mosFile2, "PBAR2");
	assert.equal(control.bamFile, "PBARBM");
	assert.equal(control.knobStepsCount, 4);
	assert.equal(control.cycle, 0x0102);
	assert.deepEqual([control.knobX, control.knobY, control.capX, control.capY], [3, 4, 5, 6]);

	const sprites = { PBAR1: sprite(64, 8), PBAR2: sprite(64, 8), PBARBM: sprite(6, 8) };
	const frames = [sprite(8, 8), sprite(8, 8)];
	const anim = new Animation(frames);
	const cycles = [];
	const win = createWindowFromChu(chu, 0, {
		getBackgroundSprite: (ref) => sprites[ref] ?? null,
		getAnimationFactory: (ref) => {
			assert.equal(ref, "PBARBM");
			return { getCycle: (cycle) => (cycles.push(cycle), anim) };
		},
	});
	const bar = win.getControl(7);
	assert.ok(bar instanceof Progressbar);
	assert.equal(bar.ControlType, 1);
	assert.equal(bar.value, INVALID_VALUE);
	assert.equal(bar.KnobStepsCount, 4);
	assert.deepEqual(bar.KnobPos, new Point(3, 4));
	assert.deepEqual(bar.CapPos, new Point(5, 6));
	assert.equal(bar.background, sprites.PBAR1, "MOS1 is the control background");
	assert.equal(bar.BackGround2, sprites.PBAR2, "MOS2 fills the bar");
	assert.equal(bar.PBarAnim, anim, "the BAM cycle animates the knobs");
	assert.deepEqual(cycles, [2], "cycle & 0xff selects the knob animation");
	assert.equal(bar.PBarCap, null, "animated bars have no cap sprite");

	// linear (PST/IWD) bar: the BAM ref doubles as the cap MOS
	const linear = createWindowFromChu({ ...chu, controls: [{ ...control, knobStepsCount: 0 }] }, 0, {
		getBackgroundSprite: (ref) => sprites[ref] ?? null,
	}).getControl(7);
	assert.equal(linear.KnobStepsCount, 0);
	assert.equal(linear.PBarAnim, null);
	assert.equal(linear.PBarCap, sprites.PBARBM, "linear cap comes from the BAM slot");
});

test("a linear bar without a cap warns once per control, not once per frame (GTRBPCAP-1)", () => {
	// IWD:EE ships no end-cap art for its authored load screen (unhardcoded/iwdee.js), and the
	// bar is redrawn on every load tick: the diagnostic must stay, the flood must not (rule 12
	// plus rule 21's bound on repeated logging).
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const bar = new Progressbar(new Region(341, 600, 341, 22), 0);
		bar.setImages(sprite(341, 22), null);
		const video = { blitSprite: () => {} };
		const frame = new Region(341, 600, 341, 22);
		for (const value of [10, 45, 80]) {
			bar.setValue(value);
			bar.drawSelf(video, frame);
		}
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
	const capWarnings = lines.filter((line) => line.includes("without a cap sprite"));
	assert.equal(capWarnings.length, 1, `one line for three draws, got ${capWarnings.length}`);
});
