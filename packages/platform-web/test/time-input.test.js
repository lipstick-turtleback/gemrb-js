// SPDX-License-Identifier: GPL-2.0-or-later
// Browser TimeService with an injectable clock, and the DOM key translation the host's
// own (non-game) screens use — no real DOM needed.

import assert from "node:assert/strict";
import test from "node:test";
import { EventType, GEM_KEY, GEM_MOD, gemFunctionX } from "@grb/engine";
import { keyEventFromDom } from "../src/input.js";
import { createTimeService } from "../src/time.js";

test("TimeService: now/schedule/cancel delegate to the injected clock", () => {
	let t = 100;
	const scheduled = [];
	const svc = createTimeService({
		now: () => t,
		setTimeout: (cb, ms) => {
			scheduled.push({ cb, ms });
			return scheduled.length;
		},
		clearTimeout: (id) => {
			scheduled[id - 1] = null;
		},
	});
	assert.equal(svc.now(), 100);
	t = 250;
	assert.equal(svc.now(), 250);
	const id = svc.schedule(() => {}, 16);
	assert.equal(scheduled[0].ms, 16);
	svc.cancel(id);
	assert.equal(scheduled[0], null);
});

test("DOM keys map to shared GemRB keycodes and modifier bits", () => {
	assert.deepEqual(
		keyEventFromDom({ type: "keydown", key: "ArrowDown", shiftKey: true, altKey: true }),
		{
			type: EventType.KeyDown,
			keycode: GEM_KEY.DOWN,
			character: "",
			mod: GEM_MOD.SHIFT | GEM_MOD.ALT,
			isScreen: false,
		},
	);
	assert.deepEqual(keyEventFromDom({ type: "keyup", key: "R", ctrlKey: true }), {
		type: EventType.KeyUp,
		keycode: 114,
		character: 114, // charcode, like SDL's scancode-derived character (SDLVideo.cpp:217)
		mod: GEM_MOD.CTRL,
		isScreen: false,
	});
	// the keycode comes from the layout key (event.code), not the shifted event.key:
	// shift+Digit1 still reports keycode '1' (0x31); the character is the scancode's
	// key put through toupper (EventMgr.cpp:437–444), so '1' stays '1'
	assert.deepEqual(keyEventFromDom({ type: "keydown", key: "!", code: "Digit1", shiftKey: true }), {
		type: EventType.KeyDown,
		keycode: 0x31,
		character: 0x31,
		mod: GEM_MOD.SHIFT,
		isScreen: false,
	});
	assert.equal(keyEventFromDom({ type: "keydown", key: "Enter" }).keycode, GEM_KEY.RETURN);
	assert.equal(keyEventFromDom({ type: "keydown", key: "Escape" }).keycode, GEM_KEY.ESCAPE);
	// SDLVideo.cpp:57–110 TranslateKeycode — the message-pane PGUP/PGDOWN
	// hotkeys and the rest of the special-key table.
	assert.equal(keyEventFromDom({ type: "keydown", key: "PageUp" }).keycode, GEM_KEY.PGUP);
	assert.equal(keyEventFromDom({ type: "keydown", key: "PageDown" }).keycode, GEM_KEY.PGDOWN);
	assert.equal(keyEventFromDom({ type: "keydown", key: "Home" }).keycode, GEM_KEY.HOME);
	assert.equal(keyEventFromDom({ type: "keydown", key: "End" }).keycode, GEM_KEY.END);
	assert.equal(keyEventFromDom({ type: "keydown", key: "Delete" }).keycode, GEM_KEY.DELETE);
	assert.equal(keyEventFromDom({ type: "keydown", key: "Backspace" }).keycode, GEM_KEY.BACKSPACE);
	assert.equal(keyEventFromDom({ type: "keydown", key: "ScrollLock" }).keycode, GEM_KEY.GRAB);
	assert.equal(keyEventFromDom({ type: "keydown", key: "F1" }).keycode, gemFunctionX(1));
	assert.equal(keyEventFromDom({ type: "keydown", key: "F12" }).keycode, gemFunctionX(12));
	assert.equal(keyEventFromDom({ type: "keydown", key: "F13" }), null);
});
