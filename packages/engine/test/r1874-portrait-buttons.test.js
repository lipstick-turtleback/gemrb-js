// §7.2 item 7, first slice (r1874): GetPortraitButtons' generation path
// (PortraitWindow.py:104–181) — the extra portrait slots for a party larger than the authored six.
// The earlier port declared this path dead code on the assumption that MAX_PARTY_SIZE is a
// compile-time 6; it is `GemRB.GetVar("MaxPartySize")` (GameCheck.py:13), so a configured party of
// 7+ reaches it and the port used to return a short list silently.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { getPortraitButtons } from "../src/GUIScripts/PortraitWindow.js";

/** Collect the log lines a block emits, plus its result. */
const captureLogs = (fn) => {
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
	let result;
	try {
		result = fn();
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
	return { lines, result };
};

const font = { LineHeight: 10 };

/** A window stub with `count` authored portrait slots at (x, y, w, h), plus runtime created ones. */
const windowStub = ({
	w = 800,
	h = 480,
	count = 6,
	slot = { x: 10, y: 20, w: 50, h: 60 },
} = {}) => {
	const controls = new Map();
	for (let i = 0; i < count; i++) {
		const b = new Button(new Region(slot.x, slot.y + i * slot.h, slot.w, slot.h));
		b.controlId = i;
		controls.set(i, b);
	}
	const win = {
		frame: new Region(0, 0, w, h),
		controls,
		created: [],
		getControl: (id) => controls.get(id) ?? null,
		addSubview: (v) => {
			controls.set(v.controlId, v);
			win.created.push(v);
		},
	};
	return win;
};

/** The service surface GetPortraitButtons + SetupPortraitButton touch. */
const svcStub = ({ partySize = 6, maxPartySize = 6, screenHeight = 480, ...over } = {}) => ({
	getPartySize: () => partySize,
	maxPartySize,
	getFont: () => font,
	getSystemVariable: () => screenHeight,
	gs: { gameData: { getFactoryResource: () => ({ getFrame: () => ({}) }) } },
	...over,
});

test("GetPortraitButtons: the authored slots get hotkeys and the portrait var (:88–96)", () => {
	const win = windowStub();
	const list = getPortraitButtons(win, svcStub());
	assert.equal(list.length, 6);
	for (let i = 0; i < 6; i++) assert.equal(list[i], win.getControl(i));
});

test("GetPortraitButtons: a party within the authored slots creates nothing (:98–100)", () => {
	const win = windowStub();
	const list = getPortraitButtons(win, svcStub({ partySize: 5 }));
	assert.equal(list.length, 6, "the authored count is returned even when the party is smaller");
	assert.equal(win.created.length, 0);
});

test("GetPortraitButtons: IWD2 refuses a larger party with an error (:102–105)", () => {
	const win = windowStub();
	const { lines, result } = captureLogs(() =>
		getPortraitButtons(win, svcStub({ partySize: 7, maxPartySize: 7, isIWD2: true })),
	);
	assert.equal(result.length, 6, "six slots, as upstream keeps");
	assert.equal(win.created.length, 0);
	assert.ok(lines.some((l) => l.includes("not supported in IWD2")));
});

test("GetPortraitButtons: a party over MaxPartySize is not generated (:107–109)", () => {
	const win = windowStub();
	const { lines, result } = captureLogs(() =>
		getPortraitButtons(win, svcStub({ partySize: 9, maxPartySize: 8 })),
	);
	assert.equal(result.length, 6);
	assert.equal(win.created.length, 0);
	assert.ok(lines.some((l) => l.includes("exceeds MaxPartySize")));
});

test("GetPortraitButtons: a smaller window downscales the slots and stacks them (:120–148, :172–181)", () => {
	// window 480 tall, slots 100 tall, party 8: maxHeight = 480 - 800 - 50 = -370 < 100 → scale
	const win = windowStub({
		w: 640,
		h: 480,
		count: 6,
		slot: { x: 10, y: 20, w: 100, h: 100 },
	});
	const svc = svcStub({ partySize: 8, maxPartySize: 8, screenHeight: 480 });
	const list = getPortraitButtons(win, svc);
	assert.equal(list.length, 8, "the two missing slots are created");
	assert.equal(win.created.length, 2);
	// buttonHeight = floor((480 + 20) / 8) = 62; portraitGap = 100 - 62 - 2 = 36
	const [first, second] = win.created;
	assert.equal(first.frame.h, 62);
	assert.equal(first.frame.w, 100, "the width is never scaled");
	assert.equal(first.frame.x, 10);
	// vertical placement: i*buttonHeight + yOffset + i*2*scale, i = 6 then 7
	const placed6 = 6 * 62 + 20 + 12;
	const placed7 = 7 * 62 + 20 + 14;
	// the reclaim pass runs over `partySize - 1` slots — so it moves a generated slot too
	assert.equal(first.frame.y, placed6 - 36 * 6, "the i=6 slot is placed, then reclaimed");
	assert.equal(second.frame.y, placed7, "the last slot is outside the reclaim loop");
	assert.equal(
		first.getValue?.() ?? first.value,
		7,
		"the generated slot carries `portrait` = its party index (:161, :187)",
	);

	// the authored slots were resized to the new height, and 1..partySize-2 slid up by gap*i
	const authored = win.getControl(0);
	assert.equal(authored.frame.h, 62, "the authored slots shrink too (:172–175)");
	assert.equal(authored.frame.y, 20, "the first portrait never moves (:176)");
	// authored slot i sits at y = 20 + i*100; the reclaim moves 1..partySize-2 up by gap*i
	assert.equal(win.getControl(1).frame.y, 120 - 36, "the rest move up by portraitGap");
	assert.equal(win.getControl(2).frame.y, 220 - 72);
});

test("GetPortraitButtons: a framed window (height ≠ screen) keeps the half-slot spacing (:122–125)", () => {
	const win = windowStub({ w: 640, h: 400, slot: { x: 0, y: 0, w: 100, h: 100 } });
	const svc = svcStub({ partySize: 8, maxPartySize: 8, screenHeight: 480 });
	const list = getPortraitButtons(win, svc);
	assert.equal(list.length, 8, "generation still happens");
	// maxHeight = 400 - 800 - 50 + 50 = -400 → still below one slot, so the scale path runs
	assert.equal(win.created[0].frame.h, Math.floor((400 + 20) / 8));
});

test("GetPortraitButtons: horizontal mode lays the slots out across the window (:110–118, :152)", () => {
	const win = windowStub({ w: 640, h: 480, count: 7, slot: { x: 10, y: 20, w: 50, h: 60 } });
	const svc = svcStub({ partySize: 8, maxPartySize: 8 });
	const list = getPortraitButtons(win, svc, 1, "horizontal");
	assert.equal(list.length, 8, "extraSlots 1 gives 7 authored slots; the eighth is generated");
	assert.equal(win.created.length, 1);
	const created = win.created[0];
	assert.equal(created.frame.y, 20, "a horizontal row keeps the first slot's y");
	assert.equal(created.frame.x, 10 + 3 * 50 + 7 * 50, "xOffset + 3 widths, then i*width");
	assert.equal(created.controlId, 1007, "CreateButton(1000 + i) (:150)");
});

test("GetPortraitButtons: an existing control with the generated id is reused (:151–154)", () => {
	const win = windowStub();
	const preexisting = new Button(new Region(1, 2, 3, 4));
	preexisting.controlId = 1006;
	win.controls.set(1006, preexisting);
	const list = getPortraitButtons(win, svcStub({ partySize: 7, maxPartySize: 7 }));
	assert.equal(list.length, 7);
	assert.equal(list[6], preexisting, "the authored control wins, nothing is created");
	assert.equal(win.created.length, 0);
});

test("GetPortraitButtons: no room logs instead of raising SystemExit (:138–140)", () => {
	// horizontal with a narrow window: limit = 200 - (10 + 150) = 40 < limitStep 50
	const win = windowStub({ w: 200, h: 480, count: 7, slot: { x: 10, y: 20, w: 50, h: 60 } });
	const { lines, result } = captureLogs(() =>
		getPortraitButtons(win, svcStub({ partySize: 8, maxPartySize: 8 }), 1, "horizontal"),
	);
	assert.equal(result.length, 7, "the buttons it already had are returned");
	assert.equal(win.created.length, 0);
	assert.ok(
		lines.some((l) => l.includes("not enough window space")),
		"upstream's SystemExit becomes a logged refusal",
	);
});
