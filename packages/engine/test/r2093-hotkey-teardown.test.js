// r2093 — the destructor pass (found-issues KEYS-FOCUS-2): C++ deletes a window and every
// control's destructor runs; `~Button` (Button.cpp:28–37) unregisters a **global** hotkey from
// the process-wide `EventMgr` table, and `~View` (View.cpp:35–47) deletes its subviews. The port
// had no `dispose()` on either, so every window ever opened kept one `EventMgr.hotKeys` closure
// retaining Button → Window → the whole control tree (40 windows → 40 callbacks, measured in
// round 6). This pins the law.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags } from "../src/core/GUI/Button.js";
import { EventMgr } from "../src/core/GUI/EventMgr.js";
import { Label } from "../src/core/GUI/Label.js";
import { WindowFlags } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";

/** Live callbacks in the process-wide table (`(mod<<16)|key → [callbacks]`). */
const callbacks = (events) =>
	[...events.hotKeys.values()].reduce((total, list) => total + list.length, 0);

function makeManager() {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	// the EventMgr installs its own keys (Ctrl-F fullscreen, the grab pseudo-key), so every
	// count below is measured against that baseline, never against an absolute zero.
	return { manager, events, base: callbacks(events) };
}

function makeWindow(manager, id) {
	const win = manager.createWindow(id, new Region(0, 0, 200, 200));
	win.setFlags(WindowFlags.DestroyOnClose, BitOp.OR);
	return win;
}

test("destroying a window unregisters its global hotkeys (~Button, Button.cpp:28–37)", () => {
	const { manager, events, base } = makeManager();
	assert.equal(callbacks(events), base, "the table starts at the EventMgr's own baseline");
	const windows = 12;
	const opened = [];
	for (let i = 0; i < windows; i++) {
		const win = makeWindow(manager, i + 1);
		const button = new Button(new Region(4, 4, 20, 20));
		win.addSubview(button);
		assert.equal(button.setHotKey(0x41 + i, 0, true), true, `global hotkey ${i} registered`);
		opened.push(win);
	}
	assert.equal(callbacks(events), base + windows, "each open window holds its own global callback");
	for (const win of opened) win.close();
	manager.destroyClosedWindows();
	assert.equal(callbacks(events), base, "destroying the windows takes every callback with them");
	assert.equal(manager.windows.length, 0, "and no window is left open");
});

test("the callback cascade runs through a nested control tree (~View, View.cpp:35–47)", () => {
	const { manager, events, base } = makeManager();
	const win = makeWindow(manager, 1);
	const panel = new Label(new Region(0, 0, 120, 120)); // a plain subview of the window
	win.addSubview(panel);
	const button = new Button(new Region(4, 4, 20, 20));
	panel.addSubview(button);
	assert.equal(button.setHotKey(0x42, 0, true), true);
	assert.equal(callbacks(events), base + 1);
	win.close();
	assert.equal(callbacks(events), base + 1, "closing only queues the window (:298)");
	manager.destroyClosedWindows();
	assert.equal(callbacks(events), base, "the button two levels down is disposed too");
	assert.equal(button.hotKey, null, "and the button forgets its binding (UnregisterHotKey)");
	assert.equal(button.pictureList.length, 0, "~Button clears the picture list as well");
});

test("a local hotkey never touches the EventMgr table and dies with its window", () => {
	const { manager, events, base } = makeManager();
	const win = makeWindow(manager, 1);
	const button = new Button(new Region(4, 4, 20, 20));
	win.addSubview(button);
	assert.equal(button.setHotKey(0x43, 0, false), true, "a local binding goes to the window map");
	assert.equal(callbacks(events), base, "the process-wide table is untouched");
	win.close();
	manager.destroyClosedWindows();
	assert.equal(button.hotKey, null, "the binding is released with the window");
	assert.equal(callbacks(events), base);
});

test("re-binding before destruction never leaves a second callback behind", () => {
	const { manager, events, base } = makeManager();
	const win = makeWindow(manager, 1);
	const button = new Button(new Region(4, 4, 20, 20));
	win.addSubview(button);
	assert.equal(button.setHotKey(0x44, 0, true), true);
	assert.equal(button.setHotKey(0x45, 0, true), true, "SetHotKey's preamble re-binds");
	assert.equal(callbacks(events), base + 1, "one callback per button, as upstream (:694–702)");
	win.close();
	manager.destroyClosedWindows();
	assert.equal(callbacks(events), base);
});

test("a kept window (DestroyOnClose cleared) hides and keeps its hotkey alive", () => {
	const { manager, events, base } = makeManager();
	const win = manager.createWindow(1, new Region(0, 0, 200, 200));
	// Window.cpp:23 — DestroyOnClose is the ctor default; a window that is meant to be shown
	// again later clears it, and then Close() only orders it back (Window.cpp:41–51).
	win.setFlags(WindowFlags.DestroyOnClose, BitOp.NAND);
	const button = new Button(new Region(4, 4, 20, 20));
	win.addSubview(button);
	assert.equal(button.setHotKey(0x46, 0, true), true);
	win.close(); // orderBack: the window is hidden, not destroyed
	manager.destroyClosedWindows();
	assert.equal(callbacks(events), base + 1, "a live window keeps its binding");
	assert.notEqual(button.hotKey, null, "and the button keeps its hotKey record");
	assert.equal(button.flags & ButtonFlags.PICTURE, 0);
});
