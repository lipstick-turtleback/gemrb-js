// Round 665 (Batch 288): finish TileMap portable methods + Door.SetNewOverlay.
// Faithful pins for AddTile (TileMap.cpp:32–43), AdjustNearestTravel
// (TileMap.cpp:337–356), UpdateDoors (TileMap.cpp:105–110) and Door.SetNewOverlay
// (Door.cpp:304–308). DrawOverlays is the host rendering seam (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { DOOR_OPEN, Door, Point, ScriptableType, TileMap, TileObject } from "../src/index.js";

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

test("AdjustNearestTravel: nearest ST_TRAVEL, snaps p, ignores others (TileMap.cpp:337–356)", () => {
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

test("AdjustNearestTravel: no travel → null, p unchanged (TileMap.cpp:341–355)", () => {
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
