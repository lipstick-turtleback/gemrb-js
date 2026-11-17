// SPDX-License-Identifier: GPL-2.0-or-later
// GetFirstSelectedPC (Interface.cpp:3573–3594) — the selected PC with the lowest
// InParty slot; `forced` falls back to FindPC(1). Upstream lives on Interface; the
// port has no Interface class so it sits on Game (the roster owner).
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, Game } from "../src/index.js";

const pc = (slot, selected) => {
	const a = new Actor({ InParty: slot });
	a.Selected = selected ? 1 : 0;
	return a;
};

test("getFirstSelectedPC returns the lowest InParty slot among selected PCs", () => {
	const game = new Game();
	const p1 = pc(1, false);
	const p2 = pc(2, true);
	const p3 = pc(3, true);
	game.pcs.push(p1, p2, p3);
	game.selected.push(p3, p2); // selection order must not matter
	assert.equal(game.getFirstSelectedPC(false), p2);
	assert.equal(game.getFirstSelectedPC(true), p2);
});

test("getFirstSelectedPC forced falls back to FindPC(1) when nothing is selected", () => {
	const game = new Game();
	const p1 = pc(1, false);
	const p2 = pc(2, false);
	game.pcs.push(p1, p2);
	assert.equal(game.getFirstSelectedPC(false), null);
	assert.equal(game.getFirstSelectedPC(true), p1);
});

test("getFirstSelectedPC returns null for an empty party", () => {
	const game = new Game();
	assert.equal(game.getFirstSelectedPC(false), null);
	assert.equal(game.getFirstSelectedPC(true), null);
});

test("getFirstSelectedPC only iterates the party roster, not selected non-PCs", () => {
	const game = new Game();
	const p1 = pc(1, true);
	game.pcs.push(p1);
	const npc = new Actor({ InParty: 0 });
	npc.Selected = 1;
	game.selected.push(npc, p1);
	assert.equal(game.getFirstSelectedPC(false), p1);
});
