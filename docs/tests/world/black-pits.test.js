// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/world/black-pits.md, "Who has to fall": how a game is recognised as the campaign, new or
// loaded, and which defeat ends it. The whole campaign is played in apps/game/black-pits.test.js.

import assert from "node:assert/strict";
import test from "node:test";
import { Game, ProtagonistMode } from "../../../packages/engine/src/core/Game.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import {
	blackPitsStartArea,
	inBlackPits,
} from "../../../packages/engine/src/GUIScripts/GameCheck.js";

const startbp = new Table("2DA V1.0\n*\nVALUE\nSTART_AREA oh8000\n");
const svcWith = ({ area = "", capture = 0, table = startbp } = {}) => ({
	loadTable: () => table,
	game: { getPC: () => ({ AreaName: area }), getGlobal: () => capture },
});

test("the campaign is read from the game, not from the start menu", () => {
	assert.equal(blackPitsStartArea(svcWith()), "OH8000");
	assert.equal(inBlackPits(svcWith({ area: "oh8000" })), true, "a new game, in the tavern");
	assert.equal(inBlackPits(svcWith({ area: "OH8200", capture: 7 })), true, "a loaded game");
	assert.equal(inBlackPits(svcWith({ area: "AR0602" })), false, "the main campaign");
	assert.equal(inBlackPits(svcWith({ area: "OH8000", table: null })), false, "no STARTBP table");
});

test("the whole party has to fall, and the tavern handles its own defeat", () => {
	const reasons = [];
	const pc = (dead) => ({ getStat: () => (dead ? 0x800 : 0), getInternalFlag: () => 0 });
	const game = new Game({
		guiScriptEngine: { runFunction: (_module, fn, args) => reasons.push([fn, ...args]) },
	});
	game.scriptedDefeatArea = "OH8000";
	game.currentArea = "OH8000";
	assert.equal(game.defeatIsScripted(), true);
	game.currentArea = "OH8200";
	assert.equal(game.defeatIsScripted(), false);
	game.setProtagonistMode(ProtagonistMode.Team);
	game.pcs = [pc(true), pc(false)];
	assert.equal(game.everyoneDead(), false, "one member still stands");
	game.pcs = [pc(true), pc(true)];
	assert.equal(game.everyoneDead(), true);
	game.gameOver(103098);
	assert.deepEqual(reasons, [["DeathWindow", 103098]], "the script's own text");
	assert.equal(game.protagonistMode, ProtagonistMode.No);
});
