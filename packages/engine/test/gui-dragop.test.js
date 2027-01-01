// Pin the control drag-and-drop slice: View::DragOp (View.h:205–235, View.cpp:20–28),
// Control::DragOperation/AcceptsDragOperation/DragCursor (Control.cpp:234–270),
// Control::ControlDragOp (Control.h:83–116), Button::CompleteDragOperation/DragCursor
// (Button.cpp:440–456) and the window half of the protocol
// (Window::DispatchMouseMotion/Up/TouchUp/SubviewRemoved/Cursor, Window.cpp:93–112,
// 231–242, 350–451).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, getDebugModes, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { Control, ControlAction, ControlDragOp } from "../src/core/GUI/Control.js";
import { EventType, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { DragOp, View } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { setTimerClock, updateTimers } from "../src/core/Interface.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";

// Engine refusals reach the faithful Log() pipeline (Logging.js), rule 12.
let captureSink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level > LogLevel.WARNING) return;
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

/** A window on a plain fake manager; screen coordinates == window-local ones. */
function makeWindow(services = {}) {
	return new Window(new Region(0, 0, 100, 40), { services });
}

/**
 * Press `source`, then move far enough inside it to pass EventMgr::mouseDragRadius
 * (EventMgr.h:250–251) while the tracked view is still the hovered one — the only
 * way upstream creates a drag (Window.cpp:376–379). Returns the live operation.
 */
function startDrag(win, source, { x = 5, y = 5 } = {}) {
	win.dispatchEvent({ type: EventType.MouseDown, pos: new Point(x, y), button: GEM_MB.ACTION });
	const far = Math.min(source.frame.w - 1, x + 11);
	win.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(far, y),
		buttonStates: GEM_MB.ACTION,
	});
	return win.drag;
}

test("A control that is repeating never starts a drag (Control.cpp:235–238)", () => {
	const win = makeWindow();
	const ctrl = new Control(new Region(0, 0, 30, 30));
	win.addSubview(ctrl);
	// Mouse-down with a repeat delay arms the action timer (Control.cpp:289–295),
	// and that same timer is what makes the control track the press (Control.h:141).
	ctrl.setAction(ControlAction.Click, () => {});
	ctrl.setActionInterval(200);
	ctrl.onMouseDown(new Point(5, 5), { button: GEM_MB.ACTION, repeats: 1 });
	assert.ok(ctrl.actionTimer, "the repeating control armed its action timer");
	assert.equal(ctrl.tracksMouseDown(), true, "TracksMouseDown is exactly bool(actionTimer)");
	assert.equal(ctrl.dragOperation(), null, "a repeating control does not drag");
	ctrl.clearActionTimer();
	assert.equal(ctrl.tracksMouseDown(), false);
});

test("Two controls accept each other's drag only when they share a variable name", () => {
	const win = makeWindow();
	const source = new Control(new Region(0, 0, 30, 30));
	const dest = new Control(new Region(50, 0, 30, 30));
	win.addSubview(source);
	win.addSubview(dest);
	const op = new ControlDragOp(source);

	// Unbound controls share the empty ieVariable, so they are "swappable"
	// (Control.cpp:253–263).
	assert.equal(dest.acceptsDragOperation(op), true);
	dest.varName = "INV";
	assert.equal(dest.acceptsDragOperation(op), false, "one bound, one not: refused");
	source.varName = "INV";
	assert.equal(dest.acceptsDragOperation(op), true, "same variable: accepted");
	dest.varName = "OTHER";
	assert.equal(dest.acceptsDragOperation(op), false, "different variables: refused");

	// Upstream asserts the target is not the source (Control.cpp:257); the port logs
	// the refusal instead (rule 12, marked port addition).
	const sink = [];
	withLogCapture(() => {
		assert.equal(source.acceptsDragOperation(op), false);
	}, sink);
	assert.equal(sink.length, 1, "the self-targeted drag was logged");
	assert.equal(sink[0][0], "Control");
	assert.match(sink[0][1], /DragOp targeted the source control/);

	// A non-control drag hits View::AcceptsDragOperation (View.h:226), which refuses.
	assert.equal(dest.acceptsDragOperation(new DragOp(new View(new Region(0, 0, 4, 4)))), false);
	// …and the plain View defaults do nothing at all (View.h:225–227).
	const plain = new View(new Region(0, 0, 4, 4));
	assert.equal(plain.dragOperation(), null);
	assert.equal(plain.acceptsDragOperation(op), false);
	assert.equal(plain.tracksMouseDown(), false, "View::TracksMouseDown (View.h:223)");
});

test("Ending a drag runs the drop protocol in upstream order (Control.h:96–113)", () => {
	const win = makeWindow();
	const source = new Control(new Region(0, 0, 30, 30));
	const dest = new Control(new Region(50, 0, 30, 30));
	win.addSubview(source);
	win.addSubview(dest);
	const order = [];
	source.setAction(ControlAction.DragDropSource, () => order.push("source"));
	dest.setAction(ControlAction.DragDropDest, () => order.push("dest"));
	source.completeDragOperation = (dop) =>
		order.push(dop.destination() ? "complete:drop" : "complete:none");

	const op = new ControlDragOp(source);
	assert.equal(op.source(), source);
	assert.equal(op.destination(), null);
	// A drag that was never accepted tells the source it is over, and nothing else.
	op.dispose();
	assert.deepEqual(order, ["complete:none"]);

	const op2 = new ControlDragOp(source);
	op2.dropView = dest;
	assert.equal(op2.destination(), dest);
	// ~ControlDragOp runs before ~DragOp: the source action, the destination
	// action, then the source's CompleteDragOperation.
	op2.dispose();
	assert.deepEqual(order, ["complete:none", "source", "dest", "complete:drop"]);
});

test("The release dispatches nothing when the drop is refused (Window.cpp:355–422)", () => {
	const win = makeWindow();
	const source = new Button(new Region(0, 0, 30, 30));
	const dest = new Button(new Region(50, 0, 30, 30));
	win.addSubview(source);
	win.addSubview(dest);
	source.varName = "INV";
	dest.varName = "OTHER";
	const seen = [];
	const clicks = [];
	dest.setAction(ControlAction.Click, () => clicks.push("click"));
	dest.setAction(ControlAction.DragDropDest, () => clicks.push("drop"));
	// Wrap, never replace: the buttons keep their own hover laws.
	const enter = dest.onMouseEnter.bind(dest);
	dest.onMouseEnter = (me, drag) => {
		seen.push(["enter", drag ? "drag" : "none"]);
		enter(me, drag);
	};
	const leave = source.onMouseLeave.bind(source);
	source.onMouseLeave = (me, drag) => {
		seen.push(["leave", drag ? "drag" : "none"]);
		leave(me, drag);
	};

	// Press and start the drag inside the source: the button shows its pressed
	// image (Button.cpp:472–474).
	assert.ok(startDrag(win, source) instanceof ControlDragOp);
	assert.equal(source.state, ButtonState.PRESSED);
	// Moving onto the destination carries the live operation into the hover pair
	// (Window.cpp:355–363), and leaving with the drag in hand un-presses the source
	// (Button.cpp:534–541).
	win.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(60, 15),
		buttonStates: GEM_MB.ACTION,
	});
	assert.deepEqual(seen, [
		["leave", "drag"],
		["enter", "drag"],
	]);
	assert.equal(source.state, ButtonState.UNPRESSED, "the source un-pressed itself on leave");
	// The destination refuses (different variables), and the source no longer
	// tracks the press, so upstream delivers no mouse-up to anybody (Window.cpp:413)
	// — neither a click on the destination nor a drop.
	win.dispatchEvent({ type: EventType.MouseUp, pos: new Point(60, 15), button: GEM_MB.ACTION });
	assert.deepEqual(clicks, []);
	assert.equal(win.drag, null, "drag = NULL (Window.cpp:420)");
	assert.equal(win.trackingView, null);
});

test("Removing the tracked subtree ends the drag like a release (Window.cpp:93–112)", () => {
	const win = makeWindow();
	const source = new Button(new Region(0, 0, 30, 30));
	win.addSubview(source);
	let completes = 0;
	source.completeDragOperation = () => completes++;
	assert.ok(startDrag(win, source));
	assert.equal(completes, 0);
	assert.ok(win.removeSubview(source));
	assert.equal(completes, 1, "SubviewRemoved ran the operation's dispose exactly once");
	assert.equal(win.drag, null);
	assert.equal(win.trackingView, null);
	assert.equal(
		win.hoverView,
		win.contentView,
		"a removed hover view hands the hover to its former parent (Window.cpp:104–108)",
	);
});

test("The drag operation's cursor wins over every other cursor (Window.cpp:231–242)", () => {
	const swap = new Sprite2D(new Region(0, 0, 8, 8));
	const hover = new Sprite2D(new Region(0, 0, 8, 8));
	const win = makeWindow();
	const ctrl = new Control(new Region(0, 0, 30, 30));
	ctrl.setCursor(hover);
	win.addSubview(ctrl);
	win.hoverView = ctrl;
	assert.equal(win.cursor(), hover, "elsewhere the hovered view's cursor applies");
	const op = new DragOp(ctrl, swap);
	win.drag = op;
	assert.equal(win.cursor(), swap, "while dragging, only the operation's cursor shows");
	op.cursor = null;
	assert.equal(win.cursor(), hover, "an operation without a cursor defers again");
	win.drag = null;
	win.hoverView = null;
});

test("A button drags its picture and sheds its selection border (Button.cpp:440–456)", () => {
	const win = makeWindow();
	const button = new Button(new Region(0, 0, 20, 20));
	win.addSubview(button);
	const icon = new Sprite2D(new Region(0, 0, 20, 20));
	button.picture = icon;
	assert.equal(button.dragCursor(), icon, "the button picture rides the cursor");

	button.setBorder(1, { r: 255, g: 255, b: 255 }, false, false, new Region(0, 0, 20, 20));
	button.enableBorder(1, true);
	assert.equal(button.borders[1].enabled, true);
	const op = new ControlDragOp(button);
	// ~DragOp → Button::CompleteDragOperation: the dragged button loses its frame.
	op.dispose();
	assert.equal(button.borders[1].enabled, false);

	// A border on a button that was not the dragged one stays up.
	const other = new Button(new Region(40, 0, 20, 20));
	win.addSubview(other);
	other.setBorder(1, { r: 255, g: 255, b: 255 }, true, false, new Region(0, 0, 20, 20));
	other.completeDragOperation(op);
	assert.equal(other.borders[1].enabled, true);
});

test("Debug VIEWS mode gives the swap cursor and highlights the hovered view", () => {
	const saved = getDebugModes();
	const swap = new Sprite2D(new Region(0, 0, 8, 8));
	let asked = null;
	const win = makeWindow({
		cursorAt: (index) => {
			asked = index;
			return swap;
		},
	});
	const ctrl = new Control(new Region(0, 0, 30, 30));
	win.addSubview(ctrl);
	try {
		// Outside debug mode a control has no cursor of its own (Control.cpp:265–270).
		setDebugMode(DebugMode.VIEWS, BitOp.NAND);
		assert.equal(ctrl.dragCursor(), null);
		setDebugMode(DebugMode.VIEWS, BitOp.SET);
		assert.equal(ctrl.dragCursor(), swap);
		assert.equal(asked, IE_CURSOR.IE_CURSOR_SWAP, "core->Cursors[IE_CURSOR_SWAP]");
		// View::MouseEnter/MouseLeave flip the debug flag under the same mode
		// (View.cpp:710–727).
		assert.equal(ctrl.debuginfo, false);
		win.dispatchEvent({ type: EventType.MouseMove, pos: new Point(5, 5) });
		assert.equal(ctrl.debuginfo, true, "MouseEnter highlights the view");
		win.dispatchEvent({ type: EventType.MouseMove, pos: new Point(60, 5) });
		assert.equal(ctrl.debuginfo, false, "MouseLeave clears it and dirties the view");
	} finally {
		setDebugMode(saved);
	}
});

test("A one-finger touch drop accepts first, a multi-finger release ignores the drag (Window.cpp:437–454)", () => {
	const win = makeWindow();
	const source = new Button(new Region(0, 0, 30, 30));
	const dest = new Button(new Region(50, 0, 30, 30));
	win.addSubview(source);
	win.addSubview(dest);
	const hits = [];
	source.setAction(ControlAction.DragDropSource, () => hits.push("source"));
	dest.setAction(ControlAction.DragDropDest, () => hits.push("dest"));

	const down = (x, y, numFingers = 1) => ({
		type: EventType.TouchDown,
		pos: new Point(x, y),
		numFingers,
	});
	const up = (x, y, numFingers = 1) => ({
		type: EventType.TouchUp,
		pos: new Point(x, y),
		numFingers,
	});

	// Touch never creates a drag operation (only mouse motion does), so the
	// operation is installed the way the interface-level item drag would.
	win.dispatchEvent(down(15, 15));
	assert.equal(win.trackingView, source);
	win.drag = new ControlDragOp(source);
	// A two-finger release ignores the drag (Window.cpp:439) and ends it.
	win.dispatchEvent(up(60, 15, 2));
	assert.deepEqual(hits, [], "a multi-finger release is not a drop");
	assert.equal(win.drag, null);

	// With one finger the accept test runs before the source test — the opposite of
	// the mouse path — so releasing over the source itself logs the self-target
	// refusal (Control.cpp:257) and still drops nothing.
	win.dispatchEvent(down(15, 15));
	win.drag = new ControlDragOp(source);
	const sink = [];
	withLogCapture(() => {
		win.dispatchEvent(up(15, 15, 1));
	}, sink);
	assert.match(sink[0]?.[1] ?? "", /DragOp targeted the source control/);
	assert.deepEqual(hits, []);
	assert.equal(win.drag, null);

	// A one-finger release over a control that accepts: drop protocol, then clear.
	win.dispatchEvent(down(15, 15));
	const op = new ControlDragOp(source);
	win.drag = op;
	win.dispatchEvent(up(60, 15, 1));
	assert.equal(op.destination(), dest, "dropView = target (Window.cpp:441)");
	assert.deepEqual(hits, ["source", "dest"]);
	assert.equal(win.drag, null);
	assert.equal(win.trackingView, null);
});

test("An item on the cursor is a drop or nothing at all (Button.cpp:460–506)", () => {
	let item = null;
	const win = makeWindow({ getDraggedItem: () => item });
	const dropTarget = new Button(new Region(0, 0, 20, 20));
	const plain = new Button(new Region(40, 0, 20, 20));
	win.addSubview(dropTarget);
	win.addSubview(plain);
	const hits = [];
	dropTarget.setAction(ControlAction.DragDropDest, () => hits.push("drop"));
	plain.setAction(ControlAction.Click, () => hits.push("click"));

	item = { name: "potion" };
	// With an item in hand a press on a control that cannot take it is absorbed
	// without pressing it (Button.cpp:462–465).
	assert.equal(plain.onMouseDown(new Point(5, 5), { button: GEM_MB.ACTION }), true);
	assert.equal(plain.state, ButtonState.UNPRESSED, "the press never reached the state block");
	// …and the release over that control "didn't happen" (Button.cpp:487–491).
	assert.equal(
		plain.onMouseUp(new Point(5, 5), { button: GEM_MB.ACTION, repeats: 1 }),
		false,
		"an unhandled drop is not a click",
	);
	assert.deepEqual(hits, []);
	// The control that handles the drop takes it, and the release never unwinds or
	// toggles anything (the drop branch returns first).
	dropTarget.setState(ButtonState.PRESSED);
	assert.equal(dropTarget.onMouseUp(new Point(5, 5), { button: GEM_MB.ACTION, repeats: 1 }), true);
	assert.deepEqual(hits, ["drop"]);
	assert.equal(dropTarget.state, ButtonState.PRESSED, "the drop branch leaves the state alone");
	// The same release as part of a repeat sequence does not take the drop branch
	// (Button.cpp:484: `drag && me.repeats == 1`), but Control::OnMouseUp retries the
	// release as a single click (Control.cpp:287–290), and that retry — virtual, back
	// into Button::OnMouseUp — is a drop again.
	dropTarget.onMouseUp(new Point(5, 5), { button: GEM_MB.ACTION, repeats: 2 });
	assert.equal(dropTarget.state, ButtonState.UNPRESSED, "the unwind ran before the retry");
	assert.deepEqual(hits, ["drop", "drop"]);
	item = null;
});

// One clock law: GemRB runs GetMilliseconds everywhere (Interface.h), so the fire
// date Timer.h:26–29 computes and the sweep Interface.cpp:1031–1040 performs share
// a clock. Control::DragOperation schedules DragDropCreate with SetTimer(h, 0, 0)
// (Control.cpp:234–252): with a clock installed, one sweep at that time runs it.
test("DragDropCreate fires on the installed timer clock (Control.cpp:234–252)", () => {
	const clock = 1000;
	setTimerClock(() => clock);
	try {
		let lifted = 0;
		const ctrl = new Control(new Region(0, 0, 10, 10));
		ctrl.setAction(ControlAction.DragDropCreate, () => lifted++);
		ctrl.dragOperation();
		updateTimers(clock - 1);
		assert.equal(lifted, 0, "the timer fires only at or after its date");
		updateTimers(clock);
		assert.equal(lifted, 1, "the zero-delay timer fired once");
		updateTimers(clock + 100);
		assert.equal(lifted, 1, "repeats 0 means exactly one run (Timer.h:51–64)");
	} finally {
		setTimerClock(null);
	}
});

test("DRAGTWICE-1: a control can be dragged from again, and a quick drop comes after the pick-up", () => {
	const clock = 1000;
	setTimerClock(() => clock);
	try {
		const order = [];
		const source = new Control(new Region(0, 0, 10, 10));
		const dest = new Control(new Region(20, 0, 10, 10));
		source.setAction(ControlAction.DragDropCreate, () => order.push("lift"));
		dest.setAction(ControlAction.DragDropDest, () => order.push("drop"));
		const slow = source.dragOperation();
		updateTimers(clock);
		slow.dropView = dest;
		slow.dispose();
		const quick = source.dragOperation();
		assert.ok(quick, "the slot is not busy with the drag before");
		quick.dropView = dest;
		quick.dispose();
		updateTimers(clock);
		assert.deepEqual(order, ["lift", "drop", "lift", "drop"]);
	} finally {
		setTimerClock(null);
	}
});
