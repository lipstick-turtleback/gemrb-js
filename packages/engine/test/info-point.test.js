// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ScriptableType } from "../src/core/Core.js";
import {
	_TRAP_USEPOINT,
	_TRAVEL_NONPC,
	CT,
	INFO_DOOR,
	PORTAL_CURSOR,
	TRAP,
	TRAVEL_PARTY,
	TRIGGER,
} from "../src/core/Scriptable/Scriptable.js";
import {
	Actor,
	AreaMap,
	Game,
	GemPolygon,
	GFFlags,
	IE,
	IF,
	InfoPoint,
	MovementState,
	Point,
	Region,
	TileMap,
	WallPolygon,
	WF,
} from "../src/index.js";

const points = (pairs) => pairs.map(([x, y]) => new Point(x, y));
const square = points([
	[100, 100],
	[120, 100],
	[120, 120],
	[100, 120],
]);
const raw = (overrides = {}) => ({
	name: "region",
	type: 0,
	bbox: { x: 100, y: 100, w: 20, h: 20 },
	polygon: square,
	cursor: 0,
	flags: 0,
	trapped: 0,
	trapDetected: 0,
	trapDetectionDifficulty: 0,
	trapRemovalDifficulty: 0,
	overheadText: 123,
	destination: "",
	entrance: "",
	keyResRef: "",
	script: "",
	...overrides,
});

function area(services) {
	return new AreaMap("area", new TileMap(), services);
}

function addActor(map, x, y, party = 0) {
	const actor = new Actor({ InParty: party });
	actor.Pos = new Point(x, y);
	actor.setBase(IE.IE_EA, party ? IE.EA_PC : IE.EA_NEUTRAL);
	actor.activate();
	map.addActor(actor, true);
	return actor;
}

test("GemPolygon uses authored clipping, omits the last scanline and keeps the first-segment rule", () => {
	const rectangle = new GemPolygon(square);
	assert.deepEqual(rectangle.BBox, new Region(100, 100, 20, 20));
	assert.equal(rectangle.pointIn(119, 118), true);
	assert.equal(rectangle.pointIn(119, 119), false);
	assert.equal(rectangle.pointIn(120, 118), false);
	assert.equal(rectangle.intersectsRect(new Region(99, 105, 4, 4)), true);
	assert.equal(rectangle.intersectsRect(new Region(200, 200, 4, 4)), false);
	const clipped = new GemPolygon(square, new Region(104, 104, 8, 8));
	assert.equal(clipped.pointIn(103, 106), false);
	assert.equal(clipped.pointIn(111, 110), true);
	const concave = new GemPolygon(
		points([
			[0, 0],
			[8, 0],
			[8, 8],
			[5, 8],
			[5, 3],
			[3, 3],
			[3, 8],
			[0, 8],
		]),
	);
	assert.deepEqual(concave.rasterData[4], [
		{ start: 0, end: 4 },
		{ start: 5, end: 7 },
	]);
	assert.equal(concave.pointIn(6, 4), false);
	const crossing = new GemPolygon(
		points([
			[0, 0],
			[8, 8],
			[0, 8],
			[8, 0],
		]),
	);
	assert.deepEqual(crossing.rasterData[4], [{ start: 4, end: 5 }]);
	assert.equal(crossing.pointIn(3, 4), false);
});

test("wall baselines sort by x then y and disabled walls never occlude", () => {
	const wall = new WallPolygon(square);
	wall.setBaseline(new Point(120, 110), new Point(100, 110));
	assert.equal(wall.base0.x, 100);
	assert.equal(wall.pointBehind(new Point(110, 109)), true);
	wall.wallFlag = WF.BASELINE;
	assert.equal(wall.pointBehind(new Point(110, 109)), true);
	assert.equal(wall.pointBehind(new Point(110, 111)), false);
	wall.setDisabled(true);
	assert.equal(wall.pointBehind(new Point(110, 109)), false);
	wall.setDisabled(false);
	assert.equal(wall.pointBehind(new Point(110, 109)), true);
});

test("ARE mounting preserves the script, authored geometry and feature-specific use point", () => {
	const created = [];
	const map = area({
		hasFeature: (flag) => flag === GFFlags.USEPOINT_400,
		getString: (id) => `strref ${id}`,
		scriptRuntime: {
			isSavedTrigger: () => false,
			createScript: (...args) => {
				created.push(args);
				return {};
			},
		},
	});
	const tiles = map.getTileMap();
	const info = tiles.addInfoPoint(
		raw({
			name: "Travel Here",
			type: 2,
			cursor: 30,
			script: "test",
			flags: _TRAP_USEPOINT,
			bbox: { x: 0, y: 0, w: 0, h: 0 },
			usePoint: { x: 200, y: 240 },
		}),
		map,
	);
	assert.equal(info.getCurrentArea(), map);
	assert.equal(info.getScriptName(), "TravelHere");
	assert.equal(info.OriginalName, "Travel Here");
	assert.equal(info.getCursor(0), 42);
	assert.equal(info.getUsePoint(), _TRAP_USEPOINT);
	assert.deepEqual(info.Pos, new Point(200, 240));
	assert.deepEqual(info.BBox, new Region(100, 100, 20, 20));
	assert.equal(info.overHead.getText(), "strref 123");
	assert.deepEqual(created, [["test", info, 0, false]]);
	assert.equal(tiles.getInfoPoint("TravelHere"), info);
	assert.equal(tiles.getInfoPoint(0), info);
	assert.equal(tiles.addInfoPoint(raw({ bogus: true }), map), null);
	assert.equal(tiles.getInfoPoint(1), null);
});

test("armed traps emit reset, entered and traptriggered in order, and harmless regions use their own trigger", () => {
	// SetEnter's gamedata->Exists(resref, IE_WAV_CLASS_ID) (InfoPoint.cpp:47–52)
	const map = area({ gameData: { exists: () => true }, triggerSaved: () => true });
	const tiles = map.getTileMap();
	const actor = addActor(map, 110, 110, 1);
	const trap = tiles.addInfoPoint(raw({ trapped: 1, flags: TRAP.RESET, enterWav: "step" }), map);
	trap.clearTriggers();
	assert.equal(trap.entered(actor), true);
	assert.deepEqual(
		trap.triggers.map(({ triggerID, param1 }) => [triggerID, param1]),
		[
			[TRIGGER.reset, trap.getGlobalID()],
			[TRIGGER.entered, actor.getGlobalID()],
			[TRIGGER.traptriggered, actor.getGlobalID()],
		],
	);
	assert.equal(trap.objects.LastTrigger, actor.getGlobalID());
	assert.equal(actor.objects.LastMarked, trap.getGlobalID());
	assert.equal(trap.Trapped, 1);
	trap.Flags = 0;
	assert.equal(trap.entered(actor), true);
	assert.equal(trap.Trapped, 0);
	assert.equal(trap.entered(actor), true);
	assert.equal(trap.triggers.at(-1).triggerID, TRIGGER.harmlessentered);
	trap.Trapped = 1;
	trap.EnterWav = "";
	assert.equal(trap.entered(actor), false);
	trap.Scripts[0] = {};
	trap.setScriptName("muck");
	assert.equal(trap.entered(actor), true);
	assert.equal(trap.Trapped, 1);
});

test("proximity entry respects disarming, the in-trap latch and the literal TRAP_NPC flag", () => {
	const map = area();
	const tiles = map.getTileMap();
	const pc = addActor(map, 110, 110, 1);
	const npc = addActor(map, 110, 110);
	const trap = tiles.addInfoPoint(raw(), map);
	assert.equal(trap.entered(npc), false);
	pc.setDisarmingTrap(trap.getGlobalID());
	assert.equal(trap.entered(pc), false);
	pc.releaseCurrentAction();
	assert.equal(trap.entered(pc), true);
	pc.setInTrap(1);
	assert.equal(trap.entered(pc), false);
	pc.setInTrap(0);
	trap.Flags = TRAP.NPC;
	assert.equal(trap.entered(pc), true);
	assert.equal(trap.entered(npc), true);
	trap.Flags |= TRAP.DEACTIVATED;
	assert.equal(trap.entered(npc), false);
});

test("travel entry uses bounding box and distance fallbacks, with a strict operating range", () => {
	const map = area({ hasFeature: (flag) => flag === GFFlags.USEPOINT_200 });
	const tiles = map.getTileMap();
	const pc = addActor(map, 110, 119, 1);
	const travel = tiles.addInfoPoint(
		raw({
			type: 2,
			flags: _TRAVEL_NONPC,
			usePoint: { x: 250, y: 250 },
			infoLaunchPoint: { x: 300, y: 300 },
			talkPos: { x: 400, y: 400 },
		}),
		map,
	);
	assert.equal(travel.outline.pointIn(pc.Pos), false);
	assert.equal(travel.entered(pc), true);
	for (const point of [new Point(250, 250), new Point(300, 300), new Point(400, 400)]) {
		pc.Pos = point;
		assert.equal(travel.entered(pc), true);
	}
	pc.Pos = new Point(400 + pc.circleSize2Radius() * 4 + 40, 400);
	assert.equal(travel.entered(pc), false);
	const outsider = addActor(map, 110, 110);
	assert.equal(travel.checkTravel(outsider, new Game()), CT.ACTIVE);
});

test("EXITNEAR-1: who was sent through a way out and could only walk up to it goes through", () => {
	const map = area({ hasFeature: () => false });
	const pc = addActor(map, 0, 110, 1);
	const travel = map.getTileMap().addInfoPoint(raw({ type: 2 }), map);
	const { x, y } = travel.outline.BBox;
	const reach = pc.circleSize2Radius() * 4 + 40; // personal distance under MAX_OPERATING_DISTANCE
	pc.Pos = new Point(x - reach + 1, y);
	pc.setMovementState(MovementState.Moving);
	assert.equal(travel.entered(pc), false, "still on the way");
	pc.setMovementState(MovementState.NoMovement);
	assert.equal(travel.entered(pc), true, "the walk ended beside it");
	pc.Pos = new Point(x - reach - 1, y);
	assert.equal(travel.entered(pc), false, "too far off");
});

test("ELSEWHERE-1: a way out does not wait for a selected member in another area", () => {
	const map = area();
	const pc = addActor(map, 110, 110, 1);
	const outside = area();
	const other = addActor(outside, 110, 110, 2);
	const game = new Game();
	game.pcs.push(pc, other);
	pc.Selected = other.Selected = 1;
	const travel = map.getTileMap().addInfoPoint(raw({ type: 2 }), map);
	travel.Flags = 0;
	assert.equal(travel.checkTravel(pc, game), CT.MOVE_SELECTED);
	travel.Flags = TRAVEL_PARTY; // but where the whole party is needed, it is
	assert.equal(travel.checkTravel(pc, game), CT.GO_CLOSER);
	travel.Flags = 0;
	other.setMap(map);
	other.Pos = new Point(700, 110);
	assert.equal(travel.checkTravel(pc, game), CT.SELECTED, "one who is here is waited for");
});

test("point lookup respects visibility, silent regions, linked doors and PST portal cursor bits", () => {
	const map = area({ hasFeature: (flag) => flag === GFFlags.REVERSE_DOOR });
	const tiles = map.getTileMap();
	const pos = new Point(110, 110);
	const trap = tiles.addInfoPoint(
		raw({ name: "trap", trapped: 1, flags: TRAP.DETECTABLE, trapDetected: 1 }),
		map,
	);
	trap.Scripts[0] = {};
	const portal = tiles.addInfoPoint(
		raw({ name: "portal", type: 2, cursor: 48, flags: TRAP.SILENT }),
		map,
	);
	assert.equal(tiles.getInfoPoint(pos), trap);
	assert.equal(trap.getCursor(5), 38);
	trap.Flags |= INFO_DOOR;
	assert.equal(tiles.getInfoPoint(pos), null);
	portal.Trapped = PORTAL_CURSOR;
	assert.equal(tiles.getInfoPoint(pos), portal);
	assert.equal(tiles.getInfoPoint(pos, true), null);
	portal.deactivate();
	assert.equal(tiles.getInfoPoint(pos), null);
	assert.equal(tiles.getInfoPoint("portal"), portal);
});

test("map ticks execute the mounted trap, then clear its latch after the actor leaves its polygon", () => {
	const trace = [];
	// the PST enter sound goes through the audio playSound seam (Map.cpp:637–640)
	const map = area({ playSound: (_wav, pos) => trace.push(`${pos.x},${pos.y}`) });
	const game = new Game();
	game.addMap(map);
	const actor = addActor(map, 110, 110, 1);
	game.pcs.push(actor);
	const trap = map.getTileMap().addInfoPoint(raw({ trapped: 1 }), map);
	trap.Scripts[0] = { update: () => false };
	game.updateScripts();
	assert.equal(actor.InTrap, 1);
	assert.ok(actor.getInternalFlag() & IF.INTRAP);
	assert.equal(trap.Trapped, 0);
	assert.deepEqual(trace, [`${trap.TrapLaunch.x},${trap.TrapLaunch.y}`], "played at TrapLaunch");
	game.updateScripts();
	assert.equal(trace.length, 1);
	actor.Pos = new Point(140, 140);
	game.updateScripts();
	assert.equal(actor.InTrap, 0);
	assert.equal(actor.getInternalFlag() & IF.INTRAP, 0);
});

test("party travel checks distance, familiars and selection, and rate-limits gather feedback", () => {
	const trace = [];
	const map = area({
		// DisplayMsgCentered(WholeParty) (Map.cpp:364)
		displaymsg: { displayMsgCentered: () => trace.push("gather") },
	});
	map.moveToNewArea = (...args) => trace.push(args.slice(0, 5));
	const game = new Game();
	const pc = addActor(map, 110, 110, 1);
	const other = addActor(map, 511, 110, 2);
	game.pcs.push(pc, other);
	const tiles = map.getTileMap();
	const travel = tiles.addInfoPoint(
		raw({
			type: 2,
			flags: TRAVEL_PARTY | TRAP.RESET,
			destination: "ar1234",
			entrance: "gate",
		}),
		map,
	);
	game.Ticks = 1;
	other.setMovementState(MovementState.Moving);
	map.useExit(pc, travel, game);
	assert.equal(travel.Flags & TRAP.RESET, TRAP.RESET);
	other.setMovementState(MovementState.NoMovement);
	map.useExit(pc, travel, game);
	assert.equal(travel.Flags & TRAP.RESET, 0);
	assert.deepEqual(trace, ["gather"]);
	game.Ticks += game.time.round_size + 1;
	map.useExit(pc, travel, game);
	assert.deepEqual(trace, ["gather", "gather"]);
	other.Pos = new Point(510, 110);
	const familiar = addActor(map, 511, 110);
	familiar.setBase(IE.IE_EA, IE.EA_FAMILIAR);
	game.npcs.push(familiar);
	assert.equal(travel.checkTravel(pc, game), CT.GO_CLOSER);
	familiar.setMap(null);
	map.useExit(pc, travel, game);
	assert.deepEqual(trace.at(-1), ["ar1234", "gate", 0, CT.WHOLE, pc]);
	travel.Flags = 0;
	pc.Selected = 1;
	other.setBase(IE.IE_STATE_ID, IE.STATE_HELPLESS | IE.STATE_SLEEP);
	assert.equal(travel.checkTravel(pc, game), CT.MOVE_SELECTED);
	other.Selected = 1;
	assert.equal(travel.checkTravel(pc, game), CT.SELECTED);
	other.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	assert.equal(travel.checkTravel(pc, game), CT.MOVE_SELECTED);
	travel.Flags = TRAP.DEACTIVATED;
	assert.equal(travel.checkTravel(pc, game), CT.CANTMOVE);
	const pst = tiles.addInfoPoint(raw({ type: 2 }), map, {
		hasFeature: (flag) => flag === GFFlags.TEAM_MOVEMENT,
	});
	other.Pos = new Point(700, 110);
	assert.equal(pst.checkTravel(pc, game), CT.WHOLE);
});

test("a destinationless travel region emits entered and immediately runs its first script and actions", () => {
	const trace = [];
	const map = area();
	const actor = addActor(map, 110, 110, 1);
	const travel = map.getTileMap().addInfoPoint(raw({ type: 2 }), map);
	travel.Scripts[0] = {};
	travel.executeScript = (limit) => trace.push(["script", limit]);
	travel.processActions = () => trace.push(["actions"]);
	map.useExit(actor, travel, new Game());
	assert.equal(travel.triggers.at(-1).triggerID, TRIGGER.entered);
	assert.equal(travel.triggers.at(-1).param1, actor.getGlobalID());
	assert.deepEqual(trace, [["script", 1], ["actions"]]);
});

test("region lock entry points are intentional no-ops and never inspect the actor (InfoPoint.h:32–33)", () => {
	const info = new InfoPoint();
	const actor = new Proxy(
		{},
		{
			get() {
				assert.fail("a region lock operation must not inspect its actor");
			},
		},
	);
	info.Flags = TRAP.RESET;
	const triggers = [...info.triggers];
	assert.equal(info.tryBashLock(actor), undefined);
	assert.equal(info.tryPickLock(actor), undefined);
	assert.equal(info.Flags, TRAP.RESET);
	assert.deepEqual(info.triggers, triggers);
});

test("InfoPoint.dump formats Points and every type-specific branch like GemRB — InfoPoint::dump (InfoPoint.cpp:213–256)", () => {
	const map = area({
		hasFeature: (flag) => flag === GFFlags.USEPOINT_400,
		getString: (id) => `strref ${id}`,
	});
	const tiles = map.getTileMap();
	const common = {
		type: 1,
		keyResRef: "regionkey",
		talkPos: { x: 12, y: 13 },
		usePoint: { x: 14, y: 15 },
		infoLaunchPoint: { x: 16, y: 17 },
	};
	const info = tiles.addInfoPoint(raw({ ...common, dialog: 99 }), map);
	info.InternalFlags &= ~IF.ACTIVE;
	assert.match(
		info.dump(),
		/^Debugdump of InfoPoint Region region:\nRegion Global ID: \d+\nPosition: \(110, 110\)\nTalkPos: \(12, 13\)\nUsePoint: \(14, 15\) {2}\(on: No\)\nTrapLaunch: \(16, 17\)\nInfoString: strref 123\nScript: NONE, Key: regionkey, Dialog: 99\nDeactivated: No\nActive: No\n$/,
	);

	info.Type = ScriptableType.ST_PROXIMITY;
	info.Trapped = 1;
	info.TrapDetected = 1;
	info.TrapDetectionDiff = 20;
	info.TrapRemovalDiff = 30;
	info.Flags = TRAP.DEACTIVATED | _TRAP_USEPOINT;
	info.InternalFlags |= IF.ACTIVE;
	const trap = info.dump();
	assert.match(trap, /^Debugdump of Trap Region region:\n/);
	assert.match(trap, /UsePoint: \(14, 15\) {2}\(on: Yes\)\n/);
	assert.match(trap, /TrapDetected: 1, Trapped: Yes\n/);
	assert.match(trap, /Trap detection: 20%, Trap removal: 30%\n/);
	assert.match(trap, /Deactivated: Yes\nActive: Yes\n$/);

	info.Type = ScriptableType.ST_TRAVEL;
	info.Destination = "ar1234";
	info.EntranceName = "gate";
	info.Scripts[0] = { getName: () => "TravelScript" };
	const travel = info.dump();
	assert.match(travel, /^Debugdump of Travel Region region:\n/);
	assert.match(
		travel,
		/Destination Area: ar1234 Entrance: gate\nScript: TravelScript, Key: regionkey, Dialog: 99\n/,
	);

	info.Type = 99;
	assert.match(info.dump(), /^Debugdump of Unsupported Region region:\n/);
});

test("mounts the original BG2 demo ARE regions as direct engine scriptables", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler } = await createGameSources(new NodeFilesystem(gamePath), { gamePath });
	const bytes = await scheduler.getBytes("AR0601", TYPE_BY_EXT.are);
	const are = parseAre({ name: "AR0601.ARE", bytes });
	const map = area({
		hasFeature: (flag) => flag === GFFlags.USEPOINT_400,
		scriptRuntime: { isSavedTrigger: () => false, createScript: (name) => ({ name }) },
	});
	const tiles = map.getTileMap();
	for (const record of parseAreEntities(bytes, are).infoPoints) tiles.addInfoPoint(record, map);
	assert.equal(tiles.getInfoPoints().length, 6);
	assert.ok(
		tiles.getInfoPoints().some((info) => info.outline?.rasterData.some((row) => row.length)),
	);
	for (const info of tiles.getInfoPoints())
		assert.equal(map.getInfoPointByGlobalID(info.getGlobalID()), info);
});

test("TriggerTrap only asks proximity regions, then the trap latch and Highlightable's disarm chain", () => {
	// InfoPoint.cpp:130–149: non-proximity is always "triggered"; a deactivated region never is.
	const map = area({ triggerSaved: () => true });
	const tiles = map.getTileMap();
	const actor = addActor(map, 110, 110, 1);
	const region = tiles.addInfoPoint(raw({ type: ScriptableType.ST_TRIGGER }), map);
	assert.equal(region.triggerTrap(0, actor.getGlobalID()), true);

	const trap = tiles.addInfoPoint(raw({ trapped: 1 }), map);
	assert.equal(trap.Type, ScriptableType.ST_PROXIMITY);
	trap.clearTriggers();
	trap.Flags = TRAP.DEACTIVATED;
	assert.equal(trap.triggerTrap(0, actor.getGlobalID()), false);
	assert.deepEqual(trap.triggers, []);

	// Untrapped: harmlessentered, never entered — sending trigger_entered breaks other games.
	trap.Flags = 0;
	trap.Trapped = 0;
	assert.equal(trap.triggerTrap(0, actor.getGlobalID()), true);
	assert.deepEqual(
		trap.triggers.map(({ triggerID }) => triggerID),
		[TRIGGER.harmlessentered],
	);

	// Trapped with nothing to fire: Highlightable::TriggerTrap (Highlightable.cpp:53–79) refuses.
	trap.clearTriggers();
	trap.Trapped = 1;
	assert.equal(trap.triggerTrap(0, actor.getGlobalID()), false);
	assert.deepEqual(trap.triggers, []);

	trap.Scripts[0] = {};
	assert.equal(trap.triggerTrap(0, actor.getGlobalID()), true);
	assert.deepEqual(
		trap.triggers.map(({ triggerID }) => triggerID),
		[TRIGGER.entered, TRIGGER.traptriggered],
	);
});
