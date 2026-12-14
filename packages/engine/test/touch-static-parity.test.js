// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the touch-input law dug this round (owner r1216): EventMgr's class
// statics (EventMgr.cpp:47–49), the Interface::Setup latch (Interface.cpp:322–325),
// the DispatchEvent touch filter (EventMgr.cpp:176–178), the projectile
// selection-circle multiplier (Projectile.cpp:2186) and the IsTouchGUI trigger
// (Triggers.cpp:4312–4315). Everything reads the ONE shared static — no host
// stand-in (rule 13).

import assert from "node:assert/strict";
import test from "node:test";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { Control } from "../src/core/GUI/Control.js";
import { EventMgr, EventType } from "../src/core/GUI/EventMgr.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { getEllipseSize } from "../src/core/Projectile.js";
import { setupInputStatics, setVideoDriver } from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));
const trig = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "",
	objectParameter: null,
	...o,
});

test("EventMgr keeps the GemRB class statics with upstream defaults (EventMgr.cpp:47–49)", () => {
	assert.equal(EventMgr.DCDelay, 250);
	assert.equal(EventMgr.DPDelay, 250);
	assert.equal(EventMgr.TouchInputEnabled, false);
	// Every instance shares the static — TextArea-style `events.touchInputEnabled`
	// reads the same live value, like C++ static member access.
	const mgr = new EventMgr();
	assert.equal(mgr.touchInputEnabled, false);
	EventMgr.TouchInputEnabled = true;
	assert.equal(mgr.touchInputEnabled, true);
	assert.equal(new EventMgr().touchInputEnabled, true);
	EventMgr.TouchInputEnabled = false;
	assert.equal(mgr.touchInputEnabled, false);
});

test("DispatchEvent drops touch events until TouchInputEnabled latches true (EventMgr.cpp:176–178)", () => {
	const received = [];
	const services = {
		getMilliseconds: () => 1000,
		windowManager: { dispatchEvent: (e) => (received.push(e), true) },
	};
	const mgr = new EventMgr(services);
	const touch = { type: EventType.TouchDown, pos: { x: 5, y: 5 }, fingers: [{ id: 1 }] };
	assert.equal(mgr.dispatchEvent({ ...touch }), false, "touch off -> dropped before WindowManager");
	assert.equal(received.length, 0);
	EventMgr.TouchInputEnabled = true;
	try {
		assert.equal(mgr.dispatchEvent({ ...touch }), true, "touch on -> reaches WindowManager");
		assert.equal(received.length, 1);
	} finally {
		EventMgr.TouchInputEnabled = false;
	}
	// Mouse events never gate on touch.
	const mouse = { type: EventType.MouseMove, pos: { x: 6, y: 7 } };
	assert.equal(mgr.dispatchEvent({ ...mouse }), true);
});

test("setupInputStatics: TouchInput < 0 asks the video driver, else the config bit lands (Interface.cpp:322)", () => {
	const driver = { touchInputEnabled: () => true };
	setVideoDriver(driver);
	setupInputStatics({
		TouchInput: -1,
		DoubleClickDelay: 300,
		ActionRepeatDelay: 400,
		DebugFlags: 0x21,
	});
	assert.equal(EventMgr.TouchInputEnabled, true, "auto-probe follows the driver");
	assert.equal(EventMgr.DCDelay, 300);
	assert.equal(Control.ActionRepeatDelay, 400);
	assert.equal(GameControl.DebugFlags, 0x21);

	setVideoDriver({ touchInputEnabled: () => false });
	setupInputStatics({}); // defaults: TouchInput -1 → driver probe false
	assert.equal(EventMgr.TouchInputEnabled, false);

	setupInputStatics({ TouchInput: 1 });
	assert.equal(EventMgr.TouchInputEnabled, true, "explicit config overrides a non-touch driver");
	setupInputStatics({ TouchInput: 0 });
	assert.equal(EventMgr.TouchInputEnabled, false, "explicit 0 stays off");

	// No driver (headless harness): the port addition reads false (Interface.cpp
	// Setup would have thrown in InitVideo before this line upstream).
	setVideoDriver(null);
	setupInputStatics({});
	assert.equal(EventMgr.TouchInputEnabled, false);

	// :326 — UE-PI-1: ConfigurePointer receives the four gamepad settings (defaults when unset).
	const pointer = [];
	setVideoDriver({
		touchInputEnabled: () => false,
		configurePointer: (...args) => pointer.push(args),
	});
	setupInputStatics({ GamepadPointerSpeed: 12, GamepadPointerAccel: 90 });
	assert.deepEqual(pointer, [[12, 90, 5000, 5000]]);
	setVideoDriver(null);

	// Restore the upstream static defaults for other suites in this file.
	EventMgr.DCDelay = 250;
	EventMgr.DPDelay = 250;
	Control.ActionRepeatDelay = 250;
	GameControl.DebugFlags = 0;
});

test("projectile selection-circle multiplier follows the touch static (Projectile.cpp:2186)", () => {
	// circleSize 5 → w=2*(4*8)=64, h=trunc(64*0.6)=38
	assert.deepEqual(getEllipseSize(5), { w: 70, h: 41 }, "1.1x when touch is off");
	EventMgr.TouchInputEnabled = true;
	try {
		assert.deepEqual(getEllipseSize(5), { w: 89, h: 53 }, "1.4x when touch is on (truncated ints)");
	} finally {
		EventMgr.TouchInputEnabled = false;
	}
});

test("istouchgui mirrors EventMgr::TouchInputEnabled (Triggers.cpp:4312–4315)", () => {
	assert.equal(handlers.istouchgui(null, trig(), {}), 0);
	EventMgr.TouchInputEnabled = true;
	try {
		assert.equal(handlers.istouchgui(null, trig(), {}), 1);
	} finally {
		EventMgr.TouchInputEnabled = false;
	}
});
