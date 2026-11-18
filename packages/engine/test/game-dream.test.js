// Synthetic pins for Game::AllocateMazeData (PST 1720-byte buffer) + PlayerDream
// (no PC -> noop), Game.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/core/Game.js";

test("AllocateMazeData: 1720-byte buffer", () => {
	const ctx = {};
	const buf = Game.prototype.allocateMazeData.call(ctx);
	assert.equal(buf.length, 1720);
	assert.equal(ctx.mazedata, buf);
});

test("PlayerDream: no PC -> noop", () => {
	assert.equal(Game.prototype.playerDream.call({ getPC: () => null }), undefined);
});
