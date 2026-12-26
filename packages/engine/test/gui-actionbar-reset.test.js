// Pin the two halves of the item-drag operation's environment:
//   1. Window::DispatchEvent's GEM_MB_MENU arm (Window.cpp:579–592) — a right-press
//      that lands on empty window space (target NULL → `target = this`) or on a
//      disabled control calls Interface::ResetActionBar (Interface.h:723–727) and is
//      still absorbed; the action button never resets, and a target-less press tracks
//      the window itself (DispatchMouseDown, Window.cpp:388–401).
//   2. Interface::ItemDragOp (Interface.h:258–266, Interface.cpp:175–204) as a real
//      DragOp over the static dummy control ("itembutton"), with ~ItemDragOp refocusing
//      WIN_INV on every path that clears the owned operation
//      (Interface::ReleaseDraggedItem / DragItem's destroy-old branch,
//      Interface.cpp:3135–3156).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { Control, ControlAction, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { EventType, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { registerScriptableWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { DragOp } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { dragItem, getDraggedItem, ItemDragOp, releaseDraggedItem } from "../src/core/Interface.js";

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

/** A 100×40 window whose manager only carries the services a press can reach. */
function makeWindow(services = {}, focusWindow = null) {
	return new Window(new Region(0, 0, 100, 40), { services, focusWindow });
}

/** Press at `[x, y]` with `button` through the whole Window::DispatchEvent path. */
function press(win, [x, y], button) {
	return win.dispatchEvent({ type: EventType.MouseDown, pos: new Point(x, y), button });
}

test("A right-press on empty window space resets the action bar and tracks the window (Window.cpp:579–592, 388–401)", () => {
	let resets = 0;
	const raised = [];
	const win = makeWindow({ resetActionBar: () => resets++ }, (w) => raised.push(w));

	// The action button on empty space: no reset, but the window raises itself and
	// becomes the tracking view (Window.cpp:391–397 with target = this, 585–586).
	assert.equal(press(win, [95, 35], GEM_MB.ACTION), true);
	assert.equal(resets, 0, "only GEM_MB_MENU resets");
	assert.equal(win.trackingView, win, "a target-less press retargets to the window");
	assert.equal(win.focusedView(), win, "TrySetFocus(target) with target = this");
	assert.deepEqual(raised, [win], "only GEM_MB_ACTION raises the window (Window.cpp:391–393)");

	// Releasing outside every control dispatches nothing and drops the tracking
	// (Window.cpp:410–412: the tracked view is not the target and does not track a
	// press, so the release reaches nobody).
	assert.equal(
		win.dispatchEvent({
			type: EventType.MouseUp,
			pos: new Point(95, 35),
			button: GEM_MB.ACTION,
			buttonStates: 0,
		}),
		true,
	);
	assert.equal(win.trackingView, null);

	// The right button on the very same empty spot: reset, then the same bookkeeping.
	assert.equal(press(win, [95, 35], GEM_MB.MENU), true);
	assert.equal(resets, 1, "Interface::ResetActionBar ran for the press on window chrome");
	assert.equal(win.trackingView, win);

	// With no service installed the press still behaves (a host with no action bar).
	const bare = makeWindow({});
	assert.equal(press(bare, [95, 35], GEM_MB.MENU), true);
	assert.equal(bare.trackingView, bare);
});

test("A right-press on a disabled control resets the action bar and is absorbed (Window.cpp:588–591)", () => {
	let resets = 0;
	const seen = [];
	const win = makeWindow({ resetActionBar: () => resets++ });
	const dead = new Button(new Region(10, 10, 20, 20));
	dead.onMouseDown = () => seen.push("down");
	dead.setDisabled(true);
	win.addSubview(dead);

	// The disabled target swallows the press before DispatchMouseDown, so neither the
	// control nor the tracking/focus bookkeeping sees it — but the reset already ran.
	assert.equal(press(win, [15, 15], GEM_MB.MENU), true);
	assert.equal(resets, 1, "the reset runs for the absorbed press too");
	assert.deepEqual(seen, [], "a disabled target never receives the press");
	assert.equal(win.trackingView, null, "DispatchMouseDown was never reached");
	assert.equal(win.focusedView(), null);

	// The action button on the same disabled control: absorbed, no reset.
	assert.equal(press(win, [15, 15], GEM_MB.ACTION), true);
	assert.equal(resets, 1, "only GEM_MB_MENU resets");
	assert.equal(win.trackingView, null);

	// A live control is neither absorbed nor a reset (Window.cpp:587 → break).
	const live = new Button(new Region(50, 10, 20, 20));
	live.onMouseDown = () => seen.push("live");
	win.addSubview(live);
	assert.equal(press(win, [55, 15], GEM_MB.MENU), true);
	assert.equal(resets, 1, "a right-press on a live control is a normal press");
	assert.deepEqual(seen, ["live"]);
	assert.equal(win.trackingView, live);
});

/** A gameData stand-in answering exactly the ITM/icon lookups ItemDragOp makes. */
function fakeGameData({ icon = "IICON01", itm = true } = {}) {
	const calls = [];
	return {
		calls,
		getItem(resref) {
			calls.push(["getItem", resref]);
			return itm ? { ItemIcon: icon } : null;
		},
		getAnySprite(resref, times, frame) {
			calls.push(["any", resref, frame]);
			return null; // force the documented frame-0 fallback
		},
		getBAMSprite(resref, times, frame) {
			calls.push(["bam", resref, frame]);
			return { name: `pic:${resref}:${frame}` };
		},
		freeItem() {}, // Interface.cpp:190 — a drag start releases its ITM reference
	};
}

test('The dragged item is a DragOp over the shared dummy control bound to "itembutton" (Interface.h:252–266, Interface.cpp:175–196)', () => {
	const gd = fakeGameData();
	const item = { ItemResRef: "MISC01" };
	dragItem(item, gd);
	const op = getDraggedItem(gd);
	// The drag picture: GetAnySprite(frame 1) of the icon, else the BAM fallback
	// (Interface.cpp:184–189) — and nothing beyond those two lookups.
	const lookups = [...gd.calls];

	// ItemDragOp : Control::ControlDragOp : DragOp — the JS port derives it straight
	// from DragOp (see the class comment); the drag protocol it must satisfy is the
	// base's, and the operation owns the CREItem (`class CREItem`, Inventory.h:144).
	assert.ok(op instanceof ItemDragOp);
	assert.ok(op instanceof DragOp, "the interface drag is a DragOp");
	assert.equal(op.item, item);
	assert.equal(op.destination(), null, "an interface drag never lands on a control");

	// `ControlDragOp(&dragDummy)`: the source is the one static dummy control, and a
	// second drag shares exactly that instance.
	const source = op.source();
	assert.ok(source instanceof Control, "the dummy is a plain Control");
	assert.equal(source.frame.w, 0);
	assert.equal(new ItemDragOp({ ItemResRef: "MISC02" }, gd).source(), source);

	// BindDictVariable("itembutton", INVALID_VALUE), last in the constructor
	// (Interface.cpp:195–196): the dummy's only GUI variable.
	assert.equal(source.dictVariable(), "itembutton");
	assert.equal(source.isDictBound(), true);
	assert.equal(source.value, INVALID_VALUE, "the dummy carries the invalid value, not an item");

	// The drag picture: GetAnySprite(frame 1) of the icon, else the BAM fallback.
	assert.deepEqual(op.cursor, { name: "pic:IICON01:0" });
	assert.deepEqual(lookups, [
		["getItem", "MISC01"],
		["any", "IICON01", 1],
		["bam", "IICON01", 0],
	]);
});

test("A missing ITM is logged and leaves the drag pictureless (Interface.cpp:182–189, rule 12)", () => {
	const gd = fakeGameData({ itm: false });
	const sink = [];
	const op = withLogCapture(() => new ItemDragOp({ ItemResRef: "XXXXXX" }, gd), sink);
	assert.equal(sink.length, 1);
	assert.equal(sink[0][0], "Core");
	assert.match(sink[0][1], /XXXXXX.*no ITM/);
	assert.equal(op.cursor, null, "upstream moves a null picture through too");
	// No icon means no sprite lookups at all.
	assert.deepEqual(gd.calls, [["getItem", "XXXXXX"]]);
});

test("Clearing the dragged item runs ~ItemDragOp on every path (Interface.cpp:199–204, 3135–3156)", () => {
	// WIN_INV as GUIScriptInterface::GetWindow(0, "WIN_INV") would resolve it
	// (GUIScriptInterface.cpp:39–43): ~ItemDragOp looks the inventory window up and
	// focuses it, so losing the drag never leaves the focus on a closed pane.
	const refocused = [];
	const inv = new Window(new Region(0, 0, 10, 10), { focusWindow: (w) => refocused.push(w) });
	registerScriptableWindow(inv, "WIN_INV", 0);

	const gd = fakeGameData();
	dragItem({ ItemResRef: "MISC11" }, gd);
	const op = getDraggedItem(gd);
	assert.deepEqual(refocused, [], "the destructor runs only when the operation is cleared");

	// ~DragOp's tail: the source view is told the drag is over (View.cpp:20–28).
	const completed = [];
	const dummy = op.source();
	const saved = dummy.completeDragOperation;
	dummy.completeDragOperation = (dop) => completed.push(dop === op);
	try {
		releaseDraggedItem(gd);
	} finally {
		dummy.completeDragOperation = saved;
	}
	assert.deepEqual(completed, [true], "the source view saw completeDragOperation");
	assert.deepEqual(refocused, [inv], "~ItemDragOp refocused WIN_INV");
	assert.equal(getDraggedItem(gd), null, "the unique_ptr slot is empty");

	// DragItem's destroy-old branch clears the incumbent the same way — including the
	// WARNING that the release was forgotten (Interface.cpp:3145–3148).
	dragItem({ ItemResRef: "MISC12" }, gd);
	const sink = [];
	withLogCapture(() => dragItem({ ItemResRef: "MISC13" }, gd), sink);
	assert.match(
		sink.find(([, m]) => /Forgot to call ReleaseDraggedItem/.test(m))?.[1] ?? "",
		/MISC12/,
	);
	assert.deepEqual(refocused, [inv, inv], "the destroyed operation refocused WIN_INV too");
	assert.equal(getDraggedItem(gd).item.ItemResRef, "MISC13");
});

test("An interface drag fires no DragDropSource/DragDropDest action (Control.h:97–115)", () => {
	// ~ControlDragOp sends those two actions only for a successful drag (`if (dst)`),
	// and an interface drag has no destination: the dummy never sees either handler.
	const gd = fakeGameData();
	dragItem({ ItemResRef: "MISC21" }, gd);
	const op = getDraggedItem(gd);
	const dummy = op.source();
	let fired = 0;
	dummy.setAction(ControlAction.DragDropSource, () => fired++);
	dummy.setAction(ControlAction.DragDropDest, () => fired++);
	assert.equal(dummy.supportsAction(ControlAction.DragDropSource), true);
	releaseDraggedItem(gd);
	assert.equal(fired, 0, "the drop protocol needs a destination the interface drag has none of");
	dummy.setAction(ControlAction.DragDropSource, null);
	dummy.setAction(ControlAction.DragDropDest, null);

	// Real controls never accept an item drag either: "itembutton" exists on the dummy
	// alone (Control.cpp:251–261 matches on the bound GUI variable).
	const real = new Control(new Region(0, 0, 10, 10));
	real.varName = "INV01";
	assert.equal(real.acceptsDragOperation(new ItemDragOp({ ItemResRef: "MISC22" }, gd)), false);
});
