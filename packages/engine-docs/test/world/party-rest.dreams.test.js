// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/world/party-rest.md §"Repetition, dreams and completion" — the dream
// block of Game::RestParty (Game.cpp:1998–2018) and the movie it plays, driven through the
// real Game. Two laws the engine's rest-completion test leaves out:
//  - the movie argument: 1–7 index restmovies directly, 0 and >7 go through GetDream, which
//    prefers the area's day/night row and falls back to (AreaType & 0x38) >> 3
//    (Game.cpp:2011–2018, 1694–1706);
//  - HasTextDreams (Game.cpp:1760–1764) requires a nonempty stream.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "@gemrb-js/engine/core/Game.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";

/** A Game whose only wired seams are the ones the dream block reads. */
function harness({ player1d = false, drmtxt2 = null, movies = [] } = {}) {
	const game = new Game({
		gameData: {
			exists: (name, classId) =>
				(player1d && name === "player1d" && classId === SClassID.IE_BCS_CLASS_ID) ||
				(drmtxt2 !== null && name === "drmtxt2"),
			getResourceStream: (name, type, silent) =>
				name === "drmtxt2" && type === SClassID.IE_2DA_CLASS_ID && silent && drmtxt2 !== null
					? { size: drmtxt2.length }
					: null,
		},
		playMovie: (name) => movies.push(name),
		rand: () => 33,
		setEventFlag: () => {},
	});
	game.playerDream = () => movies.push("<player1d cutscene>");
	game.textDream = () => movies.push("<textdream>");
	return { game, movies };
}

test("a negative dream plays nothing; 1–7 index restmovies directly (Game.cpp:2011–2018)", () => {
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

	// No authored row: the area-type bits, shifted right three (Game.cpp:1720–1722).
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

test("PRST-4: only stream length matters before entering TextDream", () => {
	for (const bytes of ["", "malformed"]) {
		const { game, movies } = harness({ drmtxt2: bytes });
		game.services.gameData.loadTable = () => assert.fail("parsing precedes the dream gate");
		assert.equal(game.playRestDream(2, { dreams: [], AreaType: 0 }), bytes.length > 0);
		assert.deepEqual(movies, bytes.length ? ["<textdream>", "********"] : ["********"]);
	}
});
