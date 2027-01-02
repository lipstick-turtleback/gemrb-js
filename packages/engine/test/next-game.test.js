// SPDX-License-Identifier: GPL-2.0-or-later
// What is remembered of one game's files is forgotten before the next game (NEXTGAME-1).
import assert from "node:assert/strict";
import test from "node:test";
import { GameData } from "../src/core/GameData.js";
import { destroyInterface } from "../src/core/Interface.js";
import { Particles } from "../src/core/Particles.js";
import { getRighthandStore, loadRighthandStore } from "../src/plugins/GUIScript/GUIScript.js";

const table = (rows) => ({
	getRowCount: () => rows.length,
	getColumnCount: () => 1,
	getRowIndex: () => 0,
	getRowName: (i) => String(i),
	queryField: (i) => rows[i],
	queryFieldSigned: () => rows[0],
	queryFieldUnsigned: () => rows[0],
});
const gameWith = (tables) => {
	const data = new GameData({});
	data.loadTable = (name) => tables[name.toLowerCase()] ?? null;
	return data;
};

test("a game without a table does not take the experience for locks from the next one", () => {
	destroyInterface();
	const without = gameWith({});
	const having = gameWith({ xpbonus: table([50]), difflvls: table([2]) });
	assert.equal(without.getXPBonus(0, 1), 0);
	assert.equal(without.getDifficultyMod(0, 0), 0);
	assert.equal(having.getXPBonus(0, 1), 0, "upstream asks once in the life of a program");
	destroyInterface();
	assert.equal(having.getXPBonus(0, 1), 50);
	assert.equal(having.getDifficultyMod(0, 0), 2);
	destroyInterface();
});

test("the store at the right belongs to its game", () => {
	destroyInterface();
	const store = {};
	loadRighthandStore({ gameData: { getStore: () => store, saveStore() {} } }, "BAG");
	assert.equal(getRighthandStore(), store);
	destroyInterface();
	assert.equal(getRighthandStore(), null);
});

test("the colours of sparks are read anew", () => {
	destroyInterface();
	let read = 0;
	const loadTable = (name) => {
		assert.equal(name, "sprklclr");
		read++;
		return table([]);
	};
	new Particles(1, { loadTable });
	new Particles(1, { loadTable });
	assert.equal(read, 1);
	destroyInterface();
	new Particles(1, { loadTable });
	assert.equal(read, 2);
	destroyInterface();
});
