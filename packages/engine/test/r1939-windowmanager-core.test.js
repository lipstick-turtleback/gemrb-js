// SPDX-License-Identifier: GPL-2.0-or-later
// r1939 — WindowManager's window-stack bookkeeping pinned (WindowManager.cpp,
// read at r1939):
//   - MarkAllDirty (:70–75): every open window is marked, nothing else happens.
//   - IsOpenWindow (:126–130): an identity test against the open list.
//   - ModalWindow (:132–136): only the *front* window can be modal; the port's
//     `fwin &&` guard is a marked addition (upstream dereferences front()).
//   - SetCursorFeedback (:154–158): std::swap semantics — return the old mode.
//   - MakeWindow (:244–251): flushes the closed queue, then appends at the back.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { WindowFlags } from "../src/core/GUI/Window.js";
import { CursorFeedback, WindowManager } from "../src/core/GUI/WindowManager.js";

const mk = () => new WindowManager();

test("r1939 MarkAllDirty marks every open window (WindowManager.cpp:70–75)", () => {
	const manager = mk();
	const a = manager.makeWindow(new Region(0, 0, 10, 10));
	const b = manager.makeWindow(new Region(0, 0, 10, 10));
	a.dirty = false;
	b.dirty = false;
	manager.markAllDirty();
	assert.equal(a.dirty, true);
	assert.equal(b.dirty, true);
});

test("r1939 IsOpenWindow is an identity test; a closed window leaves the open list at once (WindowManager.cpp:126–130)", () => {
	const manager = mk();
	const win = manager.makeWindow(new Region(0, 0, 10, 10));
	assert.equal(manager.isOpenWindow(win), true);
	assert.equal(manager.isOpenWindow(manager.makeWindow(new Region(0, 0, 10, 10))), true);
	manager.closeWindow(win);
	assert.equal(manager.isOpenWindow(win), false, "closing removes it from the open list");
	assert.deepEqual(
		manager.closedWindows.includes(win),
		true,
		"…but it waits in the closed queue until the next MakeWindow",
	);
	manager.makeWindow(new Region(0, 0, 10, 10)); // :246 flushes the queue
	assert.equal(manager.closedWindows.includes(win), false, "the queue was flushed");
});

test("closing a window abandons its drag instead of completing it (WindowManager.cpp:281–283)", () => {
	const manager = mk();
	const win = manager.makeWindow(new Region(0, 0, 10, 10));
	let completed = 0;
	win.trackingView = { onMouseCancel: () => {} };
	win.drag = { dispose: () => completed++ };
	manager.trackingWin = win;
	manager.closeWindow(win);
	assert.equal(manager.trackingWin, null, "the tracking window is forgotten");
	// upstream never dispatches a release at close time, so no CompleteDragOperation (:281–283)
	assert.equal(completed, 0, "a drag in flight is abandoned, not dropped");
	assert.notEqual(win.drag, null, "…and the DragOp is left to the window teardown");
});

test("r1939 ModalWindow: only the front window can be modal, and an empty stack is not a crash (WindowManager.cpp:132–136)", () => {
	const manager = mk();
	assert.equal(manager.modalWindow(), null, "port addition: empty stack returns null");

	// MakeWindow push_back's, and OrderFront inserts *before* windows.front()
	// (WindowManager.cpp:183–188, :214) — so windows[0] is the topmost window and
	// the window made later sits behind it.
	const front = manager.makeWindow(new Region(0, 0, 10, 10));
	const behind = manager.makeWindow(new Region(0, 0, 10, 10));
	behind.flags |= WindowFlags.Modal;
	assert.equal(manager.modalWindow(), null, "a modal window behind the front is not the modal one");
	front.flags |= WindowFlags.Modal;
	assert.equal(manager.modalWindow(), front);
});

test("r1939 SetCursorFeedback swaps and returns the previous mode (WindowManager.cpp:154–158)", () => {
	const manager = mk();
	const first = manager.setCursorFeedback(CursorFeedback.MOUSE_NO_TOOLTIPS);
	assert.equal(manager.cursorFeedback, CursorFeedback.MOUSE_NO_TOOLTIPS);
	const second = manager.setCursorFeedback(CursorFeedback.MOUSE_ALL);
	assert.equal(first, CursorFeedback.MOUSE_ALL, "first call returns the ctor default (MOUSE_ALL)");
	assert.equal(
		second,
		CursorFeedback.MOUSE_NO_TOOLTIPS,
		"the second call reports the mode it replaced",
	);
	assert.equal(manager.cursorFeedback, CursorFeedback.MOUSE_ALL);
});

test("r1939 MakeWindow appends at the back of the stack (WindowManager.cpp:244–251)", () => {
	const manager = mk();
	const first = manager.makeWindow(new Region(0, 0, 10, 10));
	const second = manager.makeWindow(new Region(0, 0, 10, 10));
	assert.equal(manager.windows.length, 2);
	assert.equal(manager.windows[0], first, "front stays first");
	assert.equal(manager.windows.at(-1), second, "new window goes to the back");
	assert.equal(second.manager, manager, "the window is bound to its manager");
});
