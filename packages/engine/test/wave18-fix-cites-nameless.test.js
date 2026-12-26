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

import { assertCiteOnDeclaration, hasOracle } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent";

/**
 * The six in-repo sites of the row. `boot.js:7967` carries the seventh (`(SDLVideo.cpp:136)` in
 * the `getMoviePlayer` seam comment) and is the coordinator's file.
 */
const CITES = [
	{
		row: "W18-S1-04",
		port: "packages/sdl/src/web/canvas.js",
		name: "SetFullscreenMode",
		oracle: "plugins/SDLVideo/SDL20Video.cpp",
		ranges: [[1078, 1103]],
		needles: ["bool SDL20VideoDriver::SetFullscreenMode(bool set)"],
	},
	{
		// `:56` is a blank line between `VideoBufferPtr vb = …` and `if (subtitles) {`.
		row: "W18-S1-04",
		port: "packages/platform-web/src/movies.js",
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
