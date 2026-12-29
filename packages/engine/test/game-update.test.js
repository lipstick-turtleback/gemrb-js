// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	DF_FREEZE_SCRIPTS,
	DF_IN_CONTAINER,
	DF_IN_DIALOG,
} from "../src/core/GUI/GameControlDefs.js";
import { Actor, AreaMap, Game, GFFlags, IE, IF, Inventory, ProtagonistMode } from "../src/index.js";

test("party diagnostics report roster changes once and stay quiet during idle ticks", () => {
	const events = [];
	const game = new Game({ onDebugEvent: (event) => events.push(event) });
	const actor = new Actor();
	actor.inventory = new Inventory(); // the creature inventory (Actor.cpp:267–270)
	actor.inventory.setSlotCount(39);
	game.addNPC(actor);
	game.joinParty(actor);
	game.joinParty(actor);
	game.leaveParty(actor);
	game.leaveParty(actor);
	for (let i = 0; i < 5; i++) game.updateScripts();
	assert.deepEqual(events, [
		{ type: "party-joined", actor, slot: 1 },
		{ type: "party-left", actor },
	]);
});

test("world script pass updates the game, drains paths, and visits maps added during the pass", () => {
	const trace = [];
	const game = new Game({
		pathFinderScheduler: {
			drainCompletedPathsEarly: () => trace.push(["drain", game.Ticks, game.partyAttack]),
			sync: (maps) => trace.push(["sync", ...maps.map((map) => map.getScriptRef())]),
		},
	});
	const first = new AreaMap("first");
	const second = new AreaMap("second");
	// Map::CanFree keeps both areas; Game::ChangeSong reaches the current area's
	// PlayAreaSong (Game.cpp:2335–2358)
	first.canFree = () => false;
	second.canFree = () => false;
	first.playAreaSong = (...args) => trace.push(["song", ...args]);
	game.pcs.push(new Actor());
	game.addMap(first);
	game.getMap("first", true);
	trace.length = 0; // SetCurrentMap's own ChangeSong (Game.cpp:2335–2358)
	game.partyAttack = true;
	game.stateOverrideTime = 2;
	game.banterBlockTime = 1;
	first.updateScripts = (currentGame) => {
		assert.equal(currentGame, game);
		trace.push(["first", game.partyAttack]);
		game.addMap(second);
	};
	second.updateScripts = () => {
		trace.push(["second", game.banterBlockTime]);
		game.partyAttack = true;
	};
	game.setTimedEvent(() => trace.push(["event", game.stateOverrideTime, game.banterBlockTime]), 0);

	game.updateScripts();

	assert.deepEqual(trace, [
		["drain", 1, true],
		["first", false],
		["second", 1],
		["song", 3 /* AreaSong::Battle */, false, true],
		["sync", "first", "second"],
		["event", 1, 0],
	]);
	assert.equal(game.combatCounter, 150);
	assert.equal(game.eventHandler, null);
	assert.equal(game.eventTimer, -1);
});

test("combat transitions and accumulated silent ticks drive song changes", () => {
	let playing = false;
	const songs = [];
	const game = new Game({
		// core->GetMusicMgr()->IsPlaying() (Game.cpp:1585)
		getMusicMgr: () => ({ isPlaying: () => playing }),
	});
	game.time = Object.assign(Object.create(game.time), { round_size: 2 });
	const map = new AreaMap("area");
	game.addMap(map);
	game.getMap("area", true); // before the hook: skip SetCurrentMap's own ChangeSong
	map.playAreaSong = (song, always, force) => songs.push([always, force, song]);
	game.pcs.push(new Actor());
	game.updateScripts();
	playing = true;
	game.updateScripts();
	playing = false;
	assert.deepEqual(songs, []);

	map.updateScripts = () => {
		game.partyAttack = true;
	};
	game.updateScripts();
	assert.equal(game.combatCounter, 150);
	map.updateScripts = () => {};
	game.combatCounter = 2;
	game.updateScripts();
	assert.equal(game.combatCounter, 1);
	// a second battle-song request while still in combat is swallowed by the
	// function-static BattleSong counter (Game.cpp:2338–2357)
	assert.deepEqual(songs, [[false, true, 3]]);
	game.updateScripts();
	assert.equal(game.combatCounter, 0);
	assert.deepEqual(songs, [
		[false, true, 3],
		[false, false, 0xffff],
	]);
	game.updateScripts();
	assert.equal(songs.length, 2);
});

test("area eviction preserves the current map and keeps the forward-index pass after removal", () => {
	const trace = [];
	// the map's own INISpawn / CanFree / PurgeArea (Game.cpp:804), inside DelMap (Game.cpp:750–813)
	const traced = (name) => {
		const map = new AreaMap(name);
		map.INISpawn = { exitSpawn: () => trace.push(["exit", name]) };
		map.canFree = () => (trace.push(["can free", name]), true);
		map.purgeArea = (items) => trace.push(["purge", name, items]);
		return map;
	};
	const game = new Game({
		swapOutArea: (map) => trace.push(["swap", map.getScriptRef()]),
		pathFinderScheduler: {
			onMapDeletion: (map) => trace.push(["delete", map.getScriptRef()]),
			sync: (maps) => trace.push(["sync", ...maps.map((map) => map.getScriptRef())]),
		},
	});
	game.setMasterArea("master");
	for (const name of ["master", "away", "skipped", "active"]) game.addMap(traced(name));
	game.getMap("active", true);
	game.pcs.push(new Actor());

	game.updateScripts();

	assert.deepEqual(trace, [
		["exit", "master"],
		["exit", "away"],
		["can free", "away"],
		["purge", "away", false],
		["swap", "away"],
		["delete", "away"],
		["sync", "master", "skipped", "active"],
	]);
	assert.equal(game.anotherArea, "active");
	assert.equal(game.mapIndex, 2);
	assert.equal(game.getCurrentArea(), game.getMap(2));
	assert.equal(game.delMap(2, true), -1);
});

test("DelMap calls exit spawn before its size gate and preserves an area that cannot be freed", () => {
	const trace = [];
	let canFree = false;
	const game = new Game();
	const away = new AreaMap("away");
	away.INISpawn = { exitSpawn: () => trace.push("exit") };
	away.canFree = () => canFree;
	away.purgeArea = () => trace.push("purge");
	game.addMap(away);
	assert.equal(game.delMap(0), 0);
	assert.equal(game.delMap(0, true), 1);
	assert.equal(game.maps.length, 1);
	assert.deepEqual(trace, ["exit", "exit"]);
	canFree = true;
	assert.equal(game.delMap(0, true), 1);
	assert.equal(game.maps.length, 0);
	assert.deepEqual(trace, ["exit", "exit", "exit", "purge"]);
});

test("eviction repositions resident familiars except those running EscapeArea", () => {
	const moved = [];
	const game = new Game();
	const map = new AreaMap("away");
	map.canFree = () => true;
	game.addMap(map);
	const pc = new Actor();
	game.pcs.push(pc);
	const familiar = new Actor();
	const escaping = new Actor();
	const mapless = new Actor();
	for (const actor of [familiar, escaping, mapless]) {
		actor.setBase(IE.IE_EA, IE.EA_FAMILIAR);
		actor.setPosition = (pos, jump) => moved.push([actor, pos, jump]); // Game.cpp:793
	}
	familiar.setMap(map);
	escaping.setMap(map);
	escaping.CurrentAction = { actionID: 108 };
	game.npcs.push(familiar, escaping, mapless);

	game.delMap(0, true);

	assert.deepEqual(moved, [[familiar, pc.Pos, true]]);
});

test("timed events fire on the zero-count pass before game-over and suppress party reform on death", () => {
	const trace = [];
	const game = new Game({
		gameControl: { getDialogueFlags: () => 0 },
		// core->GetGUIScriptEngine()->RunFunction (Game.cpp:1666,1673)
		guiScriptEngine: {
			runFunction: (module, fn) =>
				trace.push(module === "GUIWORLD" && fn === "DeathWindow" ? "death" : `${module}.${fn}`),
		},
		toggleViewsEnabled: (...args) => trace.push(args),
	});
	assert.equal(game.everyoneDead(), true);
	const pc = new Actor();
	game.pcs.push(pc);
	game.setTimedEvent(() => {
		trace.push("event");
		pc.InternalFlags |= IF.JUSTDIED;
		game.pcs.push(new Actor());
	}, 1);
	game.setPartySize(1);
	game.updateScripts();
	assert.deepEqual(trace, []);
	assert.equal(game.eventTimer, 0);
	game.updateScripts();
	assert.deepEqual(trace, ["event", "death", [false, "NOT_DLG"]]);
	assert.equal(game.protagonistMode, ProtagonistMode.No);
	assert.equal(game.partySizeLimit, 1);
});

test("an area whose script handles the defeat holds the game over; GameOver names its own text", () => {
	const calls = [];
	const game = new Game({
		gameControl: { getDialogueFlags: () => 0 },
		guiScriptEngine: { runFunction: (...args) => calls.push(args) },
	});
	const pc = new Actor();
	pc.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	game.pcs.push(pc);
	game.setProtagonistMode(ProtagonistMode.Team);
	game.scriptedDefeatArea = "OH8000";
	game.currentArea = "oh8000";
	game.updateScripts();
	assert.deepEqual(calls, [], "OH8000.BCS carries the fallen party off itself");
	assert.equal(game.protagonistMode, ProtagonistMode.Team);
	game.currentArea = "OH8100";
	game.updateScripts();
	assert.deepEqual(calls, [["GUIWORLD", "DeathWindow", []]], "anywhere else a wipe ends the game");
	game.gameOver(103098);
	assert.deepEqual(calls.at(-1), ["GUIWORLD", "DeathWindow", [103098]]);
});

test("party overflow waits for clear dialogue flags and disarms before opening reform", () => {
	let flags;
	const limits = [];
	const game = new Game({
		gameControl: { getDialogueFlags: () => flags },
		guiScriptEngine: {
			runFunction: (module, fn) => {
				if (module === "PartyReform" && fn === "OpenReformPartyWindow")
					limits.push(game.partySizeLimit);
			},
		},
	});
	game.pcs.push(new Actor(), new Actor());
	game.setPartySize(1);
	game.setPartySize(-1);
	for (const blocked of [DF_IN_DIALOG, DF_IN_CONTAINER, DF_FREEZE_SCRIPTS]) {
		flags = blocked;
		game.updateScripts();
	}
	assert.deepEqual(limits, []);
	flags = 0;
	game.updateScripts();
	game.updateScripts();
	assert.deepEqual(limits, [0]);
	assert.equal(new Game().partyOverflow(), false);
});

test("team death uses the no-save states, and PST mode can respawn Nameless", () => {
	const respawns = [];
	const game = new Game({
		hasFeature: (flag) => flag === GFFlags.PST_STATE_FLAGS,
	});
	const pc = new Actor();
	const other = new Actor();
	const map = new AreaMap("area");
	map.INISpawn = { respawnNameless: () => respawns.push(map) }; // Game.cpp:1557–1559
	game.setMap(map);
	game.pcs.push(pc, other);
	game.setProtagonistMode(ProtagonistMode.Team);
	pc.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	other.InternalFlags |= IF.JUSTDIED;
	assert.equal(game.everyoneDead(), false);
	other.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	assert.equal(game.everyoneDead(), true);
	game.setProtagonistMode(ProtagonistMode.No);
	assert.equal(game.everyoneDead(), false);
	assert.deepEqual(respawns, [map]);
});

test("time stop exempts its caster and immune actors and uses a strict expiry boundary", () => {
	const game = new Game();
	const caster = new Actor();
	const target = new Actor();
	const immune = new Actor();
	immune.setBase(IE.IE_DISABLETIMESTOP, 1);
	assert.equal(game.timeStoppedFor(target), false);
	game.gameTime = 8;
	game.timeStop(caster, 10);
	assert.equal(game.timeStoppedFor(caster), false);
	assert.equal(game.timeStoppedFor(immune), false);
	assert.equal(game.timeStoppedFor(target), true);
	assert.equal(game.isTimestopActive(), true);
	assert.equal(game.remainingTimestop(), 2);
	game.gameTime = 10;
	assert.equal(game.isTimestopActive(), false);
	assert.equal(game.remainingTimestop(), 0);
	assert.equal(game.timeStoppedFor(target), true);
	game.gameTime++;
	assert.equal(game.remainingTimestop(), 0);
});

test("a kept timed event survives a replacement until it fires (Game.cpp:1653–1659,1678–1693)", () => {
	const game = new Game();
	const fired = [];
	game.setTimedEvent(() => fired.push(game.timedEventKept()), 0, true);
	game.setTimedEvent(() => fired.push("replaced"), 1);
	assert.equal(game.timedEventKept(), true);
	game.updateScripts();
	assert.deepEqual(fired, [false]);
	game.setTimedEvent(() => fired.push("later"), 0);
	game.updateScripts();
	assert.deepEqual(fired, [false, "later"]);
});

test("map entry removes only expired nonpersistent corpses with a removal time (Map.cpp:2006–2025)", () => {
	const game = new Game();
	game.gameTime = 10;
	const area = new AreaMap("first");
	game.addMap(area);
	const add = (time, state = IE.STATE_DEAD, flags = 0, persistent = false) => {
		const actor = new Actor();
		actor.Modified[IE.IE_STATE_ID] = state;
		actor.Modified[IE.IE_MC_FLAGS] = flags;
		actor.Timers.removalTime = time;
		actor.persistent = () => persistent;
		area.actors.push(actor);
		return actor;
	};
	const kept = [
		add(0),
		add(11),
		add(1, IE.STATE_PETRIFIED),
		add(1, IE.STATE_DEAD, IE.MC_KEEP_CORPSE),
		add(1, IE.STATE_DEAD, 0, true),
	];
	add(10);
	add(1);
	area.removeExpiredCorpses();
	assert.equal(area.actors.length, kept.length);
	for (const [i, actor] of kept.entries()) assert.ok(area.actors[i] === actor);
});
