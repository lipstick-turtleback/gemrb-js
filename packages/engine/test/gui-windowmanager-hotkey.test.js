// WindowManager::HotKey (WindowManager.cpp:313–329), the Ctrl-F / grab hotkey
// registration (:49–51) and CloseAllWindows (:304–310).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { EventType, GEM_KEY, GEM_MOD } from "../src/core/GUI/EventMgr.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getDictionary } from "../src/core/Interface.js";

test("Ctrl-F toggles fullscreen and mirrors the dictionary (:317–321)", () => {
	const vars = getDictionary();
	const before = vars.get("Full Screen");
	const toggles = [];
	const wm = new WindowManager({ toggleFullscreenMode: () => toggles.push("fs") });
	assert.equal(
		wm.hotKey({ type: EventType.KeyDown, keycode: 0x66, repeats: 1, mod: GEM_MOD.CTRL }),
		true,
	);
	assert.deepEqual(toggles, ["fs"]);
	assert.equal(vars.get("Full Screen"), 1, "0→1 (:320)");
	assert.equal(
		wm.hotKey({ type: EventType.KeyDown, keycode: 0x66, repeats: 1, mod: GEM_MOD.CTRL }),
		true,
	);
	assert.equal(vars.get("Full Screen"), 0);
	if (before === undefined) vars.delete("Full Screen");
	else vars.set("Full Screen", before);

	// repeats (held key) never fire (:314)
	assert.equal(wm.hotKey({ type: EventType.KeyDown, keycode: 0x66, repeats: 2 }), false);
	// any other key is refused (:326)
	assert.equal(wm.hotKey({ type: EventType.KeyDown, keycode: 0x78, repeats: 1 }), false);
});

test("the grab pseudo-key toggles input grab (:322–324)", () => {
	const grabs = [];
	const wm = new WindowManager({ toggleGrabInput: () => grabs.push("grab") });
	assert.equal(wm.hotKey({ type: EventType.KeyDown, keycode: GEM_KEY.GRAB, repeats: 1 }), true);
	assert.deepEqual(grabs, ["grab"]);
});

test("hotkeys register on attach like the upstream ctor (:49–51)", () => {
	const reg = [];
	const wm = new WindowManager();
	wm.setEventMgr({ registerHotKeyCallback: (cb, key, mod) => reg.push([key, mod, cb]) });
	assert.deepEqual(
		reg.map(([key, mod]) => [key, mod]),
		[
			[0x66, GEM_MOD.CTRL],
			[GEM_KEY.GRAB, 0],
		],
	);
	// the callback routes to HotKey
	const grabs = [];
	wm.services.toggleGrabInput = () => grabs.push("g");
	reg[1][2]({ type: EventType.KeyDown, keycode: GEM_KEY.GRAB, repeats: 1 });
	assert.deepEqual(grabs, ["g"]);
});

test("CloseAllWindows forces every window to destroy (:304–310)", () => {
	const wm = new WindowManager();
	const w1 = new Window(new Region(0, 0, 10, 10), wm);
	const w2 = new Window(new Region(0, 0, 10, 10), wm);
	wm.windows.push(w1, w2);
	wm.closeAllWindows();
	assert.equal(wm.windows.length, 0, ":309 windows empty");
	assert.ok(wm.closedWindows.length >= 2, "destroyed windows queued for DestroyClosedWindows");
	wm.destroyClosedWindows();
	assert.equal(wm.closedWindows.length, 0);
	assert.equal(w1.manager, null);
});
