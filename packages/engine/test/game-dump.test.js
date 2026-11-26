// Game::dump (Game.cpp:2385–2408) — the debug buffer layout, area refs, global
// script, game-time days/hours, party roster and NPC lines.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/index.js";

test("dump mirrors the upstream buffer (Game.cpp:2385–2408)", () => {
	const game = new Game({});
	game.maps = [{ getScriptName: () => "AR0602" }, { getScriptName: () => "AR0601" }];
	game.currentArea = "AR0601";
	game.worldMapArea = "AR0602";
	game.Scripts[0] = { getName: () => "GLOBAL" };
	game.time = { hour_size: 300 }; // one hour = 300 ticks in this test
	game.gameTime = 7200; // 24 hours
	game.combatCounter = 3;
	game.pcs = [
		{ getShortName: () => "EDWIN", InParty: 1, Selected: true },
		{ getShortName: () => "MINSC", InParty: 2, Selected: false },
	];
	game.npcs = [{ getShortName: () => "MONTY", Selected: false }];

	const text = game.dump();
	assert.ok(text.startsWith("Currently loaded areas:\nAR0602\nAR0601\n"));
	assert.match(text, /Current area: AR0601 {3}Worldmap area: AR0602\n\n/);
	assert.match(text, /Global script: GLOBAL\n/);
	assert.match(text, /Game time: 7200 \(1 days, 0 hours\)\n/);
	assert.match(text, /CombatCounter: 3\n/);
	assert.match(text, /Party size: 2\nName: EDWIN Order 1 x\nName: MINSC Order 2 -\n/);
	assert.match(text, /\nNPC count: 1\nName: MONTY\tSelected: -\n/);
});

test("dump omits the global script line when slot 0 is empty", () => {
	const game = new Game({});
	game.maps = [];
	game.time = { hour_size: 0 };
	assert.ok(!game.dump().includes("Global script:"));
	assert.ok(game.dump().startsWith("Currently loaded areas:\nCurrent area:"));
});
