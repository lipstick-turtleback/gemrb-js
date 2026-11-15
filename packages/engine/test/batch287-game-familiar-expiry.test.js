// Round 664 (Batch 287): Game familiar slots + item-expiry resolution.
// Faithful pins for GetFamiliar (Game.cpp:1179–1182), SetFamiliar
// (Game.cpp:1184–1187) and ResolveItemExpiry (Game.cpp:292–300).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/index.js";

test("GetFamiliar / SetFamiliar: 9 slots, default empty (Game.cpp:1179–1187, Game.h:228)", () => {
	const g = new Game();
	assert.equal(g.familiars.length, 9);
	assert.equal(g.getFamiliar(0), "");
	g.setFamiliar("FAM01", 2);
	assert.equal(g.getFamiliar(2), "FAM01");
	assert.equal(g.getFamiliar(0), "", "other slots untouched");
	g.setFamiliar("FAM02", 2);
	assert.equal(g.getFamiliar(2), "FAM02", "overwrite");
});

test("ResolveItemExpiry: current hour across all PC + NPC inventories (Game.cpp:292–300)", () => {
	const g = new Game();
	const calls = [];
	const inv = (label) => ({ resolveItemExpiry: (hour) => calls.push([label, hour]) });
	g.pcs = [{ inventory: inv("pc0") }, { inventory: inv("pc1") }];
	g.npcs = [{ inventory: inv("npc0") }];
	g.gameTime = 5 * g.time.hour_size;
	g.resolveItemExpiry();
	assert.deepEqual(
		calls,
		[
			["pc0", 5],
			["pc1", 5],
			["npc0", 5],
		],
		"PCs then NPCs, at hour 5",
	);
});

test("ResolveItemExpiry: truncates a partial hour (Game.cpp:293)", () => {
	const g = new Game();
	const seen = [];
	g.pcs = [{ inventory: { resolveItemExpiry: (h) => seen.push(h) } }];
	g.npcs = [];
	g.gameTime = 7 * g.time.hour_size + Math.floor(g.time.hour_size / 2);
	g.resolveItemExpiry();
	assert.deepEqual(seen, [7], "integer division drops the partial hour");
});

test("ResolveItemExpiry: empty party is a no-op (Game.cpp:292–300)", () => {
	const g = new Game();
	g.pcs = [];
	g.npcs = [];
	g.gameTime = 1000;
	assert.doesNotThrow(() => g.resolveItemExpiry());
});
