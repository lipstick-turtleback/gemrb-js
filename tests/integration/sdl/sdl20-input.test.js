// SDLVideoDriver::ProcessEvent (SDLVideo.cpp:149–258) + SDL20VideoDriver::ProcessEvent
// (SDL20Video.cpp:829–1018): SDL events queued on the @gemrb-js/sdl API become EventMgr
// events through PollEvents, exactly as libSDL2 input does upstream.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	EventType,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	gemFunctionX,
} from "@gemrb-js/engine/core/GUI/EventMgr.js";
import { ScreenFlags } from "@gemrb-js/engine/core/GUI/GameControl.js";
import { setMouseScrollSpeed, setUpdateScripts } from "@gemrb-js/engine/core/Interface.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { createSDL } from "@gemrb-js/sdl";

function driver({ screenFlags = 0, GUIEnhancements = 0 } = {}) {
	// a known refresh rate lets CreateSDLDisplay reach its SDL_StopTextInput (SDL20Video.cpp,
	// port :421): SDL_VideoInit starts text input, and a 0 Hz display returns before the stop
	const SDL = createSDL({ now: () => 0, log: () => {}, refreshRate: () => 60 });
	const video = new SDL20VideoDriver(SDL);
	video.init();
	video.createDisplay({ w: 64, h: 48 }, 32, false, "t", false);
	const seen = [];
	video.setEventMgr({ dispatchEvent: (e) => seen.push(e) });
	const flags = [];
	const gc = {
		getScreenFlags: () => screenFlags,
		inDialog: () => false,
		setFlags: (f, op) => flags.push([f, op]),
	};
	video.core = {
		config: { GUIEnhancements },
		getGameControl: () => gc,
		getMoviePlayer: () => null,
	};
	const key = (type, sym, scancode = 0) =>
		SDL.SDL_PushEvent({ type, key: { keysym: { sym, scancode } } });
	return { SDL, video, seen, key, flags };
}

test("TranslateKeycode: named keys, F-keys and plain ASCII", () => {
	const { SDL, video, seen, key } = driver();
	key(SDL.SDL_KEYDOWN, SDL.SDLK_ESCAPE);
	key(SDL.SDL_KEYDOWN, SDL.SDLK_UP);
	key(SDL.SDL_KEYDOWN, SDL.SDLK_F3);
	key(SDL.SDL_KEYUP, SDL.SDLK_KP_ENTER);
	key(SDL.SDL_KEYDOWN, 106 /* j */, SDL.SDL_SCANCODE.A + 9);
	video.pollEvents();
	assert.deepEqual(
		seen.map((e) => [e.type, e.keycode]),
		[
			[EventType.KeyDown, GEM_KEY.ESCAPE],
			[EventType.KeyDown, GEM_KEY.UP],
			[EventType.KeyDown, gemFunctionX(3)],
			[EventType.KeyUp, GEM_KEY.RETURN],
			[EventType.KeyDown, 106],
		],
	);
	assert.equal(seen[4].character, 106, "character comes from SDL_GetKeyFromScancode");
});

test("numpad digits only become digits while NumLock is held (SDLVideo.cpp:184–212)", () => {
	const { SDL, video, seen, key } = driver();
	key(SDL.SDL_KEYDOWN, SDL.SDLK_KP_8);
	video.pollEvents();
	// upstream reads SDL_GetModState() when the event is processed, not when queued
	SDL.setModState(SDL.KMOD_NUM);
	key(SDL.SDL_KEYDOWN, SDL.SDLK_KP_8);
	video.pollEvents();
	assert.equal(seen[0].keycode, GEM_KEY.UP, "without NumLock KP_8 is UP");
	assert.equal(seen[1].keycode, 56, "with NumLock KP_8 is '8'");
});

test("text input swallows plain printable key downs; SDL_TEXTINPUT carries the text", () => {
	const { SDL, video, seen, key } = driver();
	SDL.SDL_StartTextInput();
	key(SDL.SDL_KEYDOWN, 97, SDL.SDL_SCANCODE.A);
	SDL.SDL_PushEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "a" } });
	key(SDL.SDL_KEYDOWN, SDL.SDLK_BACKSPACE);
	video.pollEvents();
	assert.deepEqual(
		seen.map((e) => e.type),
		[EventType.TextInput, EventType.KeyDown],
	);
	assert.equal(seen[0].text, "a");
	assert.equal(seen[1].keycode, GEM_KEY.BACKSPACE);
});

test("mouse buttons map through SDL_BUTTON; modifiers through GetModState", () => {
	const { SDL, video, seen } = driver();
	SDL.setModState(SDL.KMOD_LSHIFT | SDL.KMOD_RCTRL);
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION, motion: { which: 0, x: 10, y: 20 } });
	SDL.SDL_PushEvent({
		type: SDL.SDL_MOUSEBUTTONDOWN,
		button: { which: 0, button: SDL.SDL_BUTTON_RIGHT, x: 10, y: 20 },
	});
	SDL.SDL_PushEvent({
		type: SDL.SDL_MOUSEBUTTONUP,
		button: { which: 0, button: SDL.SDL_BUTTON_MIDDLE, x: 11, y: 21 },
	});
	SDL.SDL_PushEvent({
		type: SDL.SDL_MOUSEBUTTONDOWN,
		button: { which: SDL.SDL_TOUCH_MOUSEID, button: 1, x: 0, y: 0 },
	});
	video.pollEvents();
	assert.deepEqual(
		seen.map((e) => [e.type, e.button ?? 0, e.pos.x, e.pos.y, e.mod]),
		[
			[EventType.MouseMove, 0, 10, 20, GEM_MOD.SHIFT | GEM_MOD.CTRL],
			[EventType.MouseDown, GEM_MB.MENU, 10, 20, GEM_MOD.SHIFT | GEM_MOD.CTRL],
			[EventType.MouseUp, GEM_MB.MIDDLE, 11, 21, GEM_MOD.SHIFT | GEM_MOD.CTRL],
		],
		"touch-generated mouse events are dropped",
	);
});

test("wheel clicks scale by the scroll speed; SHIFT swaps the axes (:903–925)", () => {
	setMouseScrollSpeed(5); // GetMouseScrollSpeed = 10
	const { SDL, video, seen } = driver();
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEWHEEL, wheel: { which: 0, x: 0, y: 1 } });
	video.pollEvents();
	SDL.setModState(SDL.KMOD_LSHIFT);
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEWHEEL, wheel: { which: 0, x: 0, y: -1 } });
	video.pollEvents();
	assert.deepEqual(
		seen.map((e) => [e.type, e.deltaX, e.deltaY]),
		[
			[EventType.MouseScroll, 0, 10],
			[EventType.MouseScroll, -10, 0],
		],
	);
});

test("cutscenes eat everything but mouse motion and modified keys (BlocksEvents)", () => {
	const { SDL, video, seen, key } = driver({ screenFlags: 1 << ScreenFlags.Cutscene });
	setUpdateScripts(true); // not frozen: a paused cutscene lets events through (:144–146)
	key(SDL.SDL_KEYDOWN, SDL.SDLK_ESCAPE);
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEBUTTONDOWN, button: { which: 0, button: 1, x: 1, y: 1 } });
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION, motion: { which: 0, x: 3, y: 4 } });
	video.pollEvents();
	assert.deepEqual(
		seen.map((e) => e.type),
		[EventType.MouseMove],
	);
	// CUTSKIP-1: a breakable scene lets Escape through, and nothing else
	video.core.getGameControl().cutSceneBreakable = true;
	key(SDL.SDL_KEYDOWN, SDL.SDLK_a);
	key(SDL.SDL_KEYDOWN, SDL.SDLK_ESCAPE);
	video.pollEvents();
	assert.deepEqual(
		seen.slice(1).map((e) => e.keycode),
		[GEM_KEY.ESCAPE],
	);
	video.core.getGameControl().cutSceneBreakable = false;
	setUpdateScripts(false);
	key(SDL.SDL_KEYDOWN, SDL.SDLK_ESCAPE);
	video.pollEvents();
	assert.equal(seen.at(-1).keycode, GEM_KEY.ESCAPE, "frozen (paused) cutscenes pass keys");
});

test("window leave/enter toggle GameControl only with GUIEnhancements bit 8", () => {
	const off = driver();
	off.SDL.SDL_PushEvent({
		type: off.SDL.SDL_WINDOWEVENT,
		window: { event: off.SDL.SDL_WINDOWEVENT_LEAVE },
	});
	off.video.pollEvents();
	assert.equal(off.flags.length, 0);
	const on = driver({ GUIEnhancements: 8 });
	on.SDL.SDL_PushEvent({
		type: on.SDL.SDL_WINDOWEVENT,
		window: { event: on.SDL.SDL_WINDOWEVENT_LEAVE },
	});
	on.SDL.SDL_PushEvent({
		type: on.SDL.SDL_WINDOWEVENT,
		window: { event: on.SDL.SDL_WINDOWEVENT_ENTER },
	});
	on.video.pollEvents();
	assert.equal(on.flags.length, 2, "DisableGameControl(true) then (false)");
});

test("PollEvents without an EventMgr stops with GEM_ERROR (SDLVideo.cpp:146)", () => {
	const { SDL, video } = driver();
	video.setEventMgr(null);
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION, motion: { which: 0, x: 0, y: 0 } });
	assert.equal(video.pollEvents(), -1);
});

// INPT-2 — `KeyboardKey` is `unsigned short` (EventMgr.h:90), so the keycode and the
// restamped character are 16-bit before any consumer reads them. `SDLK_KP_5` is
// 0x4000005d, which truncates to 0x5d ('[' territory: printable) — the value the
// text-input swallow (SDLVideo.cpp:212–217) and the gui's hotkey table see upstream.
test("INPT-2: a scancode-masked key truncates to KeyboardKey before the text-input swallow (SDLVideo.cpp:212–217)", () => {
	const { SDL, video, seen, key } = driver();
	SDL.SDL_StartTextInput();
	key(SDL.SDL_KEYDOWN, SDL.SDLK_KP_5, 93); // SDL_SCANCODE_KP_5
	SDL.SDL_PushEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "5" } });
	video.pollEvents();
	assert.deepEqual(
		seen.map((e) => e.type),
		[EventType.TextInput],
		"the printable key down is swallowed, exactly like a real ']'",
	);
	SDL.SDL_StopTextInput();
});

test("INPT-2: the restamped character is 16-bit too (SDLVideo.cpp:217, EventMgr.h:118)", () => {
	const { SDL, video, seen, key } = driver();
	SDL.SDL_StartTextInput();
	SDL.setModState(SDL.KMOD_LSHIFT); // modstate != 0, so the swallow does not apply
	key(SDL.SDL_KEYDOWN, SDL.SDLK_KP_5, 93);
	video.pollEvents();
	assert.equal(seen.length, 1);
	assert.equal(seen[0].keycode, 0x5d, "the keycode is the truncated KeyboardKey");
	assert.equal(
		seen[0].character,
		0x5d,
		"SDL_GetKeyFromScancode returns 0x4000005d; C++ narrows it into the 16-bit field",
	);
	SDL.setModState(0);
	SDL.SDL_StopTextInput();
});
