// r2092 — the reload law (found-issues RELOAD-1…3): Interface::LoadGame builds a new Game
// and swaps it in (`game = std::move(newGame)`, Interface.cpp:2519); Interface::QuitGame
// drops it the same way (`game.reset()`, :2491). The port keeps one Game instance — every
// service, actor and the script runtime hold it by reference — so `Game#reset()` re-creates
// the state in the same object. This pins that a reset Game is field-for-field what a freshly
// constructed Game is, so a second load cannot inherit anything from the previous game.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { Game } from "../src/core/Game.js";
import { Table } from "../src/core/Table.js";

/** Minimal services: the tables a fresh Game reads, nothing that needs game data. */
function makeServices() {
	const tables = new Map([
		["restmov", new Table("2DA V1.0\n*\nREST DAY NIGHT\nA A B\nB A B")],
		["mastarea", new Table("2DA V1.0\n*\nAR0600\nAR0700")],
		["npclevel", new Table("2DA V1.0\n*\nLEVEL\n1")],
	]);
	return {
		hasFeature: () => false,
		loadTable: (name) => tables.get(name) ?? null,
		getDictionary: () => 0,
	};
}

/** A comparable description of the fields a fresh Game carries. */
function snapshot(game) {
	const out = new Map();
	for (const key of Object.keys(game)) {
		const value = game[key];
		if (key === "globalID") continue; // the process-wide handle, kept on purpose
		if (value === null || typeof value !== "object") out.set(key, value);
		else if (Array.isArray(value)) out.set(key, `array(${value.length})`);
		else if (value instanceof Set) out.set(key, `set(${value.size})`);
		else if (value instanceof Map) out.set(key, `map(${value.size})`);
		else out.set(key, value?.constructor?.name ?? typeof value);
	}
	return out;
}

test("Game#reset re-creates every field a freshly constructed Game has", () => {
	const services = makeServices();
	const live = new Game({ ...services });
	// dirty the game the way a session does
	live.addNPC({ InParty: 0, Selected: 0, setPersistent() {} });
	live.maps.push({ id: "map" });
	live.pcs.push({ InParty: 1 });
	live.locals.set("CHAPTER", 3);
	live.gameTime = 12345;
	live.reputation = 17;
	live.partyGold = 999;
	live.setMasterArea("AR0700");
	live.setScriptName("DIRTY");
	live.actionQueue.push({ actionID: 1 });
	live.overHead?.setText?.("stale");

	const fresh = new Game({ ...services });
	live.reset();

	assert.deepEqual(snapshot(live), snapshot(fresh), "the field set matches a fresh Game");
	// the behaviour that matters: nothing of the previous game survives
	assert.equal(live.pcs.length, 0, "party roster cleared");
	assert.equal(live.npcs.length, 0, "NPC roster cleared");
	assert.equal(live.maps.length, 0, "map list cleared");
	assert.equal(live.gameTime, 0, "the clock restarts");
	assert.equal(live.partyGold, 0);
	assert.equal(live.reputation, 0);
	assert.equal(live.locals.find("CHAPTER"), undefined, "GAM globals cleared");
	assert.equal(live.getScriptName(), "", "the script name is unset again");
	assert.equal(live.actionQueue.length, 0, "the action queue is empty");
	assert.ok(live.masterAreas.size >= 1, "mastarea.2da is read again");
});

test("Game#reset keeps the object identity every service and actor holds", () => {
	const services = makeServices();
	const game = new Game({ ...services });
	const same = game;
	game.reset();
	assert.equal(same, game, "reset is in place — the reference never changes");
	assert.equal(game.Type, ScriptableType.ST_GLOBAL, "the Scriptable half is re-initialized");
	assert.ok(game.globalID > 0, "the process-wide handle is kept (Scriptable.cpp:29)");
	assert.ok(Array.isArray(game.Scripts) && game.Scripts.every((s) => s === null));
	assert.ok(game.weather, "the weather system is rebuilt");
	assert.ok(game.journal, "the journal is rebuilt");
});
