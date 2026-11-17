// Synthetic pin for Game::ConsolidateParty (Game.cpp): renumber InParty to fill gaps
// left by removed members, then refresh effects / restore modal bardsong.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/core/Game.js";

test("ConsolidateParty closes InParty gaps", () => {
	const mk = (n) => ({
		InParty: n,
		refreshEffects() {},
		PCStats: { QuickSpells: [""] },
		Modal: { State: 0 },
		setModalSpell() {},
	});
	const ctx = {
		pcs: [mk(1), mk(3), mk(4)],
		findPlayer(i) {
			return this.pcs.findIndex((p) => p.InParty === i);
		},
		services: { gameData: { getSpell: () => null } },
	};
	Game.prototype.consolidateParty.call(ctx);
	assert.deepEqual(
		ctx.pcs.map((p) => p.InParty),
		[1, 2, 3],
	);
});

test("ConsolidateParty: contiguous party unchanged", () => {
	const mk = (n) => ({
		InParty: n,
		refreshEffects() {},
		PCStats: { QuickSpells: [""] },
		Modal: { State: 0 },
		setModalSpell() {},
	});
	const ctx = {
		pcs: [mk(1), mk(2)],
		findPlayer(i) {
			return this.pcs.findIndex((p) => p.InParty === i);
		},
		services: { gameData: { getSpell: () => null } },
	};
	Game.prototype.consolidateParty.call(ctx);
	assert.deepEqual(
		ctx.pcs.map((p) => p.InParty),
		[1, 2],
	);
});
