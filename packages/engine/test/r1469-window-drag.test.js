// SPDX-License-Identifier: GPL-2.0-or-later
// Window dragging (core/GUI/Window.cpp:316–325 IsDraggable, :551–553 the
// target-less retarget, :571–577 "move windows that otherwise ignore events",
// :658–669 OnMouseDrag). The port used to answer `!modal` and left the move to
// the host, so no engine window could be dragged.
import assert from "node:assert/strict";
import test from "node:test";
import {
	BitOp,
	Button,
	ControlAction,
	EventMgr,
	EventType,
	GEM_MB,
	GEM_MOD,
	Point,
	Region,
	setModState,
	WindowFlags,
	WindowManager,
} from "@grb/engine";

function makeWindow(flags = 0) {
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(100, 50, 200, 100));
	if (flags) win.setFlags(flags, BitOp.OR);
	return { manager, win };
}

test("IsDraggable needs a window-tracking press, then the CHU flag or Ctrl+action (Window.cpp:316–325)", () => {
	const { win } = makeWindow();
	try {
		assert.equal(win.isDraggable(), false, "nothing tracked yet");
		win.trackingView = win;
		assert.equal(win.isDraggable(), false, "tracked, but neither flag nor Ctrl");
		win.setFlags(WindowFlags.Draggable, BitOp.OR);
		assert.equal(win.isDraggable(), true, "the CHU Draggable flag");

		// a control that tracked the press is not the window
		const { win: other } = makeWindow(WindowFlags.Draggable);
		const button = new Button(new Region(0, 0, 20, 20));
		button.controlId = 1;
		other.addSubview(button);
		other.trackingView = button;
		assert.equal(other.isDraggable(), false, "only the window itself drags it");

		// the modal exception the old stand-in invented does not exist upstream:
		// a modal window with the flag is still draggable
		const { win: modal } = makeWindow(WindowFlags.Draggable | WindowFlags.Modal);
		modal.trackingView = modal;
		assert.equal(modal.isDraggable(), true);
	} finally {
		setModState(GEM_MOD.CTRL, false);
	}
});

test("Ctrl + action button drags any tracked window (Window.cpp:320–324)", () => {
	const { manager, win } = makeWindow();
	const events = new EventMgr({ windowManager: manager });
	try {
		// press inside the window on empty space so the window itself tracks it
		events.dispatchEvent({
			...EventMgr.createMouseBtnEvent(new Point(150, 80), GEM_MB.ACTION, true),
			buttonStates: GEM_MB.ACTION,
		});
		assert.equal(win.trackingView, win, "the press tracks the window itself");
		assert.equal(win.isDraggable(), false, "no flag, no Ctrl yet");
		setModState(GEM_MOD.CTRL, true);
		assert.equal(win.isDraggable(), true, "Ctrl + action button makes it draggable");
	} finally {
		setModState(GEM_MOD.CTRL, false);
	}
});

test("dragging the window's empty space moves the frame and skips motion dispatch (Window.cpp:551–577, :658–669)", () => {
	const { manager, win } = makeWindow(WindowFlags.Draggable);
	const events = new EventMgr({ windowManager: manager });
	events.dispatchEvent({
		...EventMgr.createMouseBtnEvent(new Point(150, 80), GEM_MB.ACTION, true),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.trackingView, win);
	const before = { x: win.frame.x, y: win.frame.y };
	// The move is below MOUSE_DRAG_RADIUS: upstream runs the window drag before that
	// gate because target was retargeted to the window (:551–553, :571–577).
	events.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(147, 78),
		deltaX: 3,
		deltaY: 2,
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.frame.x, before.x - 3, "frame.origin - me.Delta() (:662–664)");
	assert.equal(win.frame.y, before.y - 2);
	assert.equal(win.hoverView, null, "DispatchMouseMotion is skipped while the window drags");
});

test("a window without the flag stays put on a drag (Window.cpp:658–663)", () => {
	const { manager, win } = makeWindow();
	const events = new EventMgr({ windowManager: manager });
	events.dispatchEvent({
		...EventMgr.createMouseBtnEvent(new Point(150, 80), GEM_MB.ACTION, true),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.trackingView, win, "a target-less press still tracks the window");
	assert.equal(win.isDraggable(), false);
	const before = { x: win.frame.x, y: win.frame.y };
	events.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(140, 70),
		deltaX: 10,
		deltaY: 10,
		buttonStates: GEM_MB.ACTION,
	});
	assert.deepEqual({ x: win.frame.x, y: win.frame.y }, before, "no flag, no Ctrl → no move");
});

test("a press on a control keeps the control's tracking, not a window drag", () => {
	const { manager, win } = makeWindow(WindowFlags.Draggable);
	const button = new Button(new Region(0, 0, 40, 40));
	button.controlId = 7;
	button.setAction(ControlAction.Click, () => {});
	win.addSubview(button);
	const events = new EventMgr({ windowManager: manager });
	events.dispatchEvent({
		...EventMgr.createMouseBtnEvent(new Point(110, 60), GEM_MB.ACTION, true),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.trackingView, button, "the control took the press");
	assert.equal(win.isDraggable(), false);
	const before = { x: win.frame.x, y: win.frame.y };
	events.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(104, 54),
		deltaX: 6,
		deltaY: 6,
		buttonStates: GEM_MB.ACTION,
	});
	assert.deepEqual(
		{ x: win.frame.x, y: win.frame.y },
		before,
		"a control drag is not a window move",
	);
});
