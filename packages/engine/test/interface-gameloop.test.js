// Interface::GameLoop (Interface.cpp:1897–1916): update_scripts comes from the
// dialogue freeze flag; GSUpdate runs/freezes the timer; the map retarget to the
// first selected PC happens even when ChangeMap fails (upstream ignores it).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { DF } from "../src/core/GUI/GameControl.js";
import { gameLoop, isFreezed } from "../src/core/Interface.js";

const gcStub = (flags, changeMapResult = true) => ({
	getDialogueFlags: () => flags,
	changeMap: () => changeMapResult,
});
const gameStub = (selected, calls) => ({
	selected,
	getFirstSelectedPC: () => selected[0] ?? null,
	updateScripts: () => calls.push("updateScripts"),
});
const timerStub = (calls, advance = true) => ({
	update: () => {
		calls.push("timer:update");
		return advance;
	},
	freeze: () => calls.push("timer:freeze"),
});

test("dialogue freeze stops scripts and freezes the timer (:1895–1900)", () => {
	const calls = [];
	const advance = gameLoop({
		game: gameStub([], calls),
		gameControl: gcStub(DF.FREEZE_SCRIPTS),
		timer: timerStub(calls),
	});
	assert.equal(advance, false);
	assert.deepEqual(calls, ["timer:freeze"]);
	assert.equal(isFreezed(), true);
});

test("unfrozen loop advances, retargets, and runs game scripts (:1900–1910)", () => {
	const calls = [];
	const pc = { name: "pc" };
	const gc = gcStub(0);
	const advance = gameLoop({
		game: gameStub([pc], calls),
		gameControl: gc,
		timer: timerStub(calls),
	});
	assert.equal(advance, true);
	assert.deepEqual(calls, ["timer:update", "updateScripts"]);
	assert.equal(isFreezed(), false);
});

test("a failing ChangeMap does not stop the clock (upstream ignores it, :1903–1905)", () => {
	const calls = [];
	const advance = gameLoop({
		game: gameStub([{ name: "pc" }], calls),
		gameControl: gcStub(0, false),
		timer: timerStub(calls),
	});
	assert.equal(advance, true);
	assert.ok(calls.includes("updateScripts"));
});

test("no game control means update_scripts stays false (:1894–1898)", () => {
	const calls = [];
	const advance = gameLoop({
		game: gameStub([], calls),
		gameControl: null,
		timer: timerStub(calls),
	});
	assert.equal(advance, false);
	assert.deepEqual(calls, ["timer:freeze"]);
});

test("the view follows a party that was carried off with nobody selected (port deviation)", () => {
	const moves = [];
	const run = (areas, selected = []) => {
		moves.length = 0;
		const pcs = areas.map((AreaName) => ({ AreaName }));
		gameLoop({
			game: {
				...gameStub(selected, []),
				pcs,
				currentArea: "OH8000",
				getFirstSelectedPC: () => pcs[0],
			},
			gameControl: { getDialogueFlags: () => 0, changeMap: (pc) => moves.push(pc?.AreaName) },
			timer: timerStub([]),
		});
		return [...moves];
	};
	assert.deepEqual(run(["OH8100", "OH8100"]), ["OH8100"]);
	assert.deepEqual(run(["OH8100", "OH8000"]), [], "somebody is still here");
	assert.deepEqual(run(["OH8100", ""]), [], "a member between areas does not count as gone");
	assert.deepEqual(run([]), []);
});

test("GAMEGONE-1: a game that is over runs no scripts, so its empty party does not count as dead", () => {
	const calls = [];
	const game = { ...gameStub([], calls), isOver: true };
	gameLoop({ game, gameControl: gcStub(0), timer: timerStub(calls) });
	assert.deepEqual(calls, ["timer:update"]);
});
