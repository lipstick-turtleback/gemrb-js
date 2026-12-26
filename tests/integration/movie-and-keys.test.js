// SPDX-License-Identifier: GPL-2.0-or-later
// A movie that plays lets keys through a cutscene, and knows when it plays (W18-S1-04).
import assert from "node:assert/strict";
import test from "node:test";
import { EventType, GEM_KEY } from "@gemrb-js/engine/core/GUI/EventMgr.js";
import { ScreenFlags } from "@gemrb-js/engine/core/GUI/GameControl.js";
import { setUpdateScripts } from "@gemrb-js/engine/core/Interface.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { createWebMovieFactory } from "@gemrb-js/platform-web/movies";
import { createSDL } from "@gemrb-js/sdl";

/** An SDL20VideoDriver in a cutscene, with an optional movie player behind `core->`. */
function cutsceneDriver(moviePlayer) {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	video.init();
	video.createDisplay({ w: 64, h: 48 }, 32, false, "t", false);
	const seen = [];
	video.setEventMgr({ dispatchEvent: (event) => seen.push(event) });
	video.core = {
		config: {},
		getGameControl: () => ({
			getScreenFlags: () => 1 << ScreenFlags.Cutscene,
			inDialog: () => false,
		}),
		getMoviePlayer: () => moviePlayer,
	};
	return { SDL, video, seen };
}

/** Press Escape through PollEvents and report whether it reached the EventMgr. */
function escapePasses({ SDL, video, seen }) {
	SDL.SDL_PushEvent({ type: SDL.SDL_KEYDOWN, key: { keysym: { sym: SDLK_ESCAPE, scancode: 0 } } });
	video.pollEvents();
	return seen.some((event) => event.type === EventType.KeyDown && event.keycode === GEM_KEY.ESCAPE);
}

// SDL2's SDLK_ESCAPE is 27 in both the real headers and the @gemrb-js/sdl shim.
const SDLK_ESCAPE = 27;

test("a running movie is what lets the key through a live cutscene (SDLVideo.cpp:135)", () => {
	// SDLVideo.cpp:134 (`InCutSceneMode`) and :137 (`IsFreezed`) are the two gates that hold
	// without a movie; :135's `PlayingMovie()` is the arm the movie round's cite pointed beside —
	// it is what a running movie flips, and the movie must be skippable.
	setUpdateScripts(true); // not frozen: a live cutscene is the blocking state (:134, :137)
	try {
		assert.equal(
			escapePasses(cutsceneDriver(null)),
			false,
			"without a movie the live cutscene blocks the key",
		);
		assert.equal(
			escapePasses(cutsceneDriver({ isPlaying: true })),
			true,
			"PlayingMovie() answers true at :135, so BlocksEvents lets the key through",
		);
	} finally {
		setUpdateScripts(false); // the module default (Interface.js:2138)
	}
});

test("isPlaying is true only while the movie runs (MoviePlayer.cpp:68, :98)", async () => {
	// The web player is the host's decoder for the ported state machine; `play()` is the port of
	// MoviePlayer::Play, whose `isPlaying = true` is :68 and whose `Stop()` clear is :98.
	const elements = [];
	const ownerDocument = new EventTarget();
	ownerDocument.createElement = () =>
		Object.assign(new EventTarget(), {
			style: {},
			focus() {},
			play: async () => {},
			pause() {},
			load() {},
			removeAttribute() {
				this.src = "";
			},
			remove() {
				this.removed = true;
			},
		});
	const canvas = { ownerDocument, parentElement: { append: (el) => elements.push(el) } };
	const player = createWebMovieFactory(
		canvas,
		{ mediaUrl: () => "/game/movies/intro.wbm" },
		new AbortController().signal,
		() => 50,
	)("INTRO");
	assert.equal(player.isPlayingNow(), false, "not playing before Play (:36–39)");
	const playback = player.play();
	assert.equal(player.isPlayingNow(), true, "Play sets isPlaying at :68");
	elements[0].dispatchEvent(new Event("ended"));
	assert.equal(await playback, true);
	assert.equal(player.isPlayingNow(), false, "the loop's exit clears it at :98");
});
