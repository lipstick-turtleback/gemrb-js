// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { AF_CHASE } from "../src/core/GameScript/ScriptFlags.js";
import { DF_FREEZE_SCRIPTS, DF_IN_DIALOG } from "../src/core/GUI/GameControlDefs.js";
import { PORTAL_TRAVEL, TRAP } from "../src/core/Scriptable/Scriptable.js";
import {
	Actor,
	AreaMap,
	Game,
	GFFlags,
	IE,
	IE_ANI,
	IF,
	MovementState,
	Point,
	Scriptable,
	ScriptableType,
} from "../src/index.js";

function addActor(map, name, y, options = {}) {
	const actor = new Actor(options);
	actor.setScriptName(name);
	actor.Pos = new Point(0, y);
	map.addActor(actor, true);
	return actor;
}

test("area activation samples PCs before queue generation and checks freeze after area actions", () => {
	const trace = [];
	let flags = 0;
	const game = new Game({ gameControl: { getDialogueFlags: () => flags } });
	const ordinary = new AreaMap("normal");
	const npc = addActor(ordinary, "npc", 0);
	npc.activate();
	ordinary.updateScripts(game);
	assert.equal(ordinary.Ticks, 0);
	assert.equal(npc.Ticks, 0);
	assert.deepEqual(ordinary.runQueue, [npc]);

	const master = new AreaMap("master", null, { masterArea: true });
	master.processActions = () => trace.push("master actions");
	master.updateScripts(game);
	assert.deepEqual(trace, []);
	addActor(master, "npc", 0).activate();
	master.updateScripts(game);
	assert.deepEqual(trace, ["master actions"]);
	assert.equal(master.Ticks, 0);

	const pc = addActor(ordinary, "pc", 0, { InParty: 1 });
	pc.activate();
	ordinary.processActions = () => {
		flags = DF_FREEZE_SCRIPTS;
	};
	ordinary.updateScripts(game);
	assert.equal(ordinary.Ticks, 1);
	assert.equal(pc.Ticks, 0);
	assert.equal(npc.Ticks, 0);
});

test("queues honor schedules, visibility, display stances, and inactive check cadence", () => {
	const trace = [];
	const game = new Game();
	game.gameTime = game.time.hour_size;
	const map = new AreaMap("area", null, {
		isVisible: (pos) => pos.y < 30,
		autopause: (flag, actor) =>
			flag === 7 /* AUTOPAUSE.ENEMY */ && trace.push(["pause", actor.getScriptName()]),
	});
	// Map::ActorSpottedByPlayer (Map.cpp:1666) is a map method: record its calls
	map.actorSpottedByPlayer = (actor) => trace.push(["spotted", actor.getScriptName()]);
	const visible = addActor(map, "visible", 10);
	visible.setBase(IE.IE_EA, IE.EA_ENEMY);
	const scheduledOut = addActor(map, "out", 20, { appearance: 0 });
	scheduledOut.activate();
	scheduledOut.setBase(IE.IE_EA, IE.EA_ENEMY);
	const hidden = addActor(map, "hidden", 40);
	const display = addActor(map, "display", 50);
	display.setStanceDirect(IE_ANI.DIE);
	const idle = addActor(map, "idle", 60, { appearance: 0 });
	idle.InternalFlags |= IF.ACTIVE | IF.IDLE;
	idle.setStanceDirect(IE_ANI.TWITCH);

	map.generateQueues(game);
	map.sortQueues();
	assert.deepEqual(map.runQueue, [visible]);
	assert.deepEqual(map.displayQueue, [idle, display]);
	assert.deepEqual(trace, [
		["pause", "out"],
		["spotted", "visible"],
		["pause", "visible"],
	]);
	assert.equal(map.hostilesVisible, true);
	map.generateQueues(game);
	assert.deepEqual(map.runQueue, [visible]);
	map.generateQueues(game);
	map.sortQueues();
	assert.deepEqual(map.runQueue, [hidden, visible]);
	assert.ok(hidden.InternalFlags & IF.ACTIVE);
	assert.equal(trace.length, 3);
});

test("the game runs actors from the original queue in ascending Y and skips movers and time-stopped actors", () => {
	const trace = [];
	const game = new Game();
	const map = new AreaMap("area", null, {
		updateActorState: (actor) => trace.push(["state", actor.getScriptName()]),
	});
	game.addMap(map);
	const fx = (name) => ({ cleanup: () => trace.push(["cleanup", name]) });
	const pc = addActor(map, "pc", 30, { InParty: 1, fxqueue: fx("pc") });
	game.pcs.push(pc);
	const frozen = addActor(map, "frozen", 20, { fxqueue: fx("frozen") });
	const immune = addActor(map, "immune", 10, { fxqueue: fx("immune") });
	immune.setBase(IE.IE_DISABLETIMESTOP, 1);
	const gone = addActor(map, "gone", 5, { fxqueue: fx("gone") });
	const dead = addActor(map, "dead", 0, { fxqueue: fx("dead") });
	dead.setStanceDirect(IE_ANI.TWITCH);
	for (const actor of [pc, frozen, immune, gone]) {
		actor.activate();
		actor.processActions = () => trace.push(["actor", actor.getScriptName()]);
	}
	map.processActions = () => {
		gone.setMap(null);
		addActor(map, "added", 1).activate();
	};
	game.timeStop(pc, 10);
	game.updateScripts();
	assert.deepEqual(trace, [
		["cleanup", "immune"],
		["actor", "immune"],
		["state", "immune"],
		["cleanup", "pc"],
		["actor", "pc"],
		["state", "pc"],
		["cleanup", "dead"],
	]);
	assert.equal(map.runQueue.at(-1).getScriptName(), "added");
	game.gameTime = 10;
	game.updateScripts();
	assert.equal(game.timestopper, null);
	assert.equal(frozen.Ticks, 1);
	assert.equal(dead.Ticks, 0);
});

test("helpless cleanup precedes script suppression, with overrides and the IWD2 keg exception", () => {
	const game = new Game();
	const map = new AreaMap("area", null, { hasFeature: (flag) => flag === GFFlags.RULES_3ED });
	const pc = addActor(map, "pc", 0, { InParty: 1 });
	pc.activate();
	const keg = addActor(map, "keg", 2);
	keg.activate();
	for (const actor of [pc, keg]) actor.setBase(IE.IE_STATE_ID, IE.STATE_HELPLESS);
	pc.InternalFlags |= IF.JUSTDIED;
	keg.setBase(IE.IE_RACE, 190);
	let cleanups = 0;
	pc.fxqueue = { cleanup: () => cleanups++ };
	map.updateScripts(game);
	assert.equal(pc.Ticks, 0);
	assert.equal(pc.InternalFlags & IF.JUSTDIED, 0);
	assert.equal(keg.Ticks, 1);
	assert.equal(cleanups, 1);
	game.stateOverrideTime = 1;
	map.updateScripts(game);
	assert.equal(pc.Ticks, 1);
	game.stateOverrideTime = 0;
	pc.fxqueue.cleanup = () => pc.setBase(IE.IE_STATE_ID, 0);
	map.updateScripts(game);
	assert.equal(pc.Ticks, 2);
});

test("one that dies asleep gets its turn, and what it was about to do is forgotten (SLEEPDEATH-1)", () => {
	const game = new Game();
	const map = new AreaMap("area", null, {});
	addActor(map, "pc", 0, { InParty: 1 }).activate();
	const sleeper = addActor(map, "sleeper", 2);
	sleeper.activate();
	sleeper.setBase(IE.IE_STATE_ID, IE.STATE_HELPLESS);
	let forgotten = 0;
	sleeper.clearActions = (...only) => {
		if (!only.length) forgotten++;
	};
	map.updateScripts(game);
	assert.deepEqual(
		[sleeper.Ticks, forgotten],
		[0, 0],
		"asleep it does nothing, and keeps its orders",
	);
	sleeper.InternalFlags |= IF.REALLYDIED | IF.JUSTDIED;
	map.updateScripts(game);
	assert.deepEqual([sleeper.Ticks, forgotten], [1, 1], "killed in its sleep: its script runs");
	sleeper.InternalFlags &= ~IF.JUSTDIED;
	map.updateScripts(game);
	assert.deepEqual([sleeper.Ticks, forgotten], [2, 1], "what the script ordered is carried out");
	sleeper.setBase(IE.IE_STATE_ID, IE.STATE_HELPLESS | IE.STATE_DEAD);
	map.updateScripts(game);
	assert.equal(sleeper.Ticks, 2, "a body does nothing");
});

test("region updates follow doors and containers, with portal, trap and travel gates", () => {
	const trace = [];
	let flags = DF_IN_DIALOG;
	const game = new Game({ gameControl: { getDialogueFlags: () => flags } });
	const makeObject = (name, type) => {
		const entity = new Scriptable(type);
		entity.setScriptName(name);
		entity.processActions = () => trace.push(name);
		entity.entered = () => {
			trace.push(`enter ${name}`);
			return true;
		};
		return entity;
	};
	const door = makeObject("door", ScriptableType.ST_DOOR);
	const container = makeObject("container", ScriptableType.ST_CONTAINER);
	const trigger = makeObject("trigger", ScriptableType.ST_TRIGGER);
	const trap = makeObject("trap", ScriptableType.ST_PROXIMITY);
	const inactive = makeObject("inactive", ScriptableType.ST_PROXIMITY);
	const travel = makeObject("travel", ScriptableType.ST_TRAVEL);
	inactive.Flags = TRAP.DEACTIVATED;
	travel.checkTravel = () => 1; // CT_ACTIVE
	travel.Destination = "other";
	travel.isPortal = () => true;
	travel.Trapped = PORTAL_TRAVEL;
	const map = new AreaMap(
		"area",
		{
			getDoors: () => [door],
			getContainers: () => [container],
			getInfoPoints: () => [trigger, trap, inactive, travel],
		},
		{
			// Map.cpp:619–622 core->GetAudioPlayback().Play(EnterWav) and :623–625
			// DisplayConstantString(DialogNoAreaMove)
			playSound: () => trace.push("sound"),
			displaymsg: { displayConstantString: () => trace.push("dialog") },
		},
	);
	map.updateSpawns = () => trace.push("spawns");
	map.moveToNewArea = () => trace.push("exit");
	// Map.cpp:569–571 — the phase calls Map::DrawPortal(ip, Trapped & PORTAL_TRAVEL)
	map.drawPortal = (ip, enable) => trace.push(["portal", enable, ip === travel]);
	const pc = addActor(map, "pc", 0, { InParty: 1 });
	pc.activate();
	pc.useExit(travel.getGlobalID());
	map.updateScripts(game);
	assert.deepEqual(trace, [
		"door",
		"container",
		"trigger",
		"enter trap",
		"sound",
		"trap",
		["portal", PORTAL_TRAVEL, true],
		"dialog",
		"travel",
		"spawns",
	]);
	assert.equal(pc.InTrap, 2);
	assert.ok(pc.InternalFlags & IF.INTRAP);
	flags = 0;
	trace.length = 0;
	map.updateScripts(game);
	assert.deepEqual(trace.slice(-5), [
		["portal", PORTAL_TRAVEL, true],
		"enter travel",
		"exit",
		"travel",
		"spawns",
	]);
	pc.useExit(0);
	assert.equal(pc.UsedExit, "travel");
	assert.equal(pc.cannotPassEntrance(travel.getGlobalID()), true);
});

test("REF096-2: only backoff expiry replans, even after 12 stationary cutscene steps", () => {
	const trace = [];
	const game = new Game({ gameControl: { inCutSceneMode: () => true } });
	const map = new AreaMap("area", null, {
		walkToFromNewPath: (_, pos) => trace.push(["path", pos.x]),
		doStep: (_, speed, time) => trace.push(["step", speed, time]),
		applyNPCBump: (_, duration) => trace.push(["bump", duration]),
	});
	const pc = addActor(map, "pc", 0, { InParty: 1 });
	pc.calculateSpeed = () => 4; // SetSpeed = CalculateSpeed (Actor.h:720)
	pc.setSpeed(false);
	pc.setBase(IE.IE_EA, IE.EA_PC);
	pc.activate();
	pc.Destination = new Point(100, 0);
	pc.setMovementState(MovementState.Moving);
	pc.randomBackoff = 1;
	addActor(map, "near", 2, { appearance: 1 });
	game.gameTime = game.time.hour_size;
	game.combatCounter = 1;
	game.Ticks = 12;
	map.updateScripts(game);
	assert.deepEqual(trace, [["path", 100]]);
	for (let tick = 0; tick < 12; tick++) {
		game.Ticks++;
		map.updateScripts(game);
	}
	assert.deepEqual(
		trace.slice(1),
		Array.from({ length: 12 }, (_, tick) => ["step", 4, 13 + tick]),
	);
	pc.setBase(IE.IE_STATE_ID, IE.STATE_SLEEP);
	assert.ok(pc.getBase(IE.IE_STATE_ID) & IE.STATE_CANTMOVE);
	map.doStepForActor(pc, 12);
	assert.equal(trace.length, 13);
	pc.setBase(IE.IE_STATE_ID, 0);
	pc.setBase(IE.IE_HELD, 1);
	map.doStepForActor(pc, 12);
	assert.equal(trace.length, 13);
});

test("CanFree protects extended party, exits, local chase targets, cutscene runners and limbo actors", () => {
	let runner;
	const game = new Game({
		getCutsceneRunner: () => runner,
		scriptRuntime: { actionFlags: { 7: AF_CHASE }, isSavedTrigger: () => false },
	});
	const map = new AreaMap("area");
	game.addMap(map);
	const actor = addActor(map, "npc", 0);
	actor.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	assert.equal(map.canFree(game), true);
	actor.setBase(IE.IE_EA, IE.EA_FAMILIAR);
	assert.equal(game.delMap(0, true), 1);
	assert.equal(game.maps.length, 1);
	actor.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	actor.useExit(12);
	assert.equal(map.canFree(game), false);
	actor.useExit(0);
	runner = actor;
	assert.equal(map.canFree(game), false);
	runner = null;
	actor.setBase(IE.IE_MC_FLAGS, IE.MC_LIMBO_CREATURE);
	assert.equal(map.canFree(game), false);
	actor.setBase(IE.IE_MC_FLAGS, 0);
	actor.CurrentAction = { actionID: 7 };
	actor.CurrentActionTarget = actor.getGlobalID();
	assert.equal(map.canFree(game), true);
	// A chase only protects the resident map when the resolved target is in the party.
	map.getActorByGlobalID = () => ({ InParty: 1 });
	assert.equal(map.canFree(game), false);
	map.getActorByGlobalID = () => null;
	game.delMap(0, true);
	assert.equal(game.maps.length, 0);
});

test("queue generation stops and detaches actors flagged for cleanup", () => {
	const trace = [];
	const game = new Game();
	const map = new AreaMap("area", null, {
		leaveParty: () => trace.push("leave"),
	});
	// r1707: observe the map's own ClearSearchMapFor (Map.cpp:688–691) — the removed
	// `services.clearSearchMapFor` stand-in is no longer a call channel.
	const clear = map.clearSearchMapFor.bind(map);
	map.clearSearchMapFor = (actor) => {
		trace.push("clear");
		return clear(actor);
	};
	const actor = addActor(map, "doomed", 0, { InParty: 1 });
	actor.setMovementState(MovementState.Moving);
	actor.InternalFlags |= IF.CLEANUP;
	map.updateScripts(game);
	// RemoveActor clears (Map.cpp:2588) and SetMap(nullptr) clears the old area
	// again (Actor.cpp:5122) — faithful since the SetMap port (r926).
	assert.deepEqual(trace, ["leave", "clear", "clear"]);
	assert.equal(actor.getCurrentArea(), null);
	assert.equal(actor.inMove(), false);
	assert.equal(actor.AreaName, "");
	assert.equal(map.actors.length, 0);
	assert.equal(map.Ticks, 1);
});

test("UE-WR-3: with no gameControl seam the area tick reads core's stored control (Map.cpp:472, 3089)", async () => {
	const { setGameControl } = await import("../src/core/Interface.js");
	let flags = 0;
	let screen = 0;
	// The GameControl class itself: no facade inCutSceneMode, only the flag getters
	// Interface::InCutSceneMode reads (Interface.cpp:2457–2468).
	setGameControl({
		getDialogueFlags: () => flags,
		getScreenFlags: () => screen,
		inDialog: () => false,
	});
	try {
		const game = new Game();
		const map = new AreaMap("area");
		const pc = addActor(map, "pc", 0, { InParty: 1 });
		pc.activate();
		map.processActions = () => {
			flags = DF_FREEZE_SCRIPTS;
		};
		map.updateScripts(game);
		assert.equal(pc.Ticks, 0, "frozen scripts stop the tick after the area actions");

		const { ScreenFlags } = await import("../src/core/GUI/GameControlDefs.js");
		screen = 1 << ScreenFlags.Cutscene;
		map.visibleBitmap = new Uint8Array([1, 1]);
		map.updateFog();
		assert.deepEqual([...map.visibleBitmap], [1, 1], "a cutscene keeps the visible bitmap");
		screen = 0;
		map.updateFog();
		assert.deepEqual([...map.visibleBitmap], [0, 0]);
	} finally {
		setGameControl(null);
	}
});
