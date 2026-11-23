// Pins for GUI EventMgr (EventMgr.cpp): hotkey short-circuit, key repeat counting,
// event taps (observe, never consume — EventMgr.cpp:317–330), touch filter,
// WindowManager tap order.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { EventMgr, EventType, eventMaskFromType } from "../src/core/GUI/EventMgr.js";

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
