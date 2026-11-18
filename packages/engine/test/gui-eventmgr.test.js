// Pins for GUI EventMgr (EventMgr.cpp): hotkey short-circuit, key repeat counting,
// monitor tap, touch filter, forward to WindowManager.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { EventMgr, EventType } from "../src/core/GUI/EventMgr.js";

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

test("EventMgr: touch filtered when disabled; monitor tap consumes", () => {
	const forwarded = [];
	const mgr = new EventMgr({ windowManager: { dispatchEvent: (e) => forwarded.push(e) } });
	mgr.dispatchEvent({ type: EventType.TouchDown, pos: { x: 0, y: 0 } });
	assert.equal(forwarded.length, 0, "touch filtered");
	mgr.registerEventMonitor(() => true);
	mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 1, y: 1 }, 0, true));
	assert.equal(forwarded.length, 0, "monitor consumed");
});
