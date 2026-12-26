// Wave 18 W18-S1-04 — the movie round's own cites carried no name slot, so nothing checked them.
//
// Five of them pointed beside their subject: `SDL20Video.cpp:1061–1086` is
// `CanDrawRawGeometry` + `SetGamma` + the head of `SetFullscreenMode` (the transition is
// `:1078–1103`); `MoviePlayer.cpp:56` is a **blank line** — `isPlaying = true` is `:68` — and the
// same number was repeated in `decisions.md` as the fix's authority; `SDLVideo.cpp:136` is the
// comment BELOW the `PlayingMovie` gate at `:135`, cited at four sites; and
// `BlocksEvents (SDLVideo.cpp:131–147)` started one line late and ran 6 lines past the function
// (`:130–141`).
//
// Two laws are pinned behaviourally beside the cite table, because a cite is only worth its
// number if the code it names still does what the number says:
//
//   * `MoviePlayer.cpp:68`/`:98` — `isPlaying` is true only while the movie runs;
//   * `SDLVideo.cpp:135` — a running movie is the one thing that lets events through a frozen
//     cutscene, because `PlayingMovie()` answers true there.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { createSDL } from "@gemrb-js/sdl";
import { EventType, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ScreenFlags } from "../src/core/GUI/GameControl.js";
import { setUpdateScripts } from "../src/core/Interface.js";
import { SDL20VideoDriver } from "../src/plugins/SDLVideo/SDL20Video.js";
import { assertCiteOnDeclaration, hasOracle } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent";

/**
 * The six in-repo sites of the row. `boot.js:7942` carries the seventh (`(SDLVideo.cpp:136)` in
 * the `getMoviePlayer` seam comment) and is the coordinator's file.
 */
const CITES = [
	{
		row: "W18-S1-04",
		port: "packages/platform-web/src/video.js",
		name: "SetFullscreenMode",
		oracle: "plugins/SDLVideo/SDL20Video.cpp",
		ranges: [[1078, 1103]],
		needles: ["bool SDL20VideoDriver::SetFullscreenMode(bool set)"],
	},
	{
		// `:56` is a blank line between `VideoBufferPtr vb = …` and `if (subtitles) {`.
		row: "W18-S1-04",
		port: "packages/platform-web/src/video.js",
		name: "isPlaying",
		oracle: "core/MoviePlayer.cpp",
		ranges: [[68, 68]],
		needles: ["isPlaying = true;"],
	},
	{
		row: "W18-S1-04",
		port: "packages/engine/src/core/Interface.js",
		name: "BlocksEvents",
		oracle: "plugins/SDLVideo/SDLVideo.cpp",
		ranges: [[135, 135]],
		needles: ["if (core->IsConsoleWindowOpen() || core->PlayingMovie()) return false;"],
	},
	{
		// The same gate, cited from the other half of `PlayMovie`; one line, one cite, one site.
		row: "W18-S1-04",
		port: "packages/engine/src/core/Interface.js",
		name: "PlayingMovie",
		oracle: "plugins/SDLVideo/SDLVideo.cpp",
		ranges: [[135, 135]],
		needles: ["if (core->IsConsoleWindowOpen() || core->PlayingMovie()) return false;"],
	},
	{
		row: "W18-S1-04",
		port: "apps/game/main.js",
		name: "GetMoviePlayer",
		oracle: "plugins/SDLVideo/SDLVideo.cpp",
		ranges: [[135, 135]],
		needles: ["if (core->IsConsoleWindowOpen() || core->PlayingMovie()) return false;"],
	},
	{
		row: "W18-S1-04",
		port: "packages/engine/src/plugins/SDLVideo/SDLVideo.js",
		name: "BlocksEvents",
		oracle: "plugins/SDLVideo/SDLVideo.cpp",
		ranges: [[130, 141]],
		needles: ["static bool BlocksEvents(const SDL_Event& event, int modState)"],
	},
];

for (const cite of CITES) {
	test(`${cite.name} (${cite.oracle}) names its own declaration — ${cite.port}`, {
		skip: SKIP,
	}, () => {
		assertCiteOnDeclaration(cite);
	});
}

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
		setUpdateScripts(false); // the module default (Interface.js:2118)
	}
});

test("isPlaying is true only while the movie runs (MoviePlayer.cpp:68, :98)", async () => {
	// The web player is the host's decoder for the ported state machine; `play()` is the port of
	// MoviePlayer::Play, whose `isPlaying = true` is :68 and whose `Stop()` clear is :98.
	const { createWebMovieFactory } = await import("../../platform-web/src/video.js");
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
