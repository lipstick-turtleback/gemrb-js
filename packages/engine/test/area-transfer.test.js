// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	flushLogs,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { moveBetweenAreasCore } from "../src/core/GameScript/GSUtils.js";
import { ACTION_DEFERRED } from "../src/core/GameScript/ScriptFlags.js";
import { travelActionLinks } from "../src/core/GameScript/TravelLinks.js";
import { setConfig } from "../src/core/Interface.js";
import { CT, TRAVEL_PARTY } from "../src/core/Scriptable/Scriptable.js";
import {
	Actor,
	ADIRF,
	AreaMap,
	DNJ,
	Game,
	GFFlags,
	IE,
	IE_ANI,
	IF,
	initializeIEScript,
	MovementState,
	Orient,
	Point,
	ScriptRuntime,
	SearchmapPoint,
	Table,
	TileMap,
	WMP_ENTRY,
	WMPAreaEntry,
	WorldMap,
} from "../src/index.js";
import { createMovement } from "../src/plugins/GUIScript/GUIScript.js";

let logSink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner !== "Map") return;
		if (msg.level === LogLevel.ERROR) logSink?.push("error");
		else if (msg.level === LogLevel.WARNING) logSink?.push("warning");
	},
	flush() {},
});

const handlers = Object.fromEntries(travelActionLinks.map(([name, handler]) => [name, handler]));
const actorAt = (map, party = 0) => {
	const actor = new Actor({ InParty: party });
	actor.setPos(new Point(110, 110));
	actor.activate();
	map.addActor(actor, true);
	return actor;
};

test("unavailable exit is reported once while repeated entry attempts continue", () => {
	const events = [];
	const map = new AreaMap("AR1000", new TileMap(), { onDebugEvent: (event) => events.push(event) });
	const game = new Game();
	const actor = actorAt(map, 1);
	for (let i = 0; i < 20; i++) map.moveToNewArea("AR2000", "Gate", 0, CT.WHOLE, actor, game);
	assert.equal(events.length, 1);
	assert.equal(events[0].type, "travel-unavailable");
	assert.equal(events[0].area, "AR2000");
	assert.equal(actor.getCurrentArea(), map);
});

test("scripted transfers report a failed load and a real area change, but not same-area placement", () => {
	const events = [];
	const source = new AreaMap("AR1000", new TileMap(), {
		onDebugEvent: (event) => events.push(event),
	});
	const destination = new AreaMap("AR2000", new TileMap());
	const game = new Game();
	game.addMap(source);
	const actor = actorAt(source, 1);
	assert.equal(moveBetweenAreasCore(game, actor, "AR2000", new Point(32, 24), -1, false), false);
	assert.deepEqual(events, [{ type: "script-travel-failed", actor, area: "AR2000" }]);
	game.addMap(destination);
	assert.equal(moveBetweenAreasCore(game, actor, "AR2000", new Point(32, 24), -1, false), true);
	assert.deepEqual(events[1], { type: "actor-area-changed", actor, source, destination });
	assert.equal(moveBetweenAreasCore(game, actor, "AR2000", new Point(40, 24), -1, false), true);
	assert.equal(events.length, 2);
});

for (const [kind, party] of [
	["persistent", 1],
	["area-local", 0],
]) {
	test(`${kind} actors retain their scripted travel and subsequent actions on a cache miss`, () => {
		const events = [];
		let state = "pending";
		const game = new Game({ prepareScriptTravel: () => state });
		const source = new AreaMap("AR1000", new TileMap(), {
			onDebugEvent: (event) => events.push(event),
		});
		const destination = new AreaMap("AR2000", new TileMap());
		game.addMap(source);
		const actor = actorAt(source, party);
		if (party) game.pcs.push(actor);
		assert.equal(actor.persistent(), Boolean(party));
		const calls = [];
		const runtime = new ScriptRuntime({
			variables: { game },
			actions: { 1: handlers.leavearealua, 2: () => calls.push("after") },
			actionFlags: { 1: 0, 2: 0 },
			onDebugEvent: (event) => events.push(event),
		});
		const action = {
			actionID: 1,
			flags: 0,
			objects: [null, null, null],
			string0Parameter: "AR2000",
			string1Parameter: "GATE",
			pointParameter: new Point(32, 24),
			int0Parameter: -1,
		};
		actor.actionQueue.push(action, { actionID: 2, flags: 0, objects: [null, null, null] });
		for (let i = 0; i < 5; i++) actor.processActions(runtime);
		assert.equal(actor.CurrentAction, action);
		assert.equal(actor.getCurrentArea(), source);
		assert.equal(game.loadMos, "");
		assert.deepEqual(calls, []);
		assert.equal(events.filter((event) => event.type === "script-action").length, 1);
		game.addMap(destination);
		state = "ready";
		actor.processActions(runtime);
		assert.equal(actor.getCurrentArea(), destination);
		assert.equal(game.loadMos, "gate");
		assert.deepEqual(calls, ["after"]);
		assert.equal(actor.CurrentAction, null);
	});
}

test("failed preparation releases an area-local actor's fallback and reports the failure once", () => {
	const events = [];
	const game = new Game({ prepareScriptTravel: () => "failed" });
	const source = new AreaMap("AR1000", new TileMap(), {
		onDebugEvent: (event) => events.push(event),
	});
	game.addMap(source);
	const actor = actorAt(source);
	const calls = [];
	const runtime = new ScriptRuntime({
		variables: { game },
		actions: { 1: handlers.leavearealua, 2: () => calls.push("after") },
		actionFlags: { 1: 0, 2: 0 },
	});
	actor.actionQueue.push({
		actionID: 1,
		flags: 0,
		objects: [null, null, null],
		string0Parameter: "AR2000",
		string1Parameter: "",
		pointParameter: new Point(32, 24),
		int0Parameter: -1,
	});
	actor.actionQueue.push({ actionID: 2, flags: 0, objects: [null, null, null] });
	actor.processActions(runtime);
	assert.equal(actor.CurrentAction, null);
	assert.equal(actor.getCurrentArea(), source);
	assert.deepEqual(calls, ["after"]);
	assert.equal(events.filter((event) => event.type === "script-travel-failed").length, 1);
});

test("entry and overridden travel defer before changing parameters or moving the target", () => {
	const game = new Game({
		prepareScriptTravel: () => "pending",
		loadTable: () => new Table("2DA V1.0\n*\nGATE\nAR2000 45.54"),
	});
	const source = new AreaMap("AR1000", new TileMap());
	game.addMap(source);
	const sender = actorAt(source);
	const target = actorAt(source);
	const runtime = { variables: { game }, matching: { getScriptableFromObject: () => target } };
	const action = {
		string0Parameter: "AR2000",
		string1Parameter: "GATE",
		pointParameter: new Point(1, 2),
		int0Parameter: -1,
	};
	sender.CurrentAction = action;
	assert.equal(handlers.leavearealuaentry(sender, action, runtime), ACTION_DEFERRED);
	assert.equal(sender.CurrentAction, action);
	assert.equal(game.loadMos, "");
	assert.equal(action.string1Parameter, "GATE");
	assert.deepEqual(action.pointParameter, new Point(1, 2));
	assert.equal(handlers.forceleavearealua(sender, action, runtime), ACTION_DEFERRED);
	assert.equal(target.getCurrentArea(), source);
	const destination = new AreaMap("AR2000", new TileMap());
	game.addMap(destination);
	handlers.forceleavearealua(sender, action, runtime);
	assert.equal(target.getCurrentArea(), destination);
	handlers.leavearealuaentry(sender, action, runtime);
	assert.equal(sender.getCurrentArea(), destination);
	assert.deepEqual(sender.Pos, new Point(45, 54));
	assert.equal(sender.CurrentAction, null);
	assert.equal(game.loadMos, "gate");
});

test("MoveBetweenAreasEffect spawns one departure visual on the source map after preparation", () => {
	const game = new Game({ prepareScriptTravel: () => "pending" });
	const source = new AreaMap("AR1000", new TileMap());
	const destination = new AreaMap("AR2000", new TileMap());
	game.addMap(source);
	const actor = actorAt(source);
	const position = new Point(actor.Pos.x, actor.Pos.y);
	const visuals = [];
	source.addVVCell = (visual) => {
		assert.equal(actor.getCurrentArea(), source);
		visuals.push(visual);
	};
	const run = () =>
		handlers.movebetweenareaseffect(
			actor,
			{
				string0Parameter: "AR2000",
				string1Parameter: "DEPART",
				pointParameter: new Point(88, 90),
				int0Parameter: -1,
			},
			{
				variables: { game },
				gameData: {
					getScriptedAnimation(ref) {
						assert.equal(ref, "depart");
						return {
							playOnce() {},
							setPos(point) {
								this.Pos = point;
							},
						};
					},
				},
			},
		);
	for (let i = 0; i < 3; i++) assert.equal(run(), ACTION_DEFERRED);
	assert.deepEqual(visuals, []);
	game.addMap(destination);
	run();
	assert.equal(visuals.length, 1);
	assert.deepEqual(visuals[0].Pos, position);
	assert.equal(actor.getCurrentArea(), destination);
	assert.deepEqual(actor.Pos, new Point(88, 90));
});

test("MoveGlobal resumes a direct fallback without changing the target's facing", () => {
	let ready = false;
	const source = new AreaMap("AR1000", new TileMap());
	const destination = new AreaMap("AR2000", new TileMap());
	const game = new Game({
		loadMapResource: () => (ready ? destination : null),
		prepareScriptTravel: () => "pending",
	});
	game.addMap(source);
	const sender = actorAt(source, 1);
	const target = actorAt(source);
	target.setOrientation(Orient.E, false);
	const [, moveGlobal] = actionLinksBatch.find(([name]) => name === "moveglobal");
	const action = {
		resref0Parameter: "AR2000",
		pointParameter: new Point(44, 22),
	};
	const runtime = { matching: { game, getScriptableFromObject: () => target } };
	assert.equal(moveGlobal(sender, action, runtime), ACTION_DEFERRED);
	assert.equal(target.getCurrentArea(), source);
	ready = true;
	moveGlobal(sender, action, runtime);
	assert.equal(target.getCurrentArea(), destination);
	assert.deepEqual(target.Pos, new Point(44, 22));
	assert.equal(target.getOrientation(), Orient.E);
});

test("MoveGlobalsTo waits for a destination before moving any party or NPC", () => {
	let state = "pending";
	const requests = [];
	const game = new Game({
		prepareScriptTravel: (area, actor) => {
			requests.push([area, actor]);
			return state;
		},
	});
	const source = new AreaMap("AR1000", new TileMap());
	const destination = new AreaMap("AR2000", new TileMap());
	game.addMap(source);
	const pc1 = actorAt(source, 1);
	const pc2 = actorAt(source, 2);
	const npc = actorAt(source);
	game.pcs.push(pc1, pc2);
	game.npcs.push(npc);
	const [, moveGlobals] = actionLinksBatch.find(([name]) => name === "moveglobalsto");
	const calls = [];
	const runtime = new ScriptRuntime({
		matching: { game },
		actions: { 1: moveGlobals, 2: () => calls.push("after") },
		actionFlags: { 1: 0, 2: 0 },
	});
	const action = {
		actionID: 1,
		flags: 0,
		objects: [null, null, null],
		resref0Parameter: "AR1000",
		resref1Parameter: "AR2000",
		pointParameter: new Point(44, 22),
	};
	pc1.actionQueue.push(action, { actionID: 2, flags: 0, objects: [null, null, null] });
	pc1.processActions(runtime);
	assert.equal(pc1.CurrentAction, action);
	assert.deepEqual(requests, [["AR2000", pc2]]);
	assert.deepEqual(
		[pc1, pc2, npc].map((actor) => actor.getCurrentArea()),
		[source, source, source],
	);
	assert.deepEqual(calls, []);
	game.addMap(destination);
	state = "ready";
	pc1.processActions(runtime);
	assert.deepEqual(
		[pc1, pc2, npc].map((actor) => actor.getCurrentArea()),
		[destination, destination, destination],
	);
	assert.deepEqual(calls, ["after"]);
});

test("MoveGlobalsTo leaves an NPC-only destination unloaded", () => {
	const game = new Game({
		prepareScriptTravel: () => assert.fail("unexpected area preparation"),
		loadMapResource: () => assert.fail("unexpected area load"),
	});
	const source = new AreaMap("AR1000", new TileMap());
	game.addMap(source);
	const npc = actorAt(source);
	game.npcs.push(npc);
	const [, moveGlobals] = actionLinksBatch.find(([name]) => name === "moveglobalsto");
	moveGlobals(
		null,
		{
			resref0Parameter: "AR1000",
			resref1Parameter: "AR2000",
			pointParameter: new Point(44, 22),
		},
		{ matching: { game } },
	);
	assert.equal(npc.getCurrentArea(), null);
	assert.equal(npc.AreaName, "AR2000");
});

test("MoveGlobalsTo places an NPC in a destination at map index zero", () => {
	const game = new Game();
	const destination = new AreaMap("AR2000", new TileMap());
	const source = new AreaMap("AR1000", new TileMap());
	game.addMap(destination);
	game.addMap(source);
	const npc = actorAt(source);
	game.npcs.push(npc);
	const [, moveGlobals] = actionLinksBatch.find(([name]) => name === "moveglobalsto");
	moveGlobals(
		null,
		{
			resref0Parameter: "AR1000",
			resref1Parameter: "AR2000",
			pointParameter: new Point(44, 22),
		},
		{ matching: { game } },
	);
	assert.equal(npc.getCurrentArea(), destination);
});

for (const [name, locations] of [
	["restorepartylocations", "savedpositions"],
	["exitpocketplane", "planepositions"],
]) {
	test(`${name} waits for each saved destination before moving the party`, () => {
		const requests = [];
		const game = new Game({
			prepareScriptTravel: (area) => {
				requests.push(area);
				return "pending";
			},
		});
		const source = new AreaMap("AR1000", new TileMap());
		const first = new AreaMap("AR2000", new TileMap());
		const second = new AreaMap("AR3000", new TileMap());
		game.addMap(source);
		const pc1 = actorAt(source, 1);
		const pc2 = actorAt(source, 2);
		const pc3 = actorAt(source, 3);
		game.pcs.push(pc1, pc2, pc3);
		game[locations] = [
			{ area: "AR2000", x: 32, y: 24 },
			{ area: "AR3000", x: 64, y: 48 },
		];
		const familiar = actorAt(source);
		familiar.setBase(IE.IE_EA, IE.EA_FAMILIAR);
		game.npcs.push(familiar);
		const [, handler] = actionLinksBatch.find(([actionName]) => actionName === name);
		const runtime = { matching: { game } };
		assert.equal(handler(pc1, {}, runtime), ACTION_DEFERRED);
		game.addMap(first);
		assert.equal(handler(pc1, {}, runtime), ACTION_DEFERRED);
		assert.deepEqual(requests, ["AR2000", "AR3000"]);
		assert.deepEqual(
			[pc1, pc2, pc3, familiar].map((actor) => actor.getCurrentArea()),
			[source, source, source, source],
		);
		assert.equal(game[locations].length, 2);
		game.addMap(second);
		handler(pc1, {}, runtime);
		assert.deepEqual(
			[pc1, pc2, pc3].map((actor) => actor.getCurrentArea()),
			[first, second, second],
		);
		assert.equal(familiar.getCurrentArea(), name === "exitpocketplane" ? first : source);
		assert.equal(game[locations].length, name === "exitpocketplane" ? 2 : 0);
	});
}

test("TeleportParty waits for a familiar even when there are no party members", () => {
	const game = new Game({ prepareScriptTravel: () => "pending" });
	const source = new AreaMap("AR1000", new TileMap());
	const destination = new AreaMap("AR2000", new TileMap());
	game.addMap(source);
	const familiar = actorAt(source);
	familiar.setBase(IE.IE_EA, IE.EA_FAMILIAR);
	game.npcs.push(familiar);
	const [, teleport] = actionLinksBatch.find(([name]) => name === "teleportparty");
	const action = {
		resref0Parameter: "AR2000",
		pointParameter: new Point(44, 22),
		int0Parameter: -1,
	};
	const runtime = { matching: { game } };
	assert.equal(teleport(familiar, action, runtime), ACTION_DEFERRED);
	assert.equal(familiar.getCurrentArea(), source);
	game.addMap(destination);
	teleport(familiar, action, runtime);
	assert.equal(familiar.getCurrentArea(), destination);
});

test("entrances preserve the facing offset and fall back in compass-flag order", () => {
	const messages = [];
	const map = new AreaMap("ar2000", new TileMap({ XCellCount: 10, YCellCount: 8 }), {});
	// the Map's own Log calls (Map.cpp:287,313–316), not a services hook
	const savedLevel = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	logSink = messages;
	for (const [face, x] of [
		[Orient.N, 68],
		[Orient.S, 132],
		[Orient.W, 100],
		[Orient.E, 100],
	]) {
		const name = `gate${face}`;
		map.addEntrance(name, new Point(100, 120), face);
		assert.deepEqual(map.resolveEntrance(name, ADIRF.WEST), { pos: new Point(x, 120), face });
	}
	for (const [flags, x, y] of [
		[ADIRF.NORTH | ADIRF.EAST, 320, 64],
		[ADIRF.EAST, 640, 256],
		[ADIRF.SOUTH, 320, 448],
		[ADIRF.WEST, 0, 256],
		[ADIRF.CENTER, 320, 256],
		[0, 640, 512],
	]) {
		assert.deepEqual(map.resolveEntrance("", flags), { pos: new Point(x, y), face: -1 });
	}
	// the name scan is case-insensitive (Map.cpp:2568, ieVariable ==): "Gate8"
	// finds the stored gate entrance
	assert.deepEqual(map.resolveEntrance("Gate8", ADIRF.CENTER), {
		pos: new Point(68, 120),
		face: Orient.N,
	});
	// a genuinely missing name errors out and falls back to CENTER
	assert.deepEqual(map.resolveEntrance("GateXX", ADIRF.CENTER), {
		pos: new Point(320, 256),
		face: -1,
	});
	flushLogs();
	logSink = null;
	setMainLogLevel(savedLevel);
	assert.deepEqual(messages, ["warning", "error"]);
});

test("core transfer preserves actions and identity, adjusts the landing cell and keeps the current view", () => {
	const events = [];
	const worldMap = new WorldMap();
	const entry = new WMPAreaEntry();
	entry.AreaName = "AR2000";
	worldMap.area_entries.push(entry);
	const game = new Game({
		getWorldMap: () => worldMap,
		centerOnActor: (actor) => events.push(["center", actor]),
	});
	// r1707: the map's own search-map calls are observed instead of the removed
	// `services.clearSearchMapFor`/`blockSearchMapFor` stand-ins (Map.cpp:701–709 has
	// one unconditional limb each; the host seam never had a provider).
	const watchSearchMap = (map, label) => {
		const clear = map.clearSearchMapFor.bind(map);
		const block = map.blockSearchMapFor.bind(map);
		map.clearSearchMapFor = (actor) => {
			events.push([`${label} clear`, actor]);
			return clear(actor);
		};
		map.blockSearchMapFor = (actor) => {
			events.push([`${label} block`, actor]);
			return block(actor);
		};
	};
	const source = new AreaMap("AR1000", new TileMap(), {});
	watchSearchMap(source, "source");
	const dest = new AreaMap("AR2000", new TileMap(), {
		adjustPosition: (tile) => {
			tile.x++;
		},
	});
	watchSearchMap(dest, "dest");
	game.addMap(source);
	game.addMap(dest);
	game.getMap("AR1000", true);
	const pc = actorAt(source, 1);
	const id = pc.getGlobalID();
	pc.setMovementState(MovementState.Moving);
	pc.pathTries = 3;
	pc.actionQueue.push({ actionID: 99 });
	assert.equal(moveBetweenAreasCore(game, pc, "missing", new Point(32, 24), Orient.N, true), false);
	assert.equal(pc.getCurrentArea(), source);
	assert.equal(pc.inMove(), true);
	assert.equal(moveBetweenAreasCore(game, pc, "ar2000", new Point(33, 25), Orient.N, true), true);
	assert.equal(source.getActorByGlobalID(id), null);
	assert.equal(dest.getActorByGlobalID(id), pc);
	assert.equal(game.getCurrentArea(), source);
	assert.equal(pc.AreaName, "AR2000");
	assert.equal(pc.inMove(), false);
	assert.equal(pc.pathTries, 0);
	assert.equal(pc.getNextAction().actionID, 99);
	assert.equal(pc.getStance(), IE_ANI.READY);
	assert.equal(pc.getOrientation(), Orient.N);
	assert.deepEqual(pc.Pos, new Point(56, 30));
	assert.deepEqual(pc.SMPos, new SearchmapPoint(3, 2));
	assert.deepEqual(pc.Destination, pc.Pos);
	assert.equal(entry.getAreaStatus(), WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED);
	// Faithful sequence (Actor::SetMap, Actor.cpp:5080–5135): RemoveActor clears
	// (Map.cpp:2595), SetMap(nullptr) clears the old area again (:5084), and SetMap(dest)
	// returns early because IF_GOTAREA is already set (:5102) — no stamp there; then
	// setPosition's jump-adjust clear/clear/block and the party centering.
	// r1707: the source's BlockSearchMapFor is now visible too — before the seam removal
	// it fell into the `services.blockSearchMapFor?.()` limb with no provider and vanished.
	assert.deepEqual(
		events.map(([name]) => name),
		[
			"source block",
			"source clear",
			"source clear",
			"dest clear",
			"dest clear",
			"dest block",
			"center",
		],
	);
	pc.setBase(IE.IE_DONOTJUMP, DNJ.FIT);
	moveBetweenAreasCore(game, pc, "AR2000", new Point(33, 25), -1, true);
	assert.deepEqual(pc.Pos, new Point(33, 25));
	assert.equal(pc.getOrientation(), Orient.N);
	assert.equal(dest.actors.length, 1);
});

test("whole-party and selected travel visit local PCs and eligible NPCs in reverse roster order", () => {
	const events = [];
	const worldMap = new WorldMap();
	const entry = new WMPAreaEntry();
	entry.AreaName = "AR2000";
	worldMap.area_entries.push(entry);
	const game = new Game({
		getWorldMap: () => worldMap,
		autosaveTravel: () => events.push("autosave"),
	});
	const source = new AreaMap("AR1000", new TileMap());
	const dest = new AreaMap("AR2000", new TileMap());
	dest.addEntrance("gate", new Point(100, 100), Orient.S);
	game.addMap(source);
	game.addMap(dest);
	const add = (map, name, roster, ea, selected) => {
		const actor = actorAt(map);
		actor.setBase(IE.IE_EA, ea);
		actor.Selected = selected;
		actor.movementCommand = (command) => events.push([name, command]);
		roster.push(actor);
		return actor;
	};
	const pc = add(source, "pc1", game.pcs, IE.EA_PC, 1);
	add(source, "pc2", game.pcs, IE.EA_PC, 0);
	add(dest, "remote", game.pcs, IE.EA_PC, 1);
	add(source, "familiar", game.npcs, IE.EA_FAMILIAR, 1);
	add(source, "neutral", game.npcs, IE.EA_NEUTRAL, 1);
	add(source, "cutoff", game.npcs, IE.EA_GOODCUTOFF, 0);
	const command = 'LeaveArea("AR2000",[132.100],0)';
	source.moveToNewArea("AR2000", "gate", 0, CT.WHOLE, pc, game);
	assert.deepEqual(events, ["autosave", ["pc2", command], ["pc1", command], ["familiar", command]]);
	assert.equal(game.worldMapArea, "AR2000");
	events.length = 0;
	source.moveToNewArea("AR2000", "gate", 0, CT.MOVE_SELECTED, pc, game);
	assert.deepEqual(events, [
		["pc1", command],
		["neutral", command],
		["familiar", command],
	]);
	events.length = 0;
	dest.AreaFlags = 1;
	source.moveToNewArea("AR2000", "gate", 0, CT.WHOLE, pc, game);
	assert.equal(events[0][0], "pc2");
});

test("travel links apply loading art, entries table coordinates and IWD2 guards", () => {
	const game = new Game({
		loadTable: (name) => (name === "entries" ? new Table("2DA V1.0\n*\nGATE\nAR2000 45.54") : null),
	});
	const source = new AreaMap("AR1000", new TileMap());
	const dest = new AreaMap("AR2000", new TileMap());
	game.addMap(source);
	game.addMap(dest);
	const pc = actorAt(source, 1);
	const npc = actorAt(source);
	game.pcs.push(pc);
	const rt = { variables: { game }, matching: { getScriptableFromObject: () => npc } };
	const action = {
		string0Parameter: "AR2000",
		string1Parameter: "GATE",
		pointParameter: new Point(1, 2),
		int0Parameter: -1,
	};
	handlers.leavearealuapanic(pc, action, rt);
	assert.equal(game.loadMos, "gate");
	assert.equal(pc.getCurrentArea(), source);
	handlers.forceleavearealua(pc, action, rt);
	assert.equal(npc.getCurrentArea(), dest); // With no opcode loaded, the action moves directly.
	pc.CurrentAction = action;
	handlers.leavearealuaentry(pc, action, rt);
	assert.deepEqual(pc.Pos, new Point(45, 54));
	assert.equal(pc.getCurrentArea(), dest);
	assert.equal(pc.CurrentAction, null);
	assert.deepEqual(action.pointParameter, new Point(45, 54));
	assert.equal(action.string1Parameter, "");
	game.services.hasFeature = (flag) => flag === GFFlags.RULES_3ED;
	// core->config.SaveAsOriginal (Game.cpp:966): the Interface config, not a service (CHU-97)
	setConfig({ SaveAsOriginal: 1 });
	try {
		handlers.movebetweenareaseffect(npc, { ...action, string0Parameter: "AR1000" }, rt);
	} finally {
		setConfig(null);
	}
	assert.equal(npc.getCurrentArea(), dest);
});

test("a mounted travel region moves the party through the real LeaveArea script dispatcher", () => {
	const services = {};
	const game = new Game(services);
	const symbols = {
		action: parseIds("IDS\n91 LeaveArea(S:Area*,P:Point*,I:Face*)"),
		trigger: parseIds("IDS\n0x23 True()"),
		object: parseIds("IDS\n1 Myself"),
		instant: parseIds("IDS\n9 NoAction"),
	};
	const layout = new Table("2DA V1.0\n0\nDATA 1\nOBJECT_IDS_COUNT 1 ea\nMAX_OBJECT_NESTING 1");
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => symbols[name],
		loadTable: () => layout,
	});
	services.scriptRuntime = runtime;
	const tiles = new TileMap();
	const source = new AreaMap("AR1000", tiles, services);
	const dest = new AreaMap("AR2000", new TileMap());
	dest.addEntrance("Gate", new Point(400, 200), Orient.N);
	services.loadMapResource = () => dest;
	game.addMap(source);
	game.getMap("AR1000", true);
	const pc = actorAt(source, 1);
	const familiar = actorAt(source);
	familiar.setBase(IE.IE_EA, IE.EA_FAMILIAR);
	game.pcs.push(pc);
	game.npcs.push(familiar);
	const exit = tiles.addInfoPoint(
		{
			name: "exit",
			type: 2,
			flags: TRAVEL_PARTY,
			destination: "AR2000",
			entrance: "Gate",
			bbox: { x: 100, y: 100, w: 30, h: 30 },
		},
		source,
	);
	pc.useExit(exit.getGlobalID());
	game.updateScripts();
	assert.equal(game.getCurrentArea(), source);
	assert.deepEqual(dest.actors, [pc, familiar]);
	assert.deepEqual(source.actors, []);
	assert.equal(pc.InternalFlags & IF.USEEXIT, 0);
	assert.equal(pc.UsedExit, "exit");
	assert.equal(pc.CurrentAction, null);
	assert.deepEqual(pc.Pos, new Point(368, 200));
	assert.deepEqual(familiar.Pos, pc.Pos);
	assert.equal(pc.getOrientation(), Orient.N);
	const other = new AreaMap("AR3000", new TileMap());
	other.addEntrance("Gate", new Point(32, 24), Orient.N);
	game.addMap(other);
	game.services.getWorldMap = () => ({ findNearestEntry: (area) => ({ AreaName: area }) });
	let autosaves = 0;
	game.services.autosaveTravel = () => autosaves++;
	assert.equal(
		createMovement({ game }, "AR3000", "Gate"),
		false,
		"the active map has not switched yet, but its party has already left",
	);
	// `Map.cpp:266–278` runs the `CT_GO_CLOSER` block **before** the roster walk, so even a stale
	// request has already moved the world-map position and written the autosave; only the dispatch
	// is refused. The port used to skip both, an unrecorded addition (round-52 WMT52-3).
	assert.equal(game.worldMapArea, "AR3000", "the CT_GO_CLOSER write happens before the walk");
	assert.equal(autosaves, 1, "and so does the autosave");
});

test("CreateMovement discards completed preparation after the facade switches games", async () => {
	const { promise, resolve } = Promise.withResolvers();
	const game = new Game({ prepareArea: () => promise });
	const source = new AreaMap("AR1000", new TileMap());
	game.addMap(source);
	game.getMap("AR1000", true);
	const pc = actorAt(source, 1);
	game.pcs.push(pc);
	let issued = 0;
	pc.movementCommand = () => issued++;

	let current = game;
	const movement = createMovement({ getGame: () => current }, "AR2000", "Gate");
	current = new Game();
	const dest = new AreaMap("AR2000", new TileMap());
	dest.addEntrance("Gate", new Point(32, 24), Orient.N);
	game.addMap(dest);
	resolve();
	assert.equal(await movement, false);
	assert.equal(issued, 0);
	assert.equal(pc.getCurrentArea() === source, true);
});

test("CreateMovement reports a synchronous preparation failure", () => {
	const game = new Game({
		prepareArea() {
			throw new Error("destination read failed");
		},
	});
	game.addMap(new AreaMap("AR1000", new TileMap()));
	game.getMap("AR1000", true);
	assert.equal(createMovement({ game }, "AR2000", "Gate"), false);
});
