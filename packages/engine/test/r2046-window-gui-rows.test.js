// SPDX-License-Identifier: GPL-2.0-or-later
// r2046 — `core/GUI/Window.cpp`'s two flagged census rows, read against the oracle and pinned:
//   Window::TrySetFocus              Window.cpp:293–314 (SHALLOW; the port folds it into
//                                   `setFocused` + `#changeFocus`)
//   Window::RegisterHotKeyCallback   Window.cpp:629–644 (SHALLOW; upstream's erase-then-insert is
//                                   redundant against a std::map)
// Plus the file's 15 drifted cite ranges, re-derived from the oracle in the same read (GUI-5).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";

/** A window plus a plain view that records its focus transitions. */
function makeWindow() {
	const win = new Window(new Region(0, 0, 100, 60));
	const calls = [];
	const view = new View(new Region(0, 0, 10, 10));
	view.didFocus = () => calls.push("focus");
	view.didUnFocus = () => calls.push("unfocus");
	return { win, view, calls };
}

test("TrySetFocus returns the current focus when the target already has it (:295)", () => {
	const { win, view, calls } = makeWindow();
	win.setFocused(view);
	calls.length = 0;
	assert.equal(win.setFocused(view), view);
	assert.deepEqual(calls, [], "no transition callbacks for a no-op");
	assert.equal(win.focused, view);
});

test("a target that cannot lock focus leaves the old focus alone (:298–299)", () => {
	const { win, view } = makeWindow();
	const disabled = new View(new Region(0, 0, 10, 10));
	disabled.setFlags(ViewFlags.Disabled, BitOp.OR);
	assert.equal(disabled.canLockFocus(), false, "the View law the guard reads");
	win.setFocused(view);
	const calls = [];
	view.didUnFocus = () => calls.push("unfocus");
	assert.equal(win.setFocused(disabled), view, "the old focus is returned unchanged");
	assert.equal(win.focused, view);
	assert.deepEqual(calls, [], "the old focus was never told");
});

test("a focus that cannot unlock keeps the seat (:300–301)", () => {
	const { win } = makeWindow();
	const sticky = new View(new Region(0, 0, 10, 10));
	sticky.canUnlockFocus = () => false;
	const other = new View(new Region(0, 0, 10, 10));
	const calls = [];
	other.didFocus = () => calls.push("focus");
	win.setFocused(sticky);
	assert.equal(win.setFocused(other), sticky);
	assert.equal(win.focused, sticky);
	assert.deepEqual(calls, [], "the new view never gains focus");
});

test("the happy path unfocuses the old view and focuses the new one (:303–309)", () => {
	const { win, view, calls } = makeWindow();
	win.setFocused(view);
	calls.length = 0;
	const next = new View(new Region(0, 0, 10, 10));
	next.didFocus = () => calls.push("focus-next");
	assert.equal(win.setFocused(next), next);
	assert.equal(win.focused, next);
	assert.deepEqual(calls, ["unfocus", "focus-next"], "old first, then the new view");
});

test("clearing the focus unfocuses the old view and stores null (:302–311)", () => {
	const { win, view, calls } = makeWindow();
	win.setFocused(view);
	calls.length = 0;
	assert.equal(win.setFocused(null), null);
	assert.equal(win.focused, null);
	assert.deepEqual(calls, ["unfocus"]);
});

test("RegisterHotKeyCallback refuses keys below space and accepts space itself (:631–633)", () => {
	const win = new Window(new Region(0, 0, 100, 60));
	const cb = () => true;
	assert.equal(win.registerHotKeyCallback(cb, 0x1f), false, "below ' ' is refused");
	assert.equal(win.registerHotKeyCallback(cb, 0x20), true, "' ' itself is allowed");
	assert.equal(win.registerHotKeyCallback(cb, 0x41), true);
	assert.equal(win.hotKeys.has(0x41), true);
});

test("a second registration for the same key replaces the first (:635–642)", () => {
	const win = new Window(new Region(0, 0, 100, 60));
	const first = () => true;
	const second = () => true;
	win.registerHotKeyCallback(first, 0x41);
	win.registerHotKeyCallback(second, 0x41);
	assert.equal(win.hotKeys.size, 1, "a std::map entry, not a list");
	assert.equal(win.hotKeys.get(0x41), second);
});

test("DispatchKey hands the event to a window hotkey before anything else (:463–483)", () => {
	const win = new Window(new Region(0, 0, 100, 60));
	const seen = [];
	win.registerHotKeyCallback((event) => {
		seen.push(event.keycode);
		return true;
	}, 0x41);
	assert.equal(win.dispatchKey({ keycode: 0x41, type: 0 }), true);
	assert.deepEqual(seen, [0x41]);
});

test("UnRegisterHotKeyCallback removes only the callback that is registered (:646–654)", () => {
	const win = new Window(new Region(0, 0, 100, 60));
	const cb = () => true;
	const other = () => true;
	win.registerHotKeyCallback(cb, 0x41);
	assert.equal(
		win.unRegisterHotKeyCallback(other, 0x41),
		false,
		"a different callback matches nothing",
	);
	assert.equal(win.hotKeys.has(0x41), true);
	assert.equal(win.unRegisterHotKeyCallback(cb, 0x41), true);
	assert.equal(win.hotKeys.has(0x41), false);
});
