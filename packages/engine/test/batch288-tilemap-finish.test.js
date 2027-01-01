// Round 665 (Batch 288): finish TileMap portable methods + Door.SetNewOverlay.
// Faithful pins for AddTile (TileMap.cpp:32–43), AdjustNearestTravel
// (TileMap.cpp:341–360), UpdateDoors (TileMap.cpp:105–110) and Door.SetNewOverlay
// (Door.cpp:304–308). DrawOverlays is the host rendering seam (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

// Initialize Container first: the Scriptable class graph otherwise reaches Highlightable mid-cycle.
import "../src/core/Scriptable/Container.js";
import { getActorObject } from "../src/core/GameScript/Matching.js";
import { DoorTrigger } from "../src/core/Scriptable/Door.js";
import {
	DOOR_LOCKED,
	DOOR_OPEN,
	Door,
	GemPolygon,
	InfoPoint,
	Point,
	ScriptableType,
	TileMap,
	TileObject,
} from "../src/index.js";

test("AddTile: builds + registers a TileObject (TileMap.cpp:32–43)", () => {
	const tm = new TileMap();
	const open = [1, 2];
	const closed = [3, 4];
	const tile = tm.addTile("TILE01", "MyTile", 5, open, 2, closed, 2);
	assert.ok(tile instanceof TileObject);
	assert.equal(tile.tileset, "TILE01");
	assert.equal(tile.name, "MyTile");
	assert.equal(tile.flags, 5);
	assert.equal(tile.openTiles, open);
	assert.equal(tile.openCount, 2);
	assert.equal(tile.closedTiles, closed);
	assert.equal(tile.closedCount, 2);
	assert.equal(tm.tiles.length, 1);
	assert.equal(tm.getTile(0), tile);
});

test("AdjustNearestTravel: nearest ST_TRAVEL, snaps p, ignores others (TileMap.cpp:341–360)", () => {
	const tm = new TileMap();
	tm.infoPoints = [
		{ Type: ScriptableType.ST_TRAVEL, Pos: new Point(10, 10) },
		{ Type: ScriptableType.ST_TRAVEL, Pos: new Point(2, 2) },
		{ Type: ScriptableType.ST_DOOR, Pos: new Point(0, 0) }, // closer but not travel
	];
	const p = new Point(3, 3);
	const best = tm.adjustNearestTravel(p);
	assert.equal(best.Pos.x, 2);
	assert.equal(best.Pos.y, 2);
	assert.equal(p.x, 2, "p snapped to the travel position");
	assert.equal(p.y, 2);
});

test("AdjustNearestTravel: no travel → null, p unchanged (TileMap.cpp:345–359)", () => {
	const tm = new TileMap();
	tm.infoPoints = [{ Type: ScriptableType.ST_DOOR, Pos: new Point(0, 0) }];
	const p = new Point(5, 5);
	assert.equal(tm.adjustNearestTravel(p), null);
	assert.equal(p.x, 5);
	assert.equal(p.y, 5);
	assert.equal(new TileMap().adjustNearestTravel(new Point(1, 1)), null, "empty");
});

test("UpdateDoors: every door gets the base overlay (TileMap.cpp:105–110)", () => {
	const tm = new TileMap();
	const base = { size: { w: 1, h: 1 } };
	tm.addOverlay(base);
	const calls = [];
	tm.doors = [{ setNewOverlay: (ov) => calls.push(ov) }, { setNewOverlay: (ov) => calls.push(ov) }];
	tm.updateDoors();
	assert.deepEqual(calls, [base, base]);
});

test("registry counts expose the current door, container, region and tile vector sizes (TileMap.h:41,58,67,73)", () => {
	const tm = new TileMap({ doors: [{}], containers: [{}] });
	assert.equal(tm.getDoorCount(), 1);
	assert.equal(tm.getContainerCount(), 1);
	assert.equal(tm.getInfoPointCount(), 0);
	assert.equal(tm.getTileCount(), 0);
	tm.addInfoPoint("Region", 1, null);
	tm.addTile("TILE01", "Tile", 0, [1], 1, [2], 1);
	assert.equal(tm.getInfoPointCount(), 1);
	assert.equal(tm.getTileCount(), 1);
	tm.containers.push({});
	assert.equal(tm.getContainerCount(), 2);
});

test("AddDoor raw overload copies the base overlay and every constructor field (TileMap.cpp:54–65)", () => {
	const tm = new TileMap();
	const base = { size: { w: 2, h: 2 } };
	const trigger = new DoorTrigger();
	tm.addOverlay(base);
	const indices = [3, 4];
	const door = tm.addDoor("DOOR01", "Door One", DOOR_LOCKED, 1, indices, trigger);
	assert.ok(door instanceof Door);
	assert.equal(door.overlay, base);
	assert.equal(door.doorTrigger, trigger);
	assert.equal(door.Flags, DOOR_LOCKED);
	assert.equal(door.closedIndex, 1);
	assert.equal(door.tiles, indices);
	assert.equal(door.ID, "DOOR01");
	assert.equal(door.getScriptName(), "DoorOne");
	assert.equal(tm.getDoors()[0], door);
	assert.equal(tm.getDoor("doorone"), door);
});

test("AddInfoPoint raw overload maps types and adopts the polygon bounding box (TileMap.cpp:246–273)", () => {
	const tm = new TileMap();
	const polygon = new GemPolygon([
		new Point(10, 20),
		new Point(30, 20),
		new Point(30, 40),
		new Point(10, 40),
	]);
	const trigger = tm.addInfoPoint("Switch", 1, polygon);
	assert.ok(trigger instanceof InfoPoint);
	assert.equal(trigger.Type, ScriptableType.ST_TRIGGER);
	assert.equal(trigger.getScriptName(), "Switch");
	assert.equal(trigger.outline, polygon);
	assert.equal(trigger.BBox, polygon.BBox);
	assert.equal(tm.getInfoPoint("switch"), trigger);
	const fallback = tm.addInfoPoint("Unknown", 99, null);
	assert.equal(fallback.Type, ScriptableType.ST_PROXIMITY);
	assert.equal(fallback.outline, null);
	assert.equal(tm.getInfoPoint(1), fallback);
});

test("Door.SetNewOverlay/ToggleTiles: the door's overlay tiles take the open or closed slot (Door.cpp:103–124,304–308)", () => {
	const d = new Door({});
	const ov = {
		size: { w: 3, h: 1 },
		tiles: [{ tileIndex: 0 }, { tileIndex: 0 }, { tileIndex: 0 }],
	};
	d.setTiles([0, 2]);
	d.closedIndex = 1; // the WED says the door's base state is closed: slot 1 is "closed"
	d.Flags = 0; // closed
	d.setNewOverlay(ov);
	assert.equal(d.overlay, ov);
	assert.deepEqual(
		ov.tiles.map((t) => t.tileIndex),
		[1, 0, 1],
		"closed → closedIndex on the door's tiles only",
	);
	d.Flags = DOOR_OPEN;
	d.setNewOverlay(ov);
	assert.deepEqual(
		ov.tiles.map((t) => t.tileIndex),
		[0, 0, 0],
		"open → !closedIndex",
	);
	assert.ok(d.Flags & DOOR_OPEN, "ToggleTiles stores the open flag");
});

test("SPACENAME-1: a name is found as the scripts write it, with its spaces", () => {
	const tm = new TileMap();
	const cage = new Door({ hasFeature: () => false });
	cage.setScriptName("Bear Cage"); // Scriptable.cpp:86 takes the spaces out
	tm.doors.push(cage);
	assert.equal(cage.getScriptName(), "BearCage");
	assert.equal(tm.getDoor("Bear Cage"), cage);
	assert.equal(tm.getDoor("bearcage"), cage);
	assert.equal(tm.getDoor("Bear"), null);
	assert.equal(getActorObject(tm, "Bear Cage"), cage);
});
