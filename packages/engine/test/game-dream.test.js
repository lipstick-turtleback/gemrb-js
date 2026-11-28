// Synthetic pins for Game::AllocateMazeData (PST 1720-byte buffer) + PlayerDream
// (no PC -> noop), Game.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/core/Game.js";

test("AllocateMazeData: MAZE_DATA_SIZE (1848) buffer, not the 1720-byte GAM record (Game.h:160–165)", () => {
	const ctx = {};
	const buf = Game.prototype.allocateMazeData.call(ctx);
	assert.equal(buf.length, 1848);
	assert.equal(ctx.mazedata, buf);
});

test("PlayerDream: no PC -> noop", () => {
	assert.equal(Game.prototype.playerDream.call({ getPC: () => null }), undefined);
});
