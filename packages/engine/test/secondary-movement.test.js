// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { calculateRandomWalkPoint, calculateRunAwayPoint, GL } from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Game,
	IE,
	IF,
	initializeIEScript,
	Orient,
	Point,
	Region,
	SearchmapPoint,
	Table,
} from "../src/index.js";
import { fillSearchMap, makeTileProps, readSearchMap } from "./helpers/tileprops.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([name, handler]) => [name, handler]));
const setup = (services = {}) => {
	const game = new Game();
	const map = new AreaMap("area", null, {
		tileProps: makeTileProps({
			width: 40,
			height: 20,
			flags: new Uint8Array(800).fill(F.PASSABLE),
		}),
		stepTime: 566,
		randomFlip: () => false,
		...services,
	});
	game.addMap(map);
	const actor = new Actor({ InParty: 1 });
	actor.setPos(new Point(168, 102));
	actor.HomeLocation = actor.Pos;
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	actor.setBase(IE.IE_EA, IE.EA_PC);
	actor.setBase(IE.IE_MORALE, 5);
	actor.activate();
	map.addActor(actor, true);
	game.pcs.push(actor);
	return { actor, map, game };
};

test("flee probes normalize the away vector and stop after bounded blocked attempts", () => {
	const { map } = setup();
	const source = new Point(168, 102);
	const threat = new Point(148, 102);
	assert.deepEqual(
		calculateRunAwayPoint(map.tileProps, source, threat, 2, 100, 1, 566),
		new Point(240, 102),
	);
	assert.equal(calculateRunAwayPoint(map.tileProps, source, source, 2, 100, 1, 566), null);
	// Live terrain rewrite paints the packed SEARCH_MAP channel (SetTileProp, TileProps.cpp:42–67).
	fillSearchMap(map.tileProps, F.SIDEWALL);
	let flips = 0;
	const trapped = calculateRunAwayPoint(
		map.tileProps,
		source,
		threat,
		2,
		100,
		1,
		566,
		() => !(flips++ % 2),
	);
	assert.deepEqual(trapped, source);
	assert.equal(flips, 32);
});

test("RunAwayFromPoint routes through script ticks, resets morale, and holds the action for its countdown", () => {
	const { actor, game } = setup();
	const ids = {
		action: parseIds("IDS\n23 RunAwayFromPoint(P:Point*,I:Time*)"),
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
	actor.services.scriptRuntime = runtime;
	actor.addAction(runtime.generateAction("RunAwayFromPoint([148.102],2)"));
	game.updateScripts();
	assert.equal(actor.getBase(IE.IE_MORALE), 20);
	assert.equal(actor.CurrentActionState, 2);
	assert.ok(actor.Pos.x > 168);
	game.updateScripts();
	game.updateScripts();
	assert.equal(actor.CurrentActionState, 0);
	assert.ok(actor.CurrentAction);
	game.updateScripts();
	assert.equal(actor.CurrentAction, null);
});

test("interrupt-proof flee uses a stored target and clears IF_NOINT when its timer ends", () => {
	const { actor } = setup();
	const threat = { Pos: new Point(148, 102) };
	const runtime = { matching: { getStoredActorFromObject: () => threat } };
	const action = { int0Parameter: 1, int1Parameter: 0 };
	actor.CurrentAction = action;
	handlers.runawayfromnointerruptnoleavearea(actor, action, runtime);
	assert.ok(actor.InternalFlags & IF.NOINT);
	assert.equal(actor.getBase(IE.IE_MORALE), 5);
	actor.CurrentActionTicks = 1;
	handlers.runawayfromnointerruptnoleavearea(actor, action, runtime);
	assert.ok(actor.CurrentAction);
	handlers.runawayfromnointerruptnoleavearea(actor, action, runtime);
	assert.equal(actor.CurrentAction, null);
	assert.equal(actor.InternalFlags & IF.NOINT, 0);
});

test("random walk retries from the origin, and a blocked map or zero step time fails cleanly", () => {
	const { actor, map } = setup();
	map.clearSearchMapFor(actor);
	map.tileProps.paintSearchMap(new SearchmapPoint(9, 8), F.SIDEWALL);
	const headings = [4, 12];
	const step = calculateRandomWalkPoint(map.tileProps, actor.Pos, 1, 1, 100, 566, () =>
		headings.shift(),
	);
	assert.deepEqual(step.point, new Point(189, 102));
	assert.equal(step.orient, Orient.E);
	assert.equal(headings.length, 0);
	assert.equal(calculateRandomWalkPoint(map.tileProps, actor.Pos, 1, 1, 100, 0), null);
	// Live terrain rewrite paints the packed SEARCH_MAP channel (SetTileProp, TileProps.cpp:42–67).
	fillSearchMap(map.tileProps, F.SIDEWALL);
	let rolls = 0;
	assert.equal(
		calculateRandomWalkPoint(map.tileProps, actor.Pos, 1, 1, 100, 566, () => {
			rolls++;
			return 4;
		}),
		null,
	);
	assert.equal(rolls, 17);
});

test("timed walks count moves, run uses IF_RUNNING, and occasional walking can pause or turn", () => {
	let viewport = new Region(0, 0, 100, 100);
	const { actor, map } = setup({ gameControl: { viewport: () => viewport } });
	const action = { int0Parameter: 1, int1Parameter: 0 };
	actor.CurrentAction = action;
	const runtime = { rand: (lo) => lo, generateAction: () => ({ actionID: 71 }) };
	handlers.randomwalktime(actor, action, runtime);
	assert.equal(actor.WaitCounter, 15);
	assert.equal(action.int1Parameter, 0);
	viewport = new Region(0, 0, 600, 300);
	handlers.randomrun(actor, action, runtime);
	assert.equal(action.int0Parameter, 1);
	assert.ok(actor.inMove());
	assert.ok(actor.InternalFlags & IF.RUNNING);
	assert.equal(map.getBlocked(actor.Pos), F.PC);
	actor.clearPath();
	handlers.randomwalktime(actor, action, runtime);
	assert.equal(actor.CurrentAction, null);
	actor.CurrentAction = { actionID: 9, flags: 32 };
	handlers.randomwalk(actor, actor.CurrentAction, { ...runtime, rand: (_lo, hi) => hi });
	assert.equal(actor.actionQueue[0].actionID, 71);
	assert.equal(actor.actionQueue[0].int0Parameter, 3);
	assert.equal(actor.actionQueue[1].actionID, 9);
	assert.equal(actor.actionQueue[1].flags, 0);
	actor.CurrentAction = actor.popNextAction();
	handlers.randomturn(actor, actor.CurrentAction, { rand: (_lo, hi) => hi });
	assert.equal(actor.NewOrientation, 15);
	assert.equal(actor.WaitCounter, 150);
	handlers.randomturn(actor, actor.CurrentAction, runtime);
	assert.equal(actor.CurrentAction, null);
});

test("continuous walking queues an interruptible MoveToPoint followed by itself", () => {
	const { actor } = setup();
	actor.CurrentAction = { actionID: 9 };
	handlers.randomwalkcontinuous(actor, actor.CurrentAction, {
		rand: () => 12,
		generateAction: (name) => ({ name }),
	});
	assert.equal(actor.CurrentAction, null);
	assert.deepEqual(actor.actionQueue, [
		{ name: "MoveToPoint()", pointParameter: new Point(270, 102) },
		{ name: "RandomWalkContinuous()" },
	]);
});

test("line paths preserve the source, interval cadence, and wall pass or rebound policy", () => {
	const { map } = setup();
	const from = new Point(12, 42);
	const to = new Point(61, 42);
	map.tileProps.paintSearchMap(new SearchmapPoint(1, 3), F.SIDEWALL);
	const stop = map.getLinePath(from, to, 2, Orient.E, GL.NORMAL);
	assert.deepEqual(
		stop.map(({ point }) => point.x),
		[12, 14, 16],
	);
	const pass = map.getLinePath(from, to, 2, Orient.E, GL.PASS);
	assert.equal(pass.at(-1).point.x, 60);
	const rebound = map.getLinePath(from, to, 2, Orient.E, GL.REBOUND);
	assert.deepEqual(
		rebound.map(({ point }) => point),
		pass.map(({ point }) => point),
	);
	assert.equal(rebound[2].orient, Orient.W);
	assert.equal(rebound[3].orient, Orient.E);
	assert.deepEqual(map.getLineEnd(new Point(12, 42), 2, Orient.W).point, new Point(1, 42));
});

test("RandomFly turns by one orientation and keeps its line node until the move ends", () => {
	const { actor, map } = setup();
	actor.setOrientation(Orient.E, false);
	handlers.randomfly(actor, {}, { rand: () => 0 });
	assert.equal(actor.getOrientation(), Orient.ENE);
	assert.ok(actor.inMove());
	assert.deepEqual(actor.path, [map.getLineEnd(actor.Pos, 20, Orient.ENE)]);
	actor.moveLine(4, Orient.S);
	assert.equal(actor.path.length, 1);
});
