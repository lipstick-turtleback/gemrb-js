// AreaMap query tests — port of GemRB core/Map.cpp (round 494).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { AreaMap, Color, GA, GFFlags, IE, Palette, Point, Region, TileMap } from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const mkActor = (o = {}) => ({
	InParty: false,
	stats: { [IE.IE_SEX]: 1 },
	scriptName: "actor",
	getStat(s) {
		return this.stats[s] ?? 0;
	},
	validTarget() {
		return true;
	},
	getScriptName() {
		return this.scriptName;
	},
	...o,
});

test("HasActor (Map.cpp:2571) / GetActorByResource (Map.cpp:2165)", () => {
	const m = new AreaMap("test");
	const a = mkActor({ scriptName: "guard01" });
	m.actors.push(a);
	assert.equal(m.hasActor(a), true);
	assert.equal(m.hasActor(mkActor()), false);
	assert.equal(m.getActorByResource("guard"), a, "prefix match");
	assert.equal(m.getActorByResource("mage"), null);
});

test("CountSummons by sex (Map.cpp:260–272)", () => {
	const m = new AreaMap("test");
	m.actors.push(
		mkActor({ stats: { [IE.IE_SEX]: 5 } }),
		mkActor({ stats: { [IE.IE_SEX]: 5 } }),
		mkActor({ stats: { [IE.IE_SEX]: 1 } }),
	);
	assert.equal(m.countSummons(0, 5), 2);
	assert.equal(m.countSummons(0, 1), 1);
});

test("projectile count / uniqueness (Map.cpp:274–290)", () => {
	const m = new AreaMap("test");
	assert.equal(m.getProjectileCount(), 0);
	assert.equal(m.isProjectileUnique(3), true);
	m.projectiles.push({ getType: () => 3 });
	assert.equal(m.getProjectileCount(), 1);
	assert.equal(m.isProjectileUnique(3), false);
	assert.equal(m.isProjectileUnique(4), true);
});

test("MapNoteAtPoint radius search (Map.cpp:292–301)", () => {
	const m = new AreaMap("test");
	const note = { Pos: new Point(10, 10) };
	m.mapnotes.push(note);
	assert.equal(m.mapNoteAtPoint(new Point(12, 10), 5), note);
	assert.equal(m.mapNoteAtPoint(new Point(100, 100), 5), null);
});

test("MarkVisited sets the area global (Map.cpp:303–313)", () => {
	const locals = new Map();
	const m = new AreaMap("ar0100", null, {
		hasFeature: (f) => f === GFFlags.AREA_VISITED_VAR,
		game: { locals, masterArea: () => false },
	});
	m.markVisited(mkActor({ InParty: true }));
	assert.equal(locals.get("ar0100_visited"), 1);
	// non-party actor does not mark
	m.markVisited(mkActor({ InParty: false }));
	assert.equal(locals.size, 1);
});

// ── area queries (round 499) ────────────────────────────────────────────────

test("GetActorsInRect region filter (Map.cpp:325–337)", () => {
	const m = new AreaMap("test");
	const inside = mkActor({ Pos: new Point(5, 5), isOver: () => false });
	const outside = mkActor({ Pos: new Point(50, 50), isOver: () => false });
	m.actors.push(inside, outside);
	const list = m.getActorsInRect(new Region(0, 0, 10, 10));
	assert.equal(list.length, 1);
	assert.equal(list[0], inside);
});

test("GetAllActorsInRadius range + LOS (Map.cpp:339–358)", () => {
	const m = new AreaMap("test");
	const near = mkActor({ Pos: new Point(1, 0) });
	const far = mkActor({ Pos: new Point(5000, 5000) });
	m.actors.push(near, far);
	const list = m.getAllActorsInRadius(new Point(0, 0), GA.NO_LOS, 100);
	assert.equal(list.length, 1);
	assert.equal(list[0], near);
});

// ── scriptables in rect / which edge (round 505) ────────────────────────────

test("GetScriptablesInRect collects doors/containers/infopoints (Map.cpp:360–378)", () => {
	const mkObj = (inside) => ({ BBox: { intersectsRegion: () => inside } });
	const door = mkObj(true);
	const cont = mkObj(false);
	const ip = mkObj(true);
	const m = new AreaMap("test", {
		getDoors: () => [door],
		getContainers: () => [cont],
		getInfoPoints: () => [ip],
	});
	const list = m.getScriptablesInRect(new Point(0, 0), 10);
	assert.equal(list.length, 2);
	assert.ok(list.includes(door));
	assert.ok(list.includes(ip));
});

test("WhichEdge converts world pixels before scaling travel-region direction (Map.cpp:2715–2737)", () => {
	const m = new AreaMap("test");
	m.tileProps = { size: { w: 10, h: 10 } };
	m.getBlocked = () => 0; // no TRAVEL
	assert.equal(m.whichEdge(new Point(0, 0)), 0xff, "NONE when not travel");
	m.getBlocked = () => 2; // PATH_MAP_FLAGS.TRAVEL
	// World points (144,12) and (16,108) are searchmap tiles (9,1) and (1,9).
	assert.equal(m.whichEdge(new Point(144, 12)), 3, "EAST");
	assert.equal(m.whichEdge(new Point(16, 108)), 1, "WEST");
});

// ── enemy visibility (round 510) ────────────────────────────────────────────

test("AnyPCSeesEnemy visible scheduled enemy (Map.cpp:404–415)", () => {
	const m = new AreaMap("test");
	m.services = { game: { gameTime: 100, time: {} } };
	m.isVisible = () => true;
	const enemy = {
		Modified: { [IE.IE_EA]: IE.EA_EVILCUTOFF },
		Pos: new Point(0, 0),
		schedule: () => true,
	};
	const ally = { Modified: { [IE.IE_EA]: 0 }, Pos: new Point(0, 0), schedule: () => true };
	m.actors = [ally, enemy];
	assert.equal(m.anyPCSeesEnemy(), true);
	m.isVisible = () => false;
	assert.equal(m.anyPCSeesEnemy(), false, "not visible");
});

test("GetRandomEnemySeen pc group picks evil (Map.cpp:417–438)", () => {
	const m = new AreaMap("test");
	const evil = { getStat: () => IE.EA_EVILCUTOFF, Pos: new Point(0, 0) };
	const good = { getStat: () => IE.EA_PC, Pos: new Point(0, 0) };
	m.getAllActorsInRadius = () => [evil];
	// GetGroup (GSUtils.cpp:1954–1963) reads the origin's EA
	let ea = IE.EA_PC;
	const origin = { Pos: new Point(0, 0), getVisualRange: () => 30, getStat: () => ea };
	assert.equal(m.getRandomEnemySeen(origin), evil, "a PC sees an evil neighbour");
	ea = IE.EA_NEUTRAL;
	assert.equal(m.getRandomEnemySeen(origin), null, "neutral has no enemies");
	ea = IE.EA_ENEMY;
	m.getAllActorsInRadius = () => [good];
	assert.equal(m.getRandomEnemySeen(origin), good, "an enemy sees a good neighbour");
});

// ── ground piles (round 513) ────────────────────────────────────────────────

test("GetPile reuses the heap in the searchmap cell (Map.cpp:3230–3247)", () => {
	const m = new AreaMap("test");
	m.tileMap = new TileMap();
	const pile = m.getPile(new Point(34, 29));
	assert.equal(pile.getScriptName(), "heap_2.2");
	assert.deepEqual(pile.Pos, new Point(40, 30));
	assert.equal(pile.containerType, 4 /* IE_CONTAINER_PILE */);
	assert.ok(pile.BBox.pointInside(new Point(34, 29)), "pile covers the search cell");
	assert.equal(m.getPile(new Point(47, 35)), pile);
	assert.equal(m.tileMap.getContainers().length, 1);
});

test("AddItemToLocation drops into pile (Map.cpp:3249–3253)", () => {
	const m = new AreaMap("test");
	const added = [];
	const pile = { addItem: (item) => added.push(item) };
	m.tileMap = {
		// Map.getPile asks the BBOX lookup (Map.cpp:3238 → TileMap.cpp:175–197), not the
		// exact-Pos one: GetContainerByPosition is a different overload (TileMap.cpp:199–222).
		getContainer: () => pile,
		getContainerByPosition: () => pile,
	};
	m.addItemToLocation(new Point(0, 0), "item1");
	assert.deepEqual(added, ["item1"]);
});

// ── height / lighting (round 517) ───────────────────────────────────────────

test("GetHeight / GetLighting convert world pixels to searchmap cells (Map.cpp:2273–2283)", () => {
	const palette = new Palette();
	palette.setColor(0, new Color(0, 0, 0, 255));
	palette.setColor(1, new Color(255, 255, 255, 255));
	const m = new AreaMap("test");
	m.tileProps = makeTileProps({
		width: 4,
		height: 4,
		elevation: new Uint8Array(16).fill(255),
		lighting: new Uint8Array(16).fill(1),
	});
	// The LIGHTING channel resolves through the prop image's palette (TileProps.cpp:113–122);
	// the packed buffer alone carries no palette.
	m.tileProps.propImage = { getPalette: () => palette };
	const worldPoint = new Point(39, 41); // searchmap cell (2,3)
	assert.equal(m.getHeight(worldPoint), 7);
	assert.deepEqual(m.getLighting(worldPoint), new Color(255, 255, 255, 255));
	assert.equal(m.getLightLevel(worldPoint), 100, "white = 100");
	m.services = { game: { getStealthTint: () => ({ r: 55, g: 55, b: 55 }) } };
	assert.equal(m.getLightLevel(worldPoint), 78, "tinted darker");
});

// ── actor queries (round 524) ───────────────────────────────────────────────

test("GetActorCount (Map.cpp:1969) / GetActorByGlobalID (Map.cpp:1841) / GetActorByScriptName (Map.cpp:2175)", () => {
	const m = new AreaMap("test");
	const a1 = {
		getGlobalID: () => 10,
		getScriptName: () => "Alpha",
		InParty: 0,
		getInternalFlag: () => 0,
	};
	const a2 = {
		getGlobalID: () => 20,
		getScriptName: () => "Beta",
		InParty: 1,
		getInternalFlag: () => 0,
	};
	m.actors = [a1, a2];
	assert.equal(m.getActorCount(true), 2, "any");
	assert.equal(m.getActorCount(false), 1, "save-worthy only (a1 not in party)");
	assert.equal(m.getActorByGlobalID(20), a2);
	assert.equal(m.getActorByGlobalID(0), null, "zero id");
	assert.equal(m.getActorByGlobalID(99), null);
	assert.equal(m.getActorByScriptName("Beta"), a2);
	assert.equal(m.getActorByScriptName("Gamma"), null);
});
