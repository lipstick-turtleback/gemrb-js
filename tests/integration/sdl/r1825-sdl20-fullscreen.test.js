// r1825 — the SDL2 soft-fullscreen law (plan §6 row 4): CalculateCustomFullscreen and the
// SetFullscreenMode branch it feeds (SDL20Video.cpp:259–277, 1078–1104).
//
// The KMSDRM probe that calls it is unreachable through the SDL proxy (SDL_GetWindowWMInfo
// never reports KMSDRM), but the arithmetic is upstream's and the branch is real, so both are
// pinned here over the software SDL rather than left as an unexercised port.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BufferFormat } from "@gemrb-js/engine/core/Video/Video.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { Region, Size } from "@gemrb-js/formats/core/Region.js";
import { createSDL } from "@gemrb-js/sdl";

/** A driver at the given screen size, over the headless software SDL. `setFullscreen` is the
 * host capability hook the proxy needs: without it SDL_SetWindowFullscreen is SDL_Unsupported
 * (packages/sdl/src/index.js:348–354), which the driver reports as `false`. */
function driver(w, h, { setFullscreen = () => true } = {}) {
	const SDL = createSDL({ now: () => 0, log: () => {}, setFullscreen });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w, h }, 32, false, "test", false), 0);
	video.createBuffer(new Region(0, 0, w, h), BufferFormat.DISPLAY);
	return { SDL, video };
}

test("CalculateCustomFullscreen keeps the screen height and matches the display aspect (SDL20Video.cpp:259–277)", () => {
	const { video } = driver(1024, 768);
	assert.equal(video.customFullscreenSize.isInvalid(), true, "invalid until computed");
	// 1920x1080 with a 1024x768 screen -> 1920*768/1080 = 1365.33 -> 1365 -> odd -> 1366
	video.calculateCustomFullscreen({ w: 1920, h: 1080 });
	assert.equal(video.customFullscreenSize.w, 1366);
	assert.equal(video.customFullscreenSize.h, 768);
	// 1280x1024 -> 1280*768/1024 = 960 exactly (even, no bump)
	const second = driver(1024, 768).video;
	second.calculateCustomFullscreen({ w: 1280, h: 1024 });
	assert.equal(second.customFullscreenSize.w, 960);
});

test("CalculateCustomFullscreen refuses a display smaller than the screen (SDL20Video.cpp:262–266)", () => {
	const { video } = driver(1024, 768);
	video.calculateCustomFullscreen({ w: 800, h: 600 });
	assert.equal(video.customFullscreenSize.isInvalid(), true, "smaller in both axes: untouched");
	video.calculateCustomFullscreen({ w: 1024, h: 767 });
	assert.equal(video.customFullscreenSize.isInvalid(), true, "smaller height: untouched");
	// equal to the screen is accepted (the check is >=), and yields the screen itself
	video.calculateCustomFullscreen({ w: 1024, h: 768 });
	assert.equal(video.customFullscreenSize.w, 1024);
	assert.equal(video.customFullscreenSize.h, 768);
});

test("CalculateCustomFullscreen needs a non-zero height ratio on both sides (SDL20Video.cpp:268–272)", () => {
	// a display taller than the screen keeps `mode.h / screen.h` >= 1, but the guard is on
	// w/h being a positive integer division in both cases
	const { video } = driver(1000, 2000);
	video.calculateCustomFullscreen({ w: 500, h: 3000 });
	assert.equal(video.customFullscreenSize.isInvalid(), true, "screen taller than wide: ratio 0");
});

test("SetFullscreenMode uses the custom size once computed, and the screen size on exit (SDL20Video.cpp:1078–1104)", () => {
	const { SDL, video } = driver(1024, 768);
	const sizes = [];
	const originalSet = SDL.SDL_SetWindowSize;
	SDL.SDL_SetWindowSize = (win, w, h) => {
		sizes.push([w, h]);
		return originalSet(win, w, h);
	};
	// without a custom size: desktop fullscreen, no window resize
	assert.equal(video.setFullscreenMode(true), true);
	assert.equal(video.fullscreen, true);
	assert.deepEqual(sizes, [], "the desktop-fullscreen branch never resizes the window");
	assert.equal(video.setFullscreenMode(false), true);
	assert.deepEqual(sizes, []);
	// with a custom size: leave fullscreen, then size the window to it
	video.customFullscreenSize = new Size(1366, 768);
	assert.equal(video.setFullscreenMode(true), true);
	assert.deepEqual(sizes, [[1366, 768]]);
	assert.equal(video.fullscreen, true);
	assert.equal(video.setFullscreenMode(false), true);
	assert.deepEqual(
		sizes,
		[
			[1366, 768],
			[1024, 768],
		],
		"exiting restores the screen size",
	);
	assert.equal(video.fullscreen, false);
});

test("SetFullscreenMode reports false when the host cannot change fullscreen (SDL20Video.cpp:1078–1104)", () => {
	// no setFullscreen capability: the proxy answers SDL_Unsupported, so the driver's GEM_OK
	// test fails and the state must not flip
	const { video } = driver(1024, 768, { setFullscreen: () => false });
	assert.equal(video.setFullscreenMode(true), false);
	assert.equal(video.fullscreen, false);
	// the custom-size branch does not ask the host, so it still succeeds
	video.customFullscreenSize = new Size(1366, 768);
	assert.equal(video.setFullscreenMode(true), true);
	assert.equal(video.fullscreen, true);
});

test("CreateSDLDisplay runs the KMSDRM probe when the host reports that backend (SDL20Video.cpp:150–166)", () => {
	// A host that reports KMSDRM makes the probe reachable: SDL_GetWindowWMInfo must fill
	// `subsystem` (packages/sdl/src/index.js), and the probe measures the display through a
	// temporary fullscreen attempt, exactly as upstream does.
	const SDL = createSDL({
		now: () => 0,
		log: () => {},
		setFullscreen: () => true,
		getWindowWMInfo: () => 13, // SDL_SYSWM_KMSDRM, the ABI enum's value in SDL2's SDL_syswm.h
		canvas: { width: 1920, height: 1080 },
	});
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 1024, h: 768 }, 32, false, "test", false), 0);
	// 1920x1080 display against a 1024x768 screen: 1920*768/1080 = 1365 -> odd -> 1366
	assert.equal(video.customFullscreenSize.w, 1366);
	assert.equal(video.customFullscreenSize.h, 768);
	assert.equal(video.fullscreen, false, "the probe leaves the window unfullscreen");
	// and without the host capability the same driver leaves the size invalid
	const plain = driver(1024, 768).video;
	assert.equal(plain.customFullscreenSize.isInvalid(), true);
});
