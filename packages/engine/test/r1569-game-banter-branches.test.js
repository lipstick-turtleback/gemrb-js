// r1569 — addendum to game-banter.test.js: pin the CheckPartyBanter branches the round-936
// pins didn't isolate (Game.cpp:2496–2543): BanterBlockTime > GameTime gate, the
// prev-banter-PC SPECIALPROBABILITY reroll, and target skipping (MC_EXPORTABLE NPC,
// different area, unorderable) with wraparound to a valid target.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Game, IE } from "../src/index.js";

const banttimg = {
	queryFieldSigned: (row, col) =>
		({ FREQUENCY: 1, PROBABILITY: 100, SPECIALPROBABILITY: 0 })[row] ?? 0,
};

function mkPC(over = {}) {
	return {
		validTarget: () => true,
		verbalConstant: () => {},
		getCurrentArea: () => null,
		getBase: () => 0,
		getPartyComment: () => true,
		...over,
	};
}

function mkGame(
	pcs,
	{
		gameTime = 10,
		randSeq = [1, 1],
		banterBlockTime = 0,
		banterBlockFlag = 0,
		combatCounter = 0,
	} = {},
) {
	let i = 0;
	const g = new Game({
		rand: () => randSeq[i++ % randSeq.length],
		gameData: { loadTable: (n) => (n === "banttimg" ? banttimg : null) },
	});
	g.pcs = pcs;
	g.gameTime = gameTime;
	g.banterBlockTime = banterBlockTime;
	g.banterBlockFlag = banterBlockFlag;
	g.combatCounter = combatCounter;
	return g;
}

test("r1569: BanterBlockTime > GameTime blocks even with flag clear (Game.cpp:2502–2504)", () => {
	const g = mkGame([mkPC(), mkPC()], { gameTime: 5, banterBlockTime: 100 });
	assert.equal(g.checkPartyBanter(), false);
	const g2 = mkGame([mkPC(), mkPC()], { gameTime: 200, banterBlockTime: 100 });
	assert.equal(g2.checkPartyBanter(), true, "block expired → banter proceeds");
});

test("r1569: same originator twice — SPECIALPROBABILITY 0 always rerolls away (Game.cpp:2522–2524)", () => {
	const area = {};
	const a = mkPC({ getCurrentArea: () => area });
	const b = mkPC({ getCurrentArea: () => area });
	const g = mkGame([a, b], { randSeq: [1, 1, 50] }); // offset 1 → a
	g.getCurrentArea = () => area;
	assert.equal(g.checkPartyBanter(), true, "first banter with a");
	const g2 = mkGame([a, b], { randSeq: [1, 1, 50] });
	g2.getCurrentArea = () => area;
	g2._prevBanterPC = a; // a bantered last time; special roll 50 > SPECIALPROBABILITY 0 → blocked
	assert.equal(g2.checkPartyBanter(), false, "same PC again + special roll fails → no banter");
});

test("r1569: target loop skips exportable NPCs, other-area and unorderable PCs, wraps around (Game.cpp:2527–2538)", () => {
	const area = {};
	const other = {};
	const origin = mkPC({ getCurrentArea: () => area });
	const npc = mkPC({ getCurrentArea: () => area, getBase: () => IE.MC_EXPORTABLE });
	const away = mkPC({ getCurrentArea: () => other });
	const busy = mkPC({ getCurrentArea: () => area, validTarget: () => false });
	const ok = mkPC({ getCurrentArea: () => area });
	const comments = [];
	origin.getPartyComment = (pc) => {
		comments.push(pc);
		return true;
	};
	// offset 1 → origin at idx 0; loop order: npc(skip), away(skip), busy(skip), ok(banter)
	const g = mkGame([origin, npc, away, busy, ok], { randSeq: [1, 1] });
	g.getCurrentArea = () => area;
	assert.equal(g.checkPartyBanter(), true);
	assert.deepEqual(
		comments,
		[ok],
		"skipped MC_EXPORTABLE / other-area / unorderable, wrapped to ok",
	);
});
