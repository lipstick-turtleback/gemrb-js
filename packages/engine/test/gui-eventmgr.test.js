// Pins for GUI EventMgr (EventMgr.cpp): hotkey short-circuit, key repeat counting,
// event taps (observe, never consume — EventMgr.cpp:317–330), touch filter,
// WindowManager tap order.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EventMgr,
	EventType,
	eventMaskFromType,
	fingerDown,
	mouseButtonState,
	mouseDown,
} from "../src/core/GUI/EventMgr.js";

test("EventMgr: hotkey consumes; else forwards to WindowManager", () => {
	const forwarded = [];
	const mgr = new EventMgr({
		windowManager: { dispatchEvent: (e) => forwarded.push(e) },
		getMilliseconds: () => 100,
	});
	mgr.registerHotKeyCallback(() => true, 65);
	mgr.dispatchEvent(EventMgr.createKeyEvent(65, true));
	assert.equal(forwarded.length, 0, "hotkey consumed");
	mgr.dispatchEvent(EventMgr.createKeyEvent(66, true));
	assert.equal(forwarded.length, 1, "non-hotkey forwarded");
});

test("EventMgr: key repeat increments within DPDelay", () => {
	let t = 100;
	const mgr = new EventMgr({ getMilliseconds: () => t });
	const e1 = EventMgr.createKeyEvent(65, true);
	mgr.dispatchEvent(e1);
	assert.equal(e1.repeats, 1);
	t = 200;
	const e2 = EventMgr.createKeyEvent(65, true);
	mgr.dispatchEvent(e2);
	assert.equal(e2.repeats, 2);
	t = 1000;
	const e3 = EventMgr.createKeyEvent(65, true);
	mgr.dispatchEvent(e3);
	assert.equal(e3.repeats, 1, "reset after delay");
});

test("EventMgr: touch filtered when disabled; taps observe without consuming", () => {
	const forwarded = [];
	const order = [];
	const mgr = new EventMgr({
		windowManager: {
			dispatchEvent: (e) => {
				order.push("windowManager");
				forwarded.push(e);
				return false;
			},
		},
	});
	mgr.dispatchEvent({ type: EventType.TouchDown, pos: { x: 0, y: 0 } });
	assert.equal(forwarded.length, 0, "touch filtered");
	assert.equal(mgr.dispatchEvent({ type: EventType.TouchDown, pos: { x: 0, y: 0 } }), false);
	mgr.touchInputEnabled = true;
	const seen = [];
	mgr.registerEventMonitor((e) => {
		order.push("tap");
		seen.push(e.type);
		return true; // a tap's return value is ignored upstream
	});
	const handled = mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 1, y: 1 }, 0, true));
	assert.equal(handled, false, "only the WindowManager's return is reported");
	assert.equal(forwarded.length, 1, "taps cannot consume the WindowManager's event");
	assert.deepEqual(seen, [EventType.MouseDown]);
	assert.deepEqual(order, ["windowManager", "tap"], "WindowManager tap runs first");

	let keys = 0;
	mgr.registerEventMonitor(() => keys++, eventMaskFromType(EventType.KeyDown));
	mgr.dispatchEvent(EventMgr.createKeyEvent(65, true));
	mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 1, y: 1 }, 0, false));
	assert.equal(keys, 1, "the mask filters tap delivery");
});

test("EventMgr: RegisterHotKeyCallback refuses keys below 0x20 (EventMgr.cpp:328–354)", () => {
	const mgr = new EventMgr();
	assert.equal(
		mgr.registerHotKeyCallback(() => true, 0x1f),
		false,
	);
	assert.equal(
		mgr.registerHotKeyCallback(() => true, 0x20),
		true,
	);
});

test("EventMgr: mouse press-repeat counts within DCDelay+radius, rides the release (EventMgr.cpp:243–265)", () => {
	let t = 100;
	const mgr = new EventMgr({ getMilliseconds: () => t });
	const win = { dispatchEvent: () => false };
	mgr.services.windowManager = win;

	const down = (pos) => {
		const e = { ...EventMgr.createMouseBtnEvent(pos, 1, true), buttonStates: 1 };
		mgr.dispatchEvent(e);
		return e;
	};
	const up = (pos) => {
		const e = EventMgr.createMouseBtnEvent(pos, 1, false);
		mgr.dispatchEvent(e);
		return e;
	};

	assert.equal(down({ x: 10, y: 10 }).repeats, 1);
	assert.equal(up({ x: 10, y: 10 }).repeats, 1);
	t = 200;
	assert.equal(down({ x: 12, y: 11 }).repeats, 2, "within DCDelay and radius");
	assert.equal(up({ x: 12, y: 11 }).repeats, 2, "same count rides the release");
	// NB: the release is a separate event; the counter resets on the next press
	t = 300;
	assert.equal(down({ x: 40, y: 10 }).repeats, 1, "outside the 5px radius resets");
	assert.equal(up({ x: 40, y: 10 }).repeats, 1);
	t = 400;
	assert.equal(down({ x: 41, y: 10 }).repeats, 2);
	assert.equal(up({ x: 41, y: 10 }).repeats, 2);
	t = 1000; // beyond DCDelay (250)
	assert.equal(down({ x: 41, y: 10 }).repeats, 1, "delay expiry resets");
	up({ x: 41, y: 10 });
});

test("EventMgr: MouseDown/FingerDown statics track the live buttons (EventMgr.cpp:155–168, 279–305)", () => {
	const mgr = new EventMgr();
	const win = { dispatchEvent: () => false };
	mgr.services.windowManager = win;

	mgr.dispatchEvent({ ...EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, true), buttonStates: 4 });
	assert.equal(mouseDown(), true);
	assert.equal(mouseButtonState(4), true);
	assert.equal(mouseButtonState(1), false);
	mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, false));
	assert.equal(mouseDown(), false, "release clears the flag (buttonStates 0)");

	mgr.touchInputEnabled = true;
	mgr.dispatchEvent({ type: EventType.TouchDown, pos: { x: 0, y: 0 }, fingers: [{ id: 7 }] });
	assert.equal(fingerDown(), true);
	mgr.dispatchEvent({ type: EventType.TouchUp, pos: { x: 0, y: 0 }, fingers: [{ id: 7 }] });
	assert.equal(fingerDown(), false);
	mgr.dispatchEvent({
		type: EventType.TouchGesture,
		pos: { x: 0, y: 0 },
		fingers: [{ id: 1 }, { id: 2 }],
	});
	assert.equal(fingerDown(), true);
	mgr.dispatchEvent({ type: EventType.TouchGesture, pos: { x: 0, y: 0 }, fingers: [] });
	assert.equal(fingerDown(), false, "a gesture replaces the finger set");
});

test("EventMgr: presses capture the mouse, all events stop text input (EventMgr.cpp:243–310)", async () => {
	const { setModState, modState } = await import("../src/core/GUI/EventMgr.js");
	const calls = [];
	const mgr = new EventMgr({
		captureMouse: (on) => calls.push(["capture", on]),
		stopTextInput: () => calls.push(["stopText"]),
	});
	mgr.services.windowManager = { dispatchEvent: () => false };
	mgr.dispatchEvent({ ...EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, true), buttonStates: 1 });
	assert.deepEqual(
		calls,
		[["capture", true], ["stopText"]],
		"press captures and closes text input",
	);
	calls.length = 0;
	mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, false));
	assert.deepEqual(calls, [["capture", false]], "unreleased-button release frees the capture");
	calls.length = 0;
	mgr.dispatchEvent(EventMgr.createKeyEvent(65, true));
	assert.deepEqual(calls, [["stopText"]], "non-screen events stop text input");

	// DispatchEvent stores the key modifier bits for ModState (EventMgr.cpp:207)
	setModState(2, false);
	mgr.dispatchEvent({ ...EventMgr.createKeyEvent(65, true, 2), mod: 2 });
	assert.equal(modState(2), true);
	mgr.dispatchEvent({ ...EventMgr.createKeyEvent(65, true), mod: 0 });
	assert.equal(modState(2), false);
});
