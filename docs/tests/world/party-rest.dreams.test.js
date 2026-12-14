// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md §"Repetition, dreams and completion" — the dream
// block of Game::RestParty (Game.cpp:1969–1989) and the movie it plays, driven through the
// real Game. Two laws the engine's rest-completion test leaves out:
//  - the movie argument: 1–7 index restmovies directly, 0 and >7 go through GetDream, which
//    prefers the area's day/night row and falls back to (AreaType & 0x38) >> 3
//    (Game.cpp:1982–1989, 1694–1706);
//  - the text-dream gate is a *stream* size upstream (`GetResourceStream(...)->Size() > 0`,
//    Game.cpp:1977) where the port asks whether the table parses (ledger PRST-4). The
//    canary test asserts the port's side of that difference, so landing a stream-size seam
//    has to flip one assertion here.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";

/** A Game whose only wired seams are the ones the dream block reads. */
function harness({ player1d = false, drmtxt2 = null, movies = [] } = {}) {
	const game = new Game({
		gameData: {
			exists: (name, classId) =>
				(player1d && name === "player1d" && classId === SClassID.IE_BCS_CLASS_ID) ||
				(drmtxt2 !== null && name === "drmtxt2"),
			loadTable: (name) => (name === "drmtxt2" ? drmtxt2 : null),
		},
		playMovie: (name) => movies.push(name),
		rand: () => 33,
		setEventFlag: () => {},
	});
	game.playerDream = () => movies.push("<player1d cutscene>");
	game.textDream = () => movies.push("<textdream>");
	return { game, movies };
}

test("a negative dream plays nothing; 1–7 index restmovies directly (Game.cpp:1982–1989)", () => {
	const { game, movies } = harness();
	game.restmovies[3] = "RESTMOV3";
	assert.equal(game.playRestDream(-1, { dreams: ["N", "D"], AreaType: 0 }), false);
	assert.deepEqual(movies, [], "the whole block is inside `if (dream >= 0)`");

	assert.equal(game.playRestDream(3, { dreams: ["N", "D"], AreaType: 0 }), false);
	assert.deepEqual(movies, ["RESTMOV3"], "no cutscene, but the movie still plays");
	// An unset slot keeps the constructor's eight asterisks (Game.cpp:72–73).
	assert.equal(game.getRestMovie(5, null), "********");
});

test("0 and above 7 go through GetDream: the area row first, then (AreaType & 0x38) >> 3", () => {
	const { game, movies } = harness();
	game.restmovies[3] = "RESTMOV3";
	// isDay() is false at gameTime 0, so GetDream reads dreams[0].
	const area = { dreams: ["NIGHT0", "DAY1"], AreaType: 0 };
	assert.equal(game.playRestDream(0, area), false);
	assert.equal(game.playRestDream(9, area), false);
	assert.deepEqual(movies, ["NIGHT0", "NIGHT0"], "both out-of-range values read the same row");

	// No authored row: the area-type bits, shifted right three (Game.cpp:1704–1706).
	const bare = { dreams: [], AreaType: 0x18 };
	assert.equal(game.getDream(bare), "RESTMOV3");
	assert.equal(game.getDream({ dreams: [], AreaType: 0 }), "********");
	// A missing area is a port addition that warns instead of dereferencing (rule 12).
	assert.equal(game.getDream(null), "");
});

test("player1d.bcs wins over drmtxt2, and either branch marks the rest a cutscene", () => {
	const both = harness({ player1d: true, drmtxt2: "a table" });
	assert.equal(both.game.playRestDream(2, { dreams: [], AreaType: 0 }), true);
	assert.deepEqual(both.movies, ["<player1d cutscene>", "********"], "cutscene then movie");

	const text = harness({ drmtxt2: "a table" });
	assert.equal(text.game.playRestDream(2, { dreams: [], AreaType: 0 }), true);
	assert.deepEqual(text.movies, ["<textdream>", "********"]);
});

test("canary: a drmtxt2 that exists but does not parse is no text dream in the port (PRST-4)", () => {
	// Game.cpp:1977 asks `gamedata->GetResourceStream("drmtxt2", IE_2DA_CLASS_ID, true)->Size() > 0`,
	// so any file with bytes enters TextDream. The port asks for a parsed table, and a parse
	// failure answers null — this assertion is the port's side of that difference. When a
	// stream-size seam lands, this must flip to `true` and the page drops its deviation note.
	const { game, movies } = harness({ drmtxt2: null });
	game.services.gameData.exists = (name) => name === "drmtxt2"; // the file is there …
	assert.equal(game.playRestDream(2, { dreams: [], AreaType: 0 }), false, "… but it did not parse");
	assert.deepEqual(movies, ["********"], "the movie still plays");
});
