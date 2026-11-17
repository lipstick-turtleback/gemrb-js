// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { moveBetweenAreasCore } from "../src/core/GameScript/GSUtils.js";
import { ACTION_DEFERRED } from "../src/core/GameScript/ScriptFlags.js";
import { travelActionLinks } from "../src/core/GameScript/TravelLinks.js";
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
import { parseIds } from "../src/plugins/IDSImporter/IDSImporter.js";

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

test("scripted travel waits for an uncached destination and retains subsequent actions", () => {
	const events = [];
	let state = "pending";
	const game = new Game({ prepareScriptTravel: () => state });
	const source = new AreaMap("AR1000", new TileMap(), {
		onDebugEvent: (event) => events.push(event),
	});
	const destination = new AreaMap("AR2000", new TileMap());
	game.addMap(source);
	const actor = actorAt(source, 1);
	game.pcs.push(actor);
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
		string1Parameter: "",
		pointParameter: new Point(32, 24),
		int0Parameter: -1,
	};
	actor.actionQueue.push(action, { actionID: 2, flags: 0, objects: [null, null, null] });
	for (let i = 0; i < 5; i++) actor.processActions(runtime);
	assert.equal(actor.CurrentAction, action);
	assert.equal(actor.getCurrentArea(), source);
	assert.deepEqual(calls, []);
	assert.equal(events.filter((event) => event.type === "script-action").length, 1);
	game.addMap(destination);
	state = "ready";
	actor.processActions(runtime);
	assert.equal(actor.getCurrentArea(), destination);
	assert.deepEqual(calls, ["after"]);
	assert.equal(actor.CurrentAction, null);
});

test("failed destination preparation releases the scripted action and reports the failure", () => {
	const events = [];
	const game = new Game({ prepareScriptTravel: () => "failed" });
	const source = new AreaMap("AR1000", new TileMap(), {
		onDebugEvent: (event) => events.push(event),
	});
	game.addMap(source);
	const actor = actorAt(source, 1);
	const runtime = new ScriptRuntime({
		variables: { game },
		actions: { 1: handlers.leavearealua },
		actionFlags: { 1: 0 },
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
	actor.processActions(runtime);
	assert.equal(actor.CurrentAction, null);
	assert.equal(actor.getCurrentArea(), source);
	assert.equal(events.filter((event) => event.type === "script-travel-failed").length, 1);
});

test("entry and overridden travel defer before changing parameters or moving the target", () => {
	const game = new Game({
		prepareScriptTravel: () => "pending",
		loadTable: () => new Table("2DA V1.0\n*\nGATE\nAR2000 45.54"),
	});
	const source = new AreaMap("AR1000", new TileMap());
	game.addMap(source);
	const sender = actorAt(source, 1);
	const target = actorAt(source, 1);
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
	assert.equal(action.string1Parameter, "GATE");
	assert.deepEqual(action.pointParameter, new Point(1, 2));
	assert.equal(handlers.forceleavearealua(sender, action, runtime), ACTION_DEFERRED);
	assert.equal(target.getCurrentArea(), source);
});

test("entrances preserve the facing offset and fall back in compass-flag order", () => {
	const messages = [];
	const map = new AreaMap("ar2000", new TileMap({ XCellCount: 10, YCellCount: 8 }), {
		log: (level) => messages.push(level),
	});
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
	assert.deepEqual(map.resolveEntrance("Gate8", ADIRF.CENTER), {
		pos: new Point(320, 256),
		face: -1,
	});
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
	const source = new AreaMap("AR1000", new TileMap(), {
		clearSearchMapFor: (actor) => events.push(["source clear", actor]),
	});
	const dest = new AreaMap("AR2000", new TileMap(), {
		clearSearchMapFor: (actor) => events.push(["dest clear", actor]),
		blockSearchMapFor: (actor) => events.push(["dest block", actor]),
		adjustPosition: (tile) => {
			tile.x++;
		},
	});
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
	// Faithful sequence since Actor::SetMap was ported (r926): RemoveActor clears
	// (Map.cpp:2595), SetMap(nullptr) clears the old area again (Actor.cpp:5084),
	// SetMap(dest) stamps the new area (Actor.cpp:5135), then setPosition's
	// jump-adjust clear/clear/block and the party centering.
	assert.deepEqual(
		events.map(([name]) => name),
		[
			"source clear",
			"source clear",
			"dest block",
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
	game.services.saveAsOriginal = true;
	handlers.movebetweenareaseffect(npc, { ...action, string0Parameter: "AR1000" }, rt);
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
});
