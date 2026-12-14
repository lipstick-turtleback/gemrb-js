// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/presentation/movies.md §4
// ("Which plugin owns which extension") and §5's codec seam.
//
// The page's rule-13 claim is that the formats split at a named seam, and that the split is
// the same one upstream has:
//   - the ENGINE decodes the Interplay and Bink containers: `PLUGIN_IE_RESOURCE(MVEPlayer,
//     "mve", IE_MVE_CLASS_ID)` (MVEPlayer.cpp:447), `PLUGIN_RESOURCE(BIKPlayer, "mve")`
//     (BIKPlayer.cpp:1467), and the walk that lets both claim one extension is
//     ResourceManager::GetResource (ResourceManager.cpp:192–212);
//   - `.wbm`/`.mov` belong to `VLCPlayer`, whose decoder is libVLC — a native library the
//     port models as a backend seam (VLCPlayer.cpp:159–160);
//   - the web host's `.wbm` route is `BrowserMoviePlayer`, which inherits the ported
//     `MoviePlayer` state machine and takes the decode loop from `HTMLVideoElement`, so the
//     browser's WebM codec stands exactly where libVLC stands.
// Test 3 is the one that would notice if either half were rerouted through the other.

import assert from "node:assert/strict";
import test from "node:test";
import {
	MOVIE_PLAYER_PLUGINS,
	MoviePlayer,
	moviePlayerTypeFor,
} from "../../../packages/engine/src/core/MoviePlayer.js";
import { createWebMovieFactory } from "../../../packages/platform-web/src/video.js";

/** A canvas/document stub: enough for the factory, nothing that decodes. */
function movieCanvas() {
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
	return { canvas, elements };
}

test("the declaration table is the four upstream registrations plus the .bik addition, in registration order", () => {
	// MVEPlayer.cpp:447, BIKPlayer.cpp:1467, VLCPlayer.cpp:159–160 — and the port's one addition.
	assert.deepEqual(
		MOVIE_PLAYER_PLUGINS.map((p) => [p.ext, p.className]),
		[
			["wbm", "VLCPlayer"],
			["mov", "VLCPlayer"],
			["mve", "MVEPlayer"],
			["mve", "BIKPlayer"],
			["bik", "BIKPlayer"],
		],
	);
});

test("the web factory asks for the WebM resource and hands decoding to the element", async () => {
	const { canvas, elements } = movieCanvas();
	const paths = [];
	const factory = createWebMovieFactory(
		canvas,
		{
			mediaUrl: (path) => {
				paths.push(path);
				return `/game/${path}`;
			},
		},
		new AbortController().signal,
		() => 50,
	);
	const player = factory("INTRO");

	// The engine's player base, so isPlaying/Stop/subtitles/controls stay the ported law.
	assert.ok(player instanceof MoviePlayer);
	// §5: the decode loop is the element's — the player adds no decoder of its own.
	assert.equal(player.decodeFrame, MoviePlayer.prototype.decodeFrame);
	assert.equal(player.decodeFrame(), false);

	const playback = player.play();
	assert.deepEqual(paths, ["movies/intro.wbm"]);
	assert.equal(elements.length, 1);
	assert.equal(elements[0].src, "/game/movies/intro.wbm");
	// The element ending is the whole decode result: no frame is ever pushed by the player.
	elements[0].dispatchEvent(new Event("ended"));
	assert.equal(await playback, true);
	assert.equal(player.isPlayingNow(), false);
});

test("the two halves do not cross: an MVE reaches the engine decoder, never the element", async () => {
	// Importing the two plugins is what registers their descriptors; the walk then hands a
	// .mve to the native decoder first (MVEPlayer.cpp:447) and Bink is the fallback
	// (BIKPlayer.cpp:1467) — MOVIE-1's reopen-and-retry law, observed from the dispatch side.
	await import("../../../packages/engine/src/plugins/MVEPlayer/MVEPlayer.js");
	await import("../../../packages/engine/src/plugins/BIKPlayer/BIKPlayer.js");
	// A live descriptor claims `.mve` (not the name-only declaration fallback, whose
	// `create` is null), so the engine, not the host, is what would open the stream. The
	// class name it reports is the descriptor's resource type ("MoviePlayer"), which is why
	// the *table* below — not this name — is what the page's plugin map is keyed on.
	const native = moviePlayerTypeFor("INTRO.mve");
	assert.equal(native.ext, "mve");
	assert.equal(typeof native.create, "function", "the descriptor creates the MVE player");
	const { canvas, elements } = movieCanvas();
	const factory = createWebMovieFactory(
		canvas,
		{ mediaUrl: (path) => `/game/${path}` },
		new AbortController().signal,
		() => 50,
	);
	const player = factory("INTRO");
	// Whatever the ref, the factory can only ever open `movies/<ref>.wbm`: there is no MVE or
	// Bink branch to reach, which is why a classic install's cutscenes end on the media error
	// (video.js's `error` listener) rather than in a decoder.
	assert.equal(player instanceof MoviePlayer, true);
	assert.equal(Object.hasOwn(player, "decodeFrame"), false);
	assert.deepEqual(elements, [], "no element is created until play()");
});
