// SPDX-License-Identifier: GPL-2.0-or-later
// Window dragging (core/GUI/Window.cpp:319–328 IsDraggable, :551–553 the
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
	ScrollBar,
	Sprite2D,
	setModState,
	View,
	WindowFlags,
	WindowManager,
} from "@gemrb-js/engine";

function makeWindow(flags = 0) {
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(100, 50, 200, 100));
	if (flags) win.setFlags(flags, BitOp.OR);
	return { manager, win };
}

test("IsDraggable needs a window-tracking press, then the CHU flag or Ctrl+action (Window.cpp:319–328)", () => {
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

test("Ctrl + action button drags any tracked window (Window.cpp:323–327)", () => {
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

test("dragging the window's empty space moves the frame and skips motion dispatch (Window.cpp:554–580, :658–669)", () => {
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

test("a window without the flag stays put on a drag (Window.cpp:655–660)", () => {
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

// --- INPT-3: the tracked-drag dispatch hands `(viewLocalPoint, event)` ---------------
// `Window.#dispatchMouse` passes the converted Point first and the MouseEvent second
// (the `Slider`/`GameControl` convention), but `Window::OnMouseDrag`
// (Window.cpp:653–663) and `ScrollView::OnMouseDrag` (ScrollView.cpp:392–400) read
// `me.Delta()`/`MouseButtonState` from the event. Both overrides now take
// `(point, event)` and read `event ?? point`, so either call shape sees the event.

test("INPT-3: a window drag moves on even when the motion lands on one of its controls (Window.cpp:369–385, :656–666)", () => {
	const { manager, win } = makeWindow(WindowFlags.Draggable);
	const button = new Button(new Region(60, 60, 30, 30)); // window-local
	button.controlId = 9;
	button.setAction(ControlAction.Click, () => {});
	win.addSubview(button);
	const events = new EventMgr({ windowManager: manager });
	// press at screen (150,80) = window-local (50,30): empty space, the window tracks it
	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(150, 80), GEM_MB.ACTION, true));
	assert.equal(win.trackingView, win);
	const before = { x: win.frame.x, y: win.frame.y };
	// screen (170,120) = window-local (70,70) sits on the button: the tracked-drag
	// branch runs instead of the `!target` one, and must still read me.Delta()
	events.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(170, 120),
		deltaX: -20,
		deltaY: -40,
		buttonStates: GEM_MB.ACTION,
	});
	assert.deepEqual(
		{ x: win.frame.x, y: win.frame.y },
		{ x: before.x + 20, y: before.y + 40 },
		"frame.origin - me.Delta() with the event delta, over the window's own control",
	);
});

test("INPT-3: a window's tracked drag scrolls its content (Window.cpp:660 → ScrollView.cpp:392–400)", () => {
	const sprites = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	const template = new ScrollBar(new Region(), sprites);
	const manager = new WindowManager();
	const win = manager.createWindow(3, new Region(100, 50, 100, 80), template);
	// narrower than the frame so empty window space exists to press on
	win.addSubview(new View(new Region(0, 0, 60, 400))); // taller than the frame
	assert.equal(win.vscroll.max, 320);
	const events = new EventMgr({ windowManager: manager });
	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(185, 90), GEM_MB.ACTION, true));
	assert.equal(win.trackingView, win, "empty window space tracks the window itself");
	assert.equal(win.isDraggable(), false, "no flag: OnMouseDrag falls through to the ScrollView");
	events.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(175, 120),
		deltaX: 0,
		deltaY: -10, // Delta() = MousePos − pos (EventMgr.cpp:399–400)
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.vscroll.value, 10, "ScrollDelta(me.Delta()) ran");
	assert.deepEqual(win.scrollOffset(), new Point(0, -10));
});

test("PAGESTILL-1: a page of the game's own file never scrolls as a whole, whatever stood outside it for a moment", () => {
	const sprites = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	const win = new WindowManager().createWindow(
		3,
		new Region(100, 50, 100, 80),
		new ScrollBar(new Region(), sprites),
	);
	win.fixedPage = true;
	const area = new View(new Region(0, 0, 60, 400));
	win.addSubview(area);
	area.setFrame(new Region(0, 0, 60, 40)); // only now it gets its place, as in iwd2/MessageWindow.py:120–121
	assert.equal(win.vscroll.isVisible(), false);
	assert.equal(win.contentRegion().w, 100, "no room is kept for a bar");
	win.onMouseWheelScroll(new Point(0, -3));
	win.onMouseDrag({ deltaX: 0, deltaY: -10, buttonStates: GEM_MB.ACTION });
	assert.deepEqual(win.scrollOffset(), new Point(0, 0));
});

test("WHEELLIST-1: the wheel over a page moves the list beside the pointer", () => {
	const sprites = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	const manager = new WindowManager();
	const win = manager.createWindow(3, new Region(0, 0, 700, 300), null);
	win.fixedPage = true;
	const bar = (x, y) => {
		const one = new ScrollBar(new Region(x, y, 12, 100), sprites);
		one.setValueRange(0, 9);
		one.setValue(0);
		win.addSubview(one);
		return one;
	};
	const [left, right, empty] = [bar(200, 100), bar(450, 100), bar(600, 100)];
	empty.setValueRange(0, 0);
	const events = new EventMgr({ windowManager: manager });
	const wheel = (x, y) => {
		events.dispatchEvent({
			type: EventType.MouseScroll,
			pos: new Point(x, y),
			deltaX: 0,
			deltaY: -1,
		});
		return [left.value, right.value, empty.value];
	};
	assert.deepEqual(wheel(150, 150), [1, 0, 0]);
	assert.deepEqual(wheel(400, 150), [1, 1, 0]);
	assert.deepEqual(wheel(590, 150), [1, 2, 0], "a list that fits leaves the wheel to the next");
	assert.deepEqual(wheel(150, 20), [1, 2, 0], "above the lists nothing moves");
});
