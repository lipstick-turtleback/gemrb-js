// SPDX-License-Identifier: GPL-2.0-or-later
// CAPSMIX-1: one kind of capitals for the titles of a game.
import assert from "node:assert/strict";
import test from "node:test";
import { profileFor } from "@gemrb-js/game-profiles";

test("a game with small capitals never gets one title in full capitals", () => {
	for (const game of ["bgee", "bg2ee", "iwdee"]) {
		const { smallCapitals = false, corrections } = profileFor(game);
		assert.equal(smallCapitals, game !== "bg2ee", game);
		assert.equal(corrections.has("CGTITLE-1"), !smallCapitals, game);
	}
});
