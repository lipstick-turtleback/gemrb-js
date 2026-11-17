// SPDX-License-Identifier: GPL-2.0-or-later
// Game ambient-banter pins (round 936 verification): CheckBored / CheckAreaComment /
// CheckPartyBanter reviewed against Game.cpp:2465–2576. Deterministic via the
// services.rand seam (the port's existing convention, Game.cpp dream check).
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/index.js";

const always1 = () => 1; // RAND(1,n) -> 1 (first PC, lowest roll)
const mkPC = (over = {}) => ({
	validTarget: () => true,
	verbalConstant: () => {},
	getCurrentArea: () => null,
	getBase: () => 0,
	getPartyComment: () => true,
	...over,
});

test("CheckBored: timer threshold fires Verbal::Bored then resets (Game.cpp:2465–2493)", () => {
	const game = new Game({
		rand: always1,
		getDictionary: (k, d) => (k === "Bored Timeout" ? 4 : d),
	});
	const calls = [];
	game.pcs = [mkPC({ verbalConstant: (vc) => calls.push(vc) })];
	game.checkBored(); // nextBored 1 < 2 -> no complaint
	assert.equal(game.nextBored, 1);
	assert.deepEqual(calls, []);
	game.checkBored(); // nextBored 2 >= 2 -> complain, reset
	assert.deepEqual(calls, [8 /* Verbal::Bored */]);
	assert.equal(game.nextBored, 0);
});

test("CheckBored: disabled timeout / cutscene are no-ops; unorderable PC defers a round", () => {
	const off = new Game({ rand: always1, getDictionary: () => 0 });
	off.pcs = [mkPC()];
	off.checkBored();
	assert.equal(off.nextBored, 0, "timeout 0 disables");
	const cut = new Game({ rand: always1, inCutSceneMode: () => true, getDictionary: (k, d) => d });
	cut.pcs = [mkPC()];
	cut.checkBored();
	assert.equal(cut.nextBored, 0, "cutscene blocks");
	// no orderable PC: nextBored advances to threshold then subtracts a round
	const g = new Game({ rand: always1, getDictionary: (k, d) => (k === "Bored Timeout" ? 4 : d) });
	g.pcs = [mkPC({ validTarget: () => false })];
	g.checkBored();
	g.checkBored(); // reaches threshold, nobody complains
	assert.equal(g.nextBored, 2 - g.time.round_size, "defer by round_size");
});

test("CheckAreaComment: area-type row picks the verbal constant, night +1 (Game.cpp:2546–2576)", () => {
	const map = { AreaType: 1 };
	const table = (night) => ({
		getRowCount: () => 1,
		queryFieldSigned: (row, col) => (col === 0 ? 1 : col === 2 ? night : 0),
		queryFieldUnsigned: (row, col) => (col === 1 ? 5 : 0),
	});
	const calls = [];
	const game = new Game({ rand: always1, loadTable: (n) => (n === "comment" ? table(0) : null) });
	game.gameTime = 600;
	game.pcs = [mkPC({ getCurrentArea: () => map, verbalConstant: (vc) => calls.push(vc) })];
	game.checkAreaComment();
	assert.deepEqual(calls, [5]);
	// night flag increments the verbal constant
	const calls2 = [];
	const night = new Game({ rand: always1, loadTable: (n) => (n === "comment" ? table(1) : null) });
	night.gameTime = 600;
	night.isDay = () => false;
	night.pcs = [mkPC({ getCurrentArea: () => map, verbalConstant: (vc) => calls2.push(vc) })];
	night.checkAreaComment();
	assert.deepEqual(calls2, [6]);
});

test("CheckAreaComment: combat / non-600 tick / failed roll suppress the comment", () => {
	const map = { AreaType: 1 };
	const mk = (over) => {
		const calls = [];
		const g = new Game({
			rand: always1,
			loadTable: (n) =>
				n === "comment"
					? {
							getRowCount: () => 1,
							queryFieldSigned: (r, c) => (c === 2 ? 0 : 1),
							queryFieldUnsigned: () => 5,
						}
					: null,
		});
		g.gameTime = 600;
		g.pcs = [mkPC({ getCurrentArea: () => map, verbalConstant: (vc) => calls.push(vc) })];
		Object.assign(g, over);
		g.checkAreaComment();
		return calls;
	};
	assert.deepEqual(mk({ combatCounter: 1 }), [], "combat blocks");
	assert.deepEqual(mk({ gameTime: 601 }), [], "only every 600 ticks");
	assert.deepEqual(mk({}), [5], "baseline fires");
	const highRoll = new Game({
		rand: () => 99,
		loadTable: (n) =>
			n === "comment"
				? { getRowCount: () => 1, queryFieldSigned: () => 1, queryFieldUnsigned: () => 5 }
				: null,
	});
	highRoll.gameTime = 600;
	const c = [];
	highRoll.pcs = [mkPC({ getCurrentArea: () => map, verbalConstant: (vc) => c.push(vc) })];
	highRoll.checkAreaComment();
	assert.deepEqual(c, [], "roll > 16 suppresses");
});

test("CheckPartyBanter: gates then originator.GetPartyComment on a nearby NPC (Game.cpp:2496–2543)", () => {
	const banttimg = {
		queryFieldSigned: (row) =>
			({ FREQUENCY: 1, PROBABILITY: 100, SPECIALPROBABILITY: 100 })[row] ?? 0,
	};
	const map = {};
	const mk = (over = {}) => {
		const g = new Game({ rand: always1, loadTable: (n) => (n === "banttimg" ? banttimg : null) });
		g.getCurrentArea = () => map;
		g.pcs = [
			mkPC({ getCurrentArea: () => map, getPartyComment: () => true }),
			mkPC({ getCurrentArea: () => map }),
		];
		Object.assign(g, over);
		return g;
	};
	assert.equal(mk().checkPartyBanter(), true, "banter fires");
	assert.equal(mk({ banterBlockFlag: 1 }).checkPartyBanter(), false, "block flag");
	assert.equal(mk({ combatCounter: 1 }).checkPartyBanter(), false, "combat blocks");
	const solo = new Game({ rand: always1, loadTable: (n) => (n === "banttimg" ? banttimg : null) });
	solo.pcs = [mkPC()];
	assert.equal(solo.checkPartyBanter(), false, "needs >= 2 PCs");
	// exportable (player-created) PCs are not banter targets
	const g = mk();
	let targeted = null;
	g.pcs[0].getPartyComment = (pc) => {
		targeted = pc;
		return true;
	};
	g.pcs[1].getBase = () => 0x0800; // IE.MC_EXPORTABLE
	// only the originator remains eligible -> no target -> false
	assert.equal(g.checkPartyBanter(), false);
	assert.equal(targeted, null);
});
