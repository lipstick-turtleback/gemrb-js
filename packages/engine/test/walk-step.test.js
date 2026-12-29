// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Game,
	GFFlags,
	IE,
	IE_ANI,
	IF,
	Inventory,
	initializeIEScript,
	MovementState,
	Orient,
	Point,
	SearchmapPoint,
	Table,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const cell = (x, y) => new SearchmapPoint(x, y);
const pixel = (x, y) => cell(x, y).toNavmapCenter();
const node = (point) => ({ point, orient: Orient.E, waypoint: false });

function area(options = {}) {
	const game = new Game();
	const map = new AreaMap("test", null, {
		tileProps: makeTileProps({
			width: 20,
			height: 12,
			flags: new Uint8Array(240).fill(F.PASSABLE),
		}),
		stepTime: 566,
		randomFlip: () => true,
		...options,
	});
	game.addMap(map);
	game.getMap("test", true);
	return { game, map };
}

function place(map, position, party = 1, services = {}) {
	const actor = new Actor({ InParty: party, ...services });
	actor.setBase(IE.IE_EA, party ? IE.EA_PC : IE.EA_NEUTRAL);
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	actor.circleSize = 2;
	actor.setPos(position);
	actor.activate();
	map.addActor(actor, true);
	return actor;
}

test("the BCS MoveToPoint action requests a route and completes through world ticks", () => {
	const { game, map } = area();
	const ids = {
		action: parseIds("IDS\n23 MoveToPoint(P:Point*)"),
		trigger: parseIds("IDS\n0x23 True()"),
		object: parseIds("IDS\n1 Myself"),
		instant: parseIds("IDS\n9 NoAction"),
	};
	const layout = new Table("2DA V1.0\n0\nDATA 1\nOBJECT_IDS_COUNT 1 ea\nMAX_OBJECT_NESTING 1");
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => ids[name],
		loadTable: () => layout,
	});
	const pc = place(map, pixel(2, 3), 1, { scriptRuntime: runtime });
	game.pcs.push(pc);
	pc.addAction(runtime.generateAction("MoveToPoint([136.42])"));
	game.updateScripts();
	assert.equal(pc.getSpeed(), 100);
	assert.ok(pc.inMove());
	assert.equal(pc.getStance(), IE_ANI.WALK);
	assert.equal(pc.getOrientation(), Orient.E);
	for (let i = 0; i < 16; i++) game.updateScripts();
	assert.deepEqual(pc.Pos, new Point(136, 42));
	assert.equal(pc.CurrentAction, null);
	assert.equal(pc.inMove(), false);
	assert.equal(map.getBlocked(pc.Pos), F.PC);
	assert.equal(map.getBlocked(pixel(2, 3)), F.PASSABLE);
});

test("walk preserves subpixel motion, skips duplicate nodes, and steps once per game tick", () => {
	const { map, game } = area({ stepTime: 15 });
	const pc = place(map, pixel(2, 3));
	const start = pc.Pos;
	pc.path = [node(start), node(new Point(start.x + 1, start.y))];
	pc.setMovementState(MovementState.Moving);
	pc.doStep(100, 1, game);
	assert.equal(pc.currentStep, 1);
	assert.deepEqual(pc.Pos, start);
	const frac = pc.stepFractionX;
	assert.ok(frac > 0 && frac < 1);
	pc.doStep(100, 1, game);
	assert.equal(pc.stepFractionX, frac);
	for (let t = 2; t < 8; t++) pc.doStep(100, t, game);
	assert.deepEqual(pc.Pos, new Point(start.x + 1, start.y));
	assert.equal(pc.stepFractionX, 0);
	assert.equal(pc.inMove(), false);
});

test("WalkTo reports same-cell and failed searches once, and appends a waypoint", () => {
	const { map } = area();
	const pc = place(map, pixel(2, 3));
	pc.walkTo(new Point(pc.Pos.x + 1, pc.Pos.y));
	assert.equal(pc.getStance(), IE_ANI.HEAD_TURN);
	assert.equal(pc.inMove(), false);
	const target = pixel(8, 3);
	const calculateImmediatePath = map.calculateImmediatePath.bind(map);
	let calls = 0;
	map.calculateImmediatePath = (request) => {
		calls++;
		return calculateImmediatePath(request);
	};
	for (let y = 0; y < 12; y++) map.tileProps.paintSearchMap(cell(5, y), F.SIDEWALL);
	pc.walkTo(target);
	assert.equal(pc.getMovementState(), MovementState.PathSearchFailed);
	pc.walkTo(target);
	assert.equal(calls, 1);
	assert.equal(pc.getMovementState(), MovementState.NoMovement);
	for (let y = 0; y < 12; y++) map.tileProps.paintSearchMap(cell(5, y), F.PASSABLE);
	pc.walkTo(target, IF.RUNNING);
	pc.addWayPoint(pixel(8, 7));
	assert.equal(pc.path.length, 2);
	assert.equal(pc.path[0].waypoint, true);
	assert.deepEqual(pc.path[1].point, pixel(8, 7));
	assert.ok(pc.InternalFlags & IF.RUNNING);
});

test("a newly opaque door releases the action, while a solid actor triggers backoff", () => {
	const { map, game } = area();
	const pc = place(map, new Point(62, 42), 1, { rand: (lo) => lo });
	const dest = pixel(7, 3);
	pc.walkTo(dest);
	map.tileProps.paintSearchMap(cell(4, 3), F.PASSABLE | F.DOOR_OPAQUE);
	pc.CurrentAction = { actionID: 23 };
	map.doStepForActor(pc, 1, game);
	assert.deepEqual(pc.Pos, new Point(62, 42));
	assert.equal(pc.CurrentAction, null);
	assert.equal(pc.inMove(), false);
	map.tileProps.paintSearchMap(cell(4, 3), F.PASSABLE);
	pc.walkTo(dest);
	const blocker = place(map, pixel(5, 3), 0);
	blocker.setStanceDirect(IE_ANI.WALK);
	map.doStepForActor(pc, 2, game);
	assert.equal(pc.getRandomBackoff(), 8);
	assert.deepEqual(pc.Pos, new Point(62, 42));
	assert.ok(pc.inMove());
});

test("REF096-1: bump only on contact and return once the mover passes", () => {
	const { map, game } = area();
	const pc = place(map, pixel(2, 3));
	const dest = pixel(9, 3);
	pc.walkTo(dest);
	const npc = place(map, pixel(5, 3), 0);
	const old = npc.Pos;
	map.doStepForActor(pc, 1, game);
	assert.equal(npc.isBumped(), false, "still several steps away");
	assert.deepEqual(npc.Pos, old);
	for (let tick = 2; tick <= 5 && !npc.isBumped(); tick++) map.doStepForActor(pc, tick, game);
	assert.ok(npc.isBumped());
	assert.ok(npc.isOver(pc.Pos, old), "the mover reached the original footprint");
	assert.notDeepEqual(npc.Pos, old);
	assert.equal(map.getBlocked(npc.Pos), F.NPC);
	for (let tick = 6; tick <= 12 && pc.inMove(); tick++) map.doStepForActor(pc, tick, game);
	assert.deepEqual(pc.Pos, dest);
	map.doStepForActor(npc, 13, game);
	assert.equal(npc.isBumped(), false);
	assert.deepEqual(npc.Pos, old);
});

test("a short final leg avoids a distant actor and an obstructed approach is held", () => {
	const { map, game } = area();
	const pc = place(map, pixel(2, 3), 1, { rand: (lo) => lo });
	const target = place(map, pixel(5, 3), 0);
	pc.path = [node(pixel(3, 3))];
	pc.Destination = pixel(3, 3);
	pc.setMovementState(MovementState.Moving);
	map.doStepForActor(pc, 1, game);
	assert.equal(target.isBumped(), false);
	assert.equal(pc.getRandomBackoff(), 0);
	pc.path = [node(pixel(4, 3))];
	pc.Destination = pixel(8, 3);
	pc.requestedGoalDistance = 1;
	pc.setMovementState(MovementState.Moving);
	target.setPos(pixel(4, 3));
	target.setStanceDirect(IE_ANI.WALK);
	map.doStepForActor(pc, 2, game);
	assert.equal(pc.getRandomBackoff(), 8);
	assert.equal(pc.pathAbandoned, false);
});

test("rate and INI speed apply encumbrance and preserve the classic enemy exemption", () => {
	const { map } = area();
	let weight = 25;
	let ini = false;
	const inventory = new Inventory();
	inventory.setSlotCount(38 + 1); // ReadInventory's BG2 size (CREImporter.cpp:902)
	inventory.getWeight = () => weight;
	const pc = place(map, pixel(2, 3), 1, {
		hasFeature: (flag) => flag === GFFlags.RESDATA_INI && ini,
		inventory,
		// strmod column 3 = max weight (GetMaxEncumbrance, Actor.cpp:2610)
		getStrengthBonus: (column) => (column === 3 ? 20 : 0),
		getAvatarStruct: () => ({ WalkScale: 50, RunScale: 30 }),
	});
	assert.equal(pc.getSpeed(), 214);
	weight = 41;
	pc.setSpeed(false);
	assert.equal(pc.getSpeed(), 0);
	pc.setBase(IE.IE_EA, IE.EA_ENEMY);
	pc.setSpeed(false);
	assert.equal(pc.getSpeed(), 100);
	pc.setBase(IE.IE_EA, IE.EA_PC);
	weight = 25;
	ini = true;
	pc.setSpeed(false);
	assert.equal(pc.getSpeed(), 100);
	pc.InternalFlags |= IF.RUNNING;
	pc.setSpeed(false);
	assert.equal(pc.getSpeed(), 60);
});
