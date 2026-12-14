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
	EventMgr.TouchInputEnabled = true; // the Interface::Setup latch (Interface.cpp:322)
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
	EventMgr.TouchInputEnabled = false; // restore the EventMgr.cpp:49 default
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
	// releasing a different button keeps the held bits (the release carries
	// the live buttonStates and clears only its own bit)
	mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 4, false));
	assert.equal(mouseDown(), false, "release clears the flag (buttonStates 0)");

	EventMgr.TouchInputEnabled = true; // the Interface::Setup latch (Interface.cpp:322)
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
	EventMgr.TouchInputEnabled = false; // restore the EventMgr.cpp:49 default
});

test("EventMgr: presses capture the mouse, non-screen events stop text input (EventMgr.cpp:243–310)", async () => {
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
	assert.deepEqual(calls, [], "keys belong to the widget — a text session survives them");
	calls.length = 0;
	mgr.dispatchEvent(EventMgr.createRedrawRequestEvent());
	assert.deepEqual(calls, [["stopText"]], "non-screen events stop text input");

	// DispatchEvent stores the key modifier bits for ModState (EventMgr.cpp:141–144)
	setModState(2, false);
	mgr.dispatchEvent({ ...EventMgr.createKeyEvent(65, true, 2), mod: 2 });
	assert.equal(modState(2), true);
	mgr.dispatchEvent({ ...EventMgr.createKeyEvent(65, true), mod: 0 });
	assert.equal(modState(2), false);
});

test("EventMgr: event helpers stamp upstream fields (EventMgr.cpp:380–530)", async () => {
	const { mousePos } = await import("../src/core/GUI/EventMgr.js");
	const cursor = mousePos();
	const motion = EventMgr.createMouseMotionEvent({ x: 10, y: 20 }, 1);
	assert.equal(motion.type, EventType.MouseMove);
	assert.equal(motion.isScreen, true);
	assert.equal(motion.mod, 1);
	assert.equal(motion.buttonStates, 0, "carries the live mouse flags");
	assert.equal(motion.deltaX, cursor.x - 10, "delta = MousePos − pos");
	assert.equal(motion.deltaY, cursor.y - 20);

	const key = EventMgr.createKeyEvent(0x41, true, 0);
	assert.equal(key.isScreen, false);
	assert.equal(key.character, 0x41);
	assert.equal(EventMgr.createKeyEvent(0x41, true, 1).character, 0x41, "towupper('A') stays 'A'");
	assert.equal(EventMgr.createKeyEvent(0x62, true, 1).character, 0x42, "shift uppercases");
	assert.equal(
		EventMgr.createKeyEvent(0x81, true).character,
		0,
		"non-printables have no character",
	);

	const wheel = EventMgr.createMouseWheelEvent({ x: 0, y: -3 });
	assert.equal(wheel.type, EventType.MouseScroll);
	assert.equal(wheel.deltaY, -3);
	assert.equal(wheel.isScreen, true);

	const down = EventMgr.createMouseBtnEvent({ x: 5, y: 5 }, 4, true);
	assert.equal(down.type, EventType.MouseDown);
	assert.equal(down.button, 4);
	assert.equal(down.buttonStates, 4);
	const up = EventMgr.createMouseBtnEvent({ x: 5, y: 5 }, 4, false);
	assert.equal(up.type, EventType.MouseUp);
	assert.equal(up.buttonStates, 0, "release clears the bit");

	const redraw = EventMgr.createRedrawRequestEvent();
	assert.equal(redraw.type, EventType.RedrawRequest);
	assert.equal(redraw.isScreen, false);
});

test("EventMgr: touch/controller helpers (EventMgr.cpp:447–529)", () => {
	const fingers = [
		{ id: 1, x: 10, y: 20, deltaX: 2, deltaY: -1 },
		{ id: 2, x: 30, y: 40, deltaX: -5, deltaY: 0 },
	];
	const touch = EventMgr.createTouchEvent(fingers, 2, true, 0.5);
	assert.equal(touch.type, EventType.TouchDown);
	assert.equal(touch.isScreen, true);
	assert.equal(touch.numFingers, 2);
	assert.equal(touch.pressure, 0.5);
	assert.deepEqual(touch.pos, { x: 20, y: 30 }, "average of the fingers");
	assert.equal(touch.deltaX, -5, "largest |deltaX| wins");
	assert.equal(touch.deltaY, -1);
	assert.equal(touch.fingers.length, 2);
	assert.equal(
		EventMgr.createTouchEvent(fingers, 6, true),
		null,
		"more than FINGER_MAX is refused",
	);

	const gesture = EventMgr.createTouchGesture(touch, 1.25, 0.5);
	assert.equal(gesture.type, EventType.TouchGesture);
	assert.equal(gesture.dTheta, 1.25);
	assert.equal(gesture.dDist, 0.5);
	assert.equal(gesture.numFingers, 2);

	const axis = EventMgr.createControllerAxisEvent(0, 7, 0.5);
	assert.equal(axis.type, EventType.ControllerAxis);
	assert.equal(axis.axisDelta, 7);
	assert.equal(axis.axisPct, 0.5);

	const btn = EventMgr.createControllerButtonEvent(0, true);
	assert.equal(btn.type, EventType.ControllerButtonDown);
	assert.equal(btn.button, 0);
	// button A is enum 0, so upstream's bitmask |= 0 never records it (EventMgr.cpp:511–519)
	assert.equal(btn.buttonStates, 0);
	assert.equal(btn.isScreen, true);
	const b = EventMgr.createControllerButtonEvent(1, true); // B = bit 1
	assert.equal(b.buttonStates, 1);
	assert.equal(EventMgr.createControllerButtonEvent(1, false).buttonStates, 0);
});

test("EventMgr: controller buttons mirror onto the mouse flags (EventMgr.cpp:215–241)", async () => {
	const {
		controllerButtonState,
		keyEventFromController,
		mouseEventFromController,
		mouseEventFromTouch,
	} = await import("../src/core/GUI/EventMgr.js");
	let t = 100;
	const mgr = new EventMgr({ getMilliseconds: () => t });
	mgr.services.windowManager = { dispatchEvent: () => false };

	const down = EventMgr.createControllerButtonEvent(0, true); // A mirrors to GEM_MB_ACTION
	mgr.dispatchEvent(down);
	assert.equal(mouseDown(), true, "A mirrors into the mouse flags");
	assert.equal(down.repeats, 1);

	t = 200;
	const again = EventMgr.createControllerButtonEvent(0, true);
	mgr.dispatchEvent(again);
	assert.equal(again.repeats, 2, "double-press within DCDelay");

	const up = EventMgr.createControllerButtonEvent(0, false);
	mgr.dispatchEvent(up);
	assert.equal(up.repeats, 2, "the count rides the release");
	assert.equal(mouseDown(), false, "release clears the mirrored mouse flag");

	// A/B differ only in e.button — A is enum 0, which the buttonStates bitmask
	// cannot record (EventMgr.cpp:511–519); B (bit 1) can
	mgr.dispatchEvent(EventMgr.createControllerButtonEvent(1, true));
	assert.equal(controllerButtonState(1), true);
	mgr.dispatchEvent(EventMgr.createControllerButtonEvent(1, false));
	assert.equal(controllerButtonState(1), false);

	const stick = EventMgr.createControllerButtonEvent(7, true); // LEFTSTICK = MIDDLE
	mgr.dispatchEvent(stick);
	assert.equal(mouseButtonState(2), true);
	mgr.dispatchEvent(EventMgr.createControllerButtonEvent(7, false));
	assert.equal(mouseButtonState(2), false);

	// converters (EventMgr.cpp:66–148)
	assert.equal(keyEventFromController({ button: 11 }).keycode, 0x83, "DPad up → GEM_UP");
	assert.equal(keyEventFromController({ button: 99 }).keycode, 0);
	const me = mouseEventFromController({ button: 1, axis: 0, axisDelta: -4 });
	assert.equal(me.button, 4, "B → GEM_MB_MENU");
	assert.equal(me.deltaY, -4);
	assert.equal(me.buttonStates, 0);
	const touchMe = mouseEventFromTouch({ pos: { x: 3, y: 4 }, deltaX: 1, deltaY: 2 }, true);
	assert.equal(touchMe.button, 1);
	assert.equal(touchMe.buttonStates, 1);
	assert.equal(touchMe.repeats, 1);
});

// INPT-2 — `KeyboardKey` is `unsigned short` upstream (EventMgr.h:90), so every
// keycode truncates to 16 bits on the way into an event. The port kept the full
// `SDL_Keycode`, and the scancode-masked keys (`SDLK_KP_5` = 0x4000005d → 0x005d)
// therefore skipped the printable test (EventMgr.cpp:421) and missed the hotkey table.
test("EventMgr: CreateKeyEvent stores 16-bit KeyboardKey values (EventMgr.h:90, EventMgr.cpp:415–434)", () => {
	const kp5 = EventMgr.createKeyEvent(0x4000005d, true, 0); // SDLK_KP_5
	assert.equal(kp5.keycode, 0x5d, "the keycode truncates to the KeyboardKey width");
	assert.equal(kp5.character, 0x5d, "0x5d is printable, so it carries a character too");
	assert.equal(
		EventMgr.createKeyEvent(0x40000005, true, 0).character,
		0,
		"0x05 is below ' ' after truncation → no character",
	);
	assert.equal(
		EventMgr.createKeyEvent(-1, true, 0).keycode,
		0xffff,
		"unsigned short conversion, not a negative number",
	);
});

test("EventMgr: a hotkey registered for the truncated key fires on a masked keycode (EventMgr.cpp:205–206)", () => {
	let fired = 0;
	const mgr = new EventMgr({ getMilliseconds: () => 100 });
	assert.equal(
		mgr.registerHotKeyCallback(() => {
			fired++;
			return true;
		}, 0x5d), // ']' — the low 16 bits of SDLK_KP_5
		true,
	);
	mgr.dispatchEvent(EventMgr.createKeyEvent(0x4000005d, true, 0));
	assert.equal(fired, 1, "(mod << 16) | keycode is upstream's 16-bit mask");
	assert.equal(
		mgr.registerHotKeyCallback(() => true, 0x20000000),
		false,
		"the refusal test sees the truncated key (0x0000 < ' ')",
	);
});
