// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_SHARED } from "../../../packages/engine/src/data/unhardcoded/shared.js";
import { Actor, Game, IE, Table } from "../../../packages/engine/src/index.js";

function scene(values) {
	const calls = [],
		selected = [],
		spoken = [];
	const tables = {
		banttimg: new Table(UNHARDCODED_SHARED["banttimg.2da"]),
		comment: new Table(UNHARDCODED_SHARED["comment.2da"]),
	};
	const game = new Game({
		loadTable: (name) => tables[name],
		rand: (lo, hi) => {
			const word = values[calls.length];
			calls.push([lo, hi]);
			assert.ok(word >= lo && word <= hi, JSON.stringify({ word, lo, hi }));
			return word;
		},
	});
	const area = { AreaType: 0x3a };
	game.getCurrentArea = () => area;
	game.gameTime = 600;
	game.pcs = [0, 1, 2, 3].map((id) => ({
		id,
		getBase: () => 0,
		getCurrentArea: () => area,
		validTarget: () => true,
		getPartyComment: (target) => {
			selected.push([id, target.id]);
			return false;
		},
		verbalConstant: (vc) => spoken.push([id, vc]),
	}));
	return { game, calls, selected, spoken };
}

test("a failed first pair still commits the originator and permits an area comment", () => {
	const { game, calls, selected, spoken } = scene([10, 4, 16, 2, 10, 4, 26]);
	game.pcs[0].getBase = () => IE.MC_EXPORTABLE;
	game.banterBlockTime = 601;
	assert.equal(game.checkPartyBanter(), false);
	assert.deepEqual(calls, []);
	game.banterBlockTime = 600;
	assert.equal(game.checkPartyBanter(), false);
	assert.deepEqual(selected, [[3, 1]]);
	game.checkAreaComment();
	assert.deepEqual(spoken, [[1, 25]]);
	game.gameTime = 1200;
	assert.equal(game.checkPartyBanter(), false);
	assert.deepEqual(selected, [[3, 1]]);
	assert.deepEqual(calls, [
		[1, 100],
		[1, 4],
		[1, 100],
		[1, 4],
		[1, 100],
		[1, 4],
		[1, 100],
	]);
});
test("area comments use reverse mask priority, separate repeat history and inclusive daylight", () => {
	const { game, spoken } = scene([16, 1, 16, 1, 2, 16, 1, 1]);
	assert.deepEqual(
		[5, 6, 20, 21].map((h) => game.isDay(h)),
		[false, true, true, false],
	);
	const area = game.getCurrentArea();
	area.AreaType = 0x38;
	game.checkAreaComment();
	area.AreaType = 0x30;
	game.checkAreaComment();
	game.checkAreaComment();
	assert.deepEqual(spoken, [
		[0, 22],
		[0, 23],
	]);
});
test("the INTERACT lookup is directional and an explicit star resolves through the table default", () => {
	const calls = [];
	const table = new Table("2DA V1.0\n0\nA B\nA 0 c\nB * 0");
	const actor = new Actor({ gameData: { loadTable: () => table } });
	const other = new Actor({ gameData: { loadTable: () => table } });
	actor.setScriptName("A");
	other.setScriptName("B");
	for (const a of [actor, other])
		a.verbalConstant = (slot, count) => {
			calls.push([slot, count]);
			return false;
		};
	assert.equal(actor.getPartyComment(other), true);
	assert.equal(other.getPartyComment(actor), false);
	assert.deepEqual(calls, [
		[47, 3],
		[55, 3],
	]);
});
test("an invalid middle slot ends the verbal reference range", () => {
	const calls = [];
	const actor = new Actor({
		roll: (...args) => {
			calls.push(args);
			return 0;
		},
	});
	actor.StrRefs.splice(44, 3, 101, -1, 103);
	assert.equal(actor.getVerbalConstant(44, 3), 101);
	assert.deepEqual(calls, [[1, 1, -1]]);
	actor.StrRefs[44] = -1;
	assert.equal(actor.getVerbalConstant(44, 3), -1);
	assert.equal(calls.length, 1);
});
test("boredom starts the search one position after the one-based offset and retries a round later", () => {
	const { game, spoken } = scene([1, 1]);
	game.nextBored = 1498;
	game.checkBored();
	assert.deepEqual(spoken, []);
	game.checkBored();
	assert.deepEqual(spoken, [[1, 8]]);
	assert.equal(game.nextBored, 0);
	for (const actor of game.pcs) actor.validTarget = () => false;
	game.nextBored = 1499;
	game.checkBored();
	assert.equal(game.nextBored, 1500 - game.time.round_size);
});
