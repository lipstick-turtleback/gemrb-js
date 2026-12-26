// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: plugins/SDLVideo/SDLVideo.cpp — the SDL2 library binding of the video plugin.
// The SDL2 library binding of the SDLVideo plugin. Upstream links libSDL2 and calls its
// global functions; this port receives the same API as one injected namespace object
// (the platform's SDL implementation, e.g. @gemrb-js/sdl) and calls `SDL.SDL_*` verbatim.
// It is the engine's video platform boundary (docs/engine/platform-interface.md):
// the plugin code above it is a mechanical copy of plugins/SDLVideo.

/**
 * The installed SDL API — an ES live binding, read at call time.
 * @type {Record<string, any>|null}
 */
export let SDL = null;

/** Install the SDL implementation (SDL20VideoDriver's constructor does this). */
export function setSDL(sdl) {
	SDL = sdl;
}
