// r1345 — rule-12 pins for the SDL shim's failure paths: every failure return in
// SDL_surface.js / SDL_pixels.js must set the SDL error string (SDL_GetError) AND
// reach the injectable log hook (setErrorLogHook, wired to opts.log in createSDL),
// matching SDL2, which sets an error on invalid params.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";
import {
	SDL_ConvertPixels,
	SDL_PIXELFORMAT_INDEX8,
	SDL_PIXELFORMAT_RGB888,
} from "../src/SDL_pixels.js";
import {
	SDL_BlitSurface,
	SDL_ConvertSurfaceFormat,
	SDL_CreateRGBSurfaceFrom,
	SDL_CreateRGBSurfaceWithFormat,
	SDL_FillRect,
	SDL_GetColorKey,
	SDL_SetColorKey,
	SDL_SetPaletteColors,
} from "../src/SDL_surface.js";

function setup() {
	const logged = [];
	const SDL = createSDL({ log: (m) => logged.push(m), now: () => 0 });
	return { SDL, logged };
}

test("r1345: surface creation rejects an unknown format with a logged error", () => {
	const { SDL, logged } = setup();
	SDL.SDL_ClearError();
	assert.equal(SDL.SDL_CreateRGBSurfaceWithFormat(0, 4, 4, 0, SDL.SDL_PIXELFORMAT_UNKNOWN), null);
	assert.match(SDL.SDL_GetError(), /unknown pixel format/);
	assert.ok(
		logged.some((m) => /unknown pixel format/.test(m)),
		"log hook fired",
	);

	SDL.SDL_ClearError();
	// depth 0 maps to SDL_PIXELFORMAT_UNKNOWN
	assert.equal(SDL.SDL_CreateRGBSurfaceFrom(new Uint8Array(16), 4, 4, 0, 4, 0, 0, 0, 0), null);
	assert.match(SDL.SDL_GetError(), /unknown pixel format/);
	assert.ok(logged.length >= 2, "second failure also logged");
});

test("r1345: color-key / palette / fill / blit NULL-arg failures are logged", () => {
	const { SDL, logged } = setup();
	const before = logged.length;

	SDL.SDL_ClearError();
	assert.equal(SDL_SetColorKey(null, 1, 0), -1);
	assert.match(SDL.SDL_GetError(), /SDL_SetColorKey/);

	assert.deepEqual(SDL_GetColorKey(null), { ret: -1, key: 0 });
	assert.match(SDL.SDL_GetError(), /SDL_GetColorKey/);

	const s = SDL.SDL_CreateRGBSurface(0, 4, 4, 32, 0, 0, 0, 0);
	SDL.SDL_ClearError();
	const loggedBeforeGet = logged.length;
	assert.deepEqual(SDL_GetColorKey(s), { ret: -1, key: 0 }); // no key set
	assert.match(SDL.SDL_GetError(), /no color key/); // error string still set (SDL semantics)
	assert.equal(
		logged.length,
		loggedBeforeGet,
		"routine no-colorkey query is not log-hooked (SDLPixelIterator.h:30 ignores it; would spam per blit)",
	);

	assert.equal(SDL_SetPaletteColors(null, [], 0, 0), -1);
	assert.match(SDL.SDL_GetError(), /SDL_SetPaletteColors/);

	const pal = s.format.palette;
	if (pal) {
		SDL.SDL_ClearError();
		assert.equal(SDL_SetPaletteColors(pal, new Array(300).fill({}), 0, 300), -1);
		assert.match(SDL.SDL_GetError(), /out of palette range/);
	}

	assert.equal(SDL_FillRect(null, null, 0), -1);
	assert.match(SDL.SDL_GetError(), /SDL_FillRect/);

	assert.equal(SDL_BlitSurface(null, null, null, null), -1);
	assert.match(SDL.SDL_GetError(), /SDL_BlitSurface/);

	assert.equal(SDL_ConvertSurfaceFormat(null, SDL_PIXELFORMAT_RGB888, 0), null);
	assert.match(SDL.SDL_GetError(), /SDL_ConvertSurfaceFormat/);

	assert.ok(logged.length > before, "every failure above reached the log hook");
});

test("r1345: SDL_ConvertPixels refuses unsupported pairs with a logged error", () => {
	const { SDL, logged } = setup();
	SDL.SDL_ClearError();
	const src = new Uint8Array(16);
	const dst = new Uint8Array(16);
	// INDEX8 has no MASKS entry → unsupported pair
	assert.equal(
		SDL_ConvertPixels(4, 4, SDL_PIXELFORMAT_INDEX8, src, 4, SDL_PIXELFORMAT_RGB888, dst, 16),
		-1,
	);
	assert.match(SDL.SDL_GetError(), /SDL_ConvertPixels/);
	assert.ok(logged.some((m) => /SDL_ConvertPixels/.test(m)));
});

test("SDL_CaptureMouse: unsupported without a host hook, refusal sets the error, success is 0", () => {
	const logs = [];
	let sdl = createSDL({ log: (m) => logs.push(m) });
	assert.equal(sdl.SDL_CaptureMouse(1), -1);
	assert.match(sdl.SDL_GetError(), /SDL_CaptureMouse is not supported/);
	const seen = [];
	sdl = createSDL({
		log: (m) => logs.push(m),
		captureMouse: (on) => {
			seen.push(on);
			return on;
		},
	});
	assert.equal(sdl.SDL_CaptureMouse(1), 0);
	assert.equal(sdl.SDL_CaptureMouse(0), -1);
	assert.match(sdl.SDL_GetError(), /refused the mouse capture/);
	assert.deepEqual(seen, [true, false]);
	assert.ok(logs.some((m) => /refused the mouse capture/.test(m)));
});

test("SDL_ShowCursor: QUERY reports, toggles return the new state, the host sees changes only", () => {
	const seen = [];
	const sdl = createSDL({ showCursor: (on) => seen.push(on) });
	assert.equal(sdl.SDL_ShowCursor(sdl.SDL_QUERY), sdl.SDL_ENABLE);
	assert.equal(sdl.SDL_ShowCursor(sdl.SDL_DISABLE), sdl.SDL_DISABLE);
	assert.equal(sdl.SDL_ShowCursor(sdl.SDL_DISABLE), sdl.SDL_DISABLE);
	assert.equal(sdl.SDL_ShowCursor(sdl.SDL_ENABLE), sdl.SDL_ENABLE);
	assert.deepEqual(seen, [false, true]);
});

test("SDL_SetWindowTitle reaches the host; clipboard mirror and SDL_SetClipboardText", () => {
	const titles = [];
	const sdl = createSDL({ setWindowTitle: (t) => titles.push(t) });
	sdl.SDL_InitSubSystem(sdl.SDL_INIT_VIDEO);
	const win = sdl.SDL_CreateWindow("a", 0, 0, 4, 4, 0);
	sdl.SDL_SetWindowTitle(win, "GemRB");
	assert.deepEqual(titles, ["a", "GemRB"], "SDL_CreateWindow applies its title too");
	assert.equal(sdl.SDL_HasClipboardText(), 0);
	sdl.setClipboardMirror("abc");
	assert.equal(sdl.SDL_HasClipboardText(), 1);
	assert.equal(sdl.SDL_GetClipboardText(), "abc");
	assert.equal(sdl.SDL_SetClipboardText(null), 0);
	assert.equal(sdl.SDL_HasClipboardText(), 0);
});

test("SDL_SetHint(name, null) leaves the hint unset", () => {
	const sdl = createSDL({});
	sdl.SDL_SetHint(sdl.SDL_HINT_RENDER_SCALE_QUALITY, "1");
	assert.equal(sdl.SDL_GetHint(sdl.SDL_HINT_RENDER_SCALE_QUALITY), "1");
	sdl.SDL_SetHint(sdl.SDL_HINT_RENDER_SCALE_QUALITY, undefined);
	assert.equal(sdl.SDL_GetHint(sdl.SDL_HINT_RENDER_SCALE_QUALITY), null);
});
